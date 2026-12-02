import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs, existsSync } from 'fs';
import { dirname, join } from 'path';

const UUID = '[0-9a-f-]{36}';
// References stockees en base: "private:cartes/<userId>_<uuid>.<ext>" ou "private:documents/<userId>_<uuid>.<ext>"
const REF_CARTE = new RegExp(
  `^private:(cartes/(${UUID})_${UUID}\\.(jpg|png|webp))$`,
);
const REF_DOC = new RegExp(
  `^private:(documents/(${UUID})_${UUID}\\.(pdf|docx|pptx|xlsx|doc|ppt|xls|txt|jpg|png|webp))$`,
);
const MAX_CARTE = 5 * 1024 * 1024;
const MAX_DOC = 25 * 1024 * 1024;

const MIMES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword',
  ppt: 'application/vnd.ms-powerpoint',
  xls: 'application/vnd.ms-excel',
  txt: 'text/plain',
};

// Type reel d'une image d'apres son contenu
function detectExt(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return 'jpg';
  if (
    b.length > 12 &&
    b
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  if (
    b.length > 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'webp';
  return null;
}

function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]{2,5})$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

// Type reel d'un document d'apres son contenu; les formats Office (zip/OLE) exigent aussi la bonne extension
function detectDoc(b: Buffer, name: string): string | null {
  const img = detectExt(b);
  if (img) return img;
  if (b.length > 5 && b.subarray(0, 5).toString('ascii') === '%PDF-')
    return 'pdf';
  const ext = extOf(name);
  if (
    b.length > 4 &&
    b[0] === 0x50 &&
    b[1] === 0x4b &&
    b[2] === 0x03 &&
    b[3] === 0x04
  ) {
    return ['docx', 'pptx', 'xlsx'].includes(ext) ? ext : null;
  }
  if (
    b.length > 8 &&
    b
      .subarray(0, 8)
      .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
  ) {
    return ['doc', 'ppt', 'xls'].includes(ext) ? ext : null;
  }
  if (ext === 'txt') {
    if (b.subarray(0, Math.min(b.length, 8192)).includes(0)) return null;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch {
      return null;
    }
    return 'txt';
  }
  return null;
}

// multer lit les noms de fichiers en latin1: on retablit l'UTF-8 (accents)
function fixName(n: string | undefined): string {
  const raw = (n || '').slice(0, 200);
  const fixed = Buffer.from(raw, 'latin1').toString('utf8');
  return fixed.includes('\uFFFD') ? raw : fixed;
}

// Stockage local PRIVE (jamais servi en statique). Remplacable par un stockage objet
// prive (S3, Supabase, Firebase Storage) sans changer les appelants.
@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private readonly root = join(
    process.env.UPLOAD_DIR || join(process.cwd(), 'storage'),
    'private',
  );

  private async write(key: string, buffer: Buffer) {
    const full = join(this.root, key);
    await fs.mkdir(dirname(full), { recursive: true });
    await fs.writeFile(full, buffer, { mode: 0o600 });
  }

  // ---------- Cartes etudiantes ----------

  async saveCarte(
    userId: string,
    file: { buffer?: Buffer } | undefined,
  ): Promise<string> {
    if (!file || !file.buffer || !file.buffer.length)
      throw new BadRequestException('Fichier manquant (champ "file")');
    if (file.buffer.length > MAX_CARTE)
      throw new BadRequestException('Fichier trop volumineux (5 Mo max)');
    const ext = detectExt(file.buffer);
    if (!ext)
      throw new BadRequestException(
        'Format non supporté (JPEG, PNG ou WebP uniquement)',
      );

    const key = `cartes/${userId}_${randomUUID()}.${ext}`;
    await this.write(key, file.buffer);
    return `private:${key}`;
  }

  ownsCarte(userId: string, ref: string): boolean {
    const m = REF_CARTE.exec(ref || '');
    if (!m || m[2] !== userId) return false;
    return existsSync(join(this.root, m[1]));
  }

  async read(ref: string): Promise<{ buffer: Buffer; mime: string }> {
    const m = REF_CARTE.exec(ref || '');
    if (!m) throw new NotFoundException('Fichier introuvable');
    try {
      const buffer = await fs.readFile(join(this.root, m[1]));
      return { buffer, mime: MIMES[m[3]] };
    } catch {
      throw new NotFoundException(
        'Fichier introuvable (déjà supprimé après décision)',
      );
    }
  }

  // ---------- Documents de cours ----------

  async saveDocument(
    userId: string,
    file: { buffer?: Buffer; originalname?: string } | undefined,
  ): Promise<{
    reference: string;
    nomOriginal: string;
    mimeType: string;
    tailleOctets: number;
  }> {
    if (!file || !file.buffer || !file.buffer.length)
      throw new BadRequestException('Fichier manquant (champ "file")');
    if (file.buffer.length > MAX_DOC)
      throw new BadRequestException('Fichier trop volumineux (25 Mo max)');
    const nom = fixName(file.originalname);
    const ext = detectDoc(file.buffer, nom);
    if (!ext) {
      throw new BadRequestException(
        'Format non supporté (PDF, Word, PowerPoint, Excel, texte ou image)',
      );
    }

    const key = `documents/${userId}_${randomUUID()}.${ext}`;
    await this.write(key, file.buffer);
    return {
      reference: `private:${key}`,
      nomOriginal: nom,
      mimeType: MIMES[ext],
      tailleOctets: file.buffer.length,
    };
  }

  ownsDocument(userId: string, ref: string): boolean {
    const m = REF_DOC.exec(ref || '');
    if (!m || m[2] !== userId) return false;
    return existsSync(join(this.root, m[1]));
  }

  async info(ref: string): Promise<{ tailleOctets: number; mimeType: string }> {
    const m = REF_DOC.exec(ref || '');
    if (!m) throw new NotFoundException('Fichier introuvable');
    try {
      const st = await fs.stat(join(this.root, m[1]));
      return { tailleOctets: st.size, mimeType: MIMES[m[3]] };
    } catch {
      throw new NotFoundException('Fichier introuvable');
    }
  }

  async readDocument(
    ref: string,
  ): Promise<{ buffer: Buffer; mime: string; ext: string }> {
    const m = REF_DOC.exec(ref || '');
    if (!m) throw new NotFoundException('Fichier introuvable');
    try {
      const buffer = await fs.readFile(join(this.root, m[1]));
      return { buffer, mime: MIMES[m[3]], ext: m[3] };
    } catch {
      throw new NotFoundException('Fichier introuvable');
    }
  }

  async deleteQuietly(ref: string | null | undefined): Promise<void> {
    const m = REF_CARTE.exec(ref || '') || REF_DOC.exec(ref || '');
    if (!m) return;
    try {
      await fs.unlink(join(this.root, m[1]));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(`Suppression impossible: ${(e as Error).message}`);
      }
    }
  }
}
