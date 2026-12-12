import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UploadsService } from './uploads.service';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'kamplink-up-'));
  process.env.UPLOAD_DIR = dir;
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.UPLOAD_DIR;
});

const svc = () => new UploadsService();
const pad = (n = 32) => Buffer.alloc(n);
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad()]);
const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pad()]);
const webp = () =>
  Buffer.concat([Buffer.from('RIFF', 'ascii'), pad(4), Buffer.from('WEBP', 'ascii'), pad()]);
const pdf = () => Buffer.from('%PDF-1.4\n1 0 obj\n');
const zip = () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), pad()]);
const ole = () =>
  Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), pad()]);

describe('UploadsService.saveCarte', () => {
  it('fichier manquant ou vide: 400', async () => {
    await expect(svc().saveCarte(U1, undefined)).rejects.toThrow(BadRequestException);
    await expect(svc().saveCarte(U1, { buffer: Buffer.alloc(0) })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('plus de 5 Mo: 400', async () => {
    await expect(
      svc().saveCarte(U1, { buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }),
    ).rejects.toThrow(BadRequestException);
  });

  it('un PDF n est pas une carte valide', async () => {
    await expect(svc().saveCarte(U1, { buffer: pdf() })).rejects.toThrow(BadRequestException);
  });

  it.each([
    ['jpg', jpeg],
    ['png', png],
    ['webp', webp],
  ])('accepte une image %s d apres son contenu', async (ext, make) => {
    const s = svc();
    const ref = await s.saveCarte(U1, { buffer: make() });
    expect(ref).toMatch(new RegExp('^private:cartes/' + U1 + '_.+\\.' + ext + '$'));
    expect(s.ownsCarte(U1, ref)).toBe(true);
  });

  it('une carte n appartient qu a son proprietaire', async () => {
    const s = svc();
    const ref = await s.saveCarte(U1, { buffer: jpeg() });
    expect(s.ownsCarte(U2, ref)).toBe(false);
    expect(s.ownsCarte(U1, 'private:cartes/../../secret.jpg')).toBe(false);
    expect(s.ownsCarte(U1, '')).toBe(false);
  });

  it('lecture puis suppression silencieuse', async () => {
    const s = svc();
    const ref = await s.saveCarte(U1, { buffer: jpeg() });
    const r = await s.read(ref);
    expect(r.mime).toBe('image/jpeg');
    await s.deleteQuietly(ref);
    await expect(s.read(ref)).rejects.toThrow(NotFoundException);
    await expect(s.deleteQuietly(ref)).resolves.toBeUndefined();
    await expect(s.deleteQuietly('n importe quoi')).resolves.toBeUndefined();
    await expect(s.deleteQuietly(null)).resolves.toBeUndefined();
  });

  it('read: une reference invalide est introuvable', async () => {
    await expect(svc().read('private:documents/x.pdf')).rejects.toThrow(NotFoundException);
  });
});

describe('UploadsService.saveDocument', () => {
  it('fichier manquant: 400', async () => {
    await expect(svc().saveDocument(U1, undefined)).rejects.toThrow(BadRequestException);
  });

  it('plus de 25 Mo: 400', async () => {
    await expect(
      svc().saveDocument(U1, {
        buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
        originalname: 'x.pdf',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('un PDF est reconnu d apres son contenu, quel que soit le nom', async () => {
    const r = await svc().saveDocument(U1, { buffer: pdf(), originalname: 'cours.bin' });
    expect(r.mimeType).toBe('application/pdf');
    expect(r.reference).toMatch(/\.pdf$/);
    expect(r.tailleOctets).toBe(pdf().length);
  });

  it('un zip n est accepte que s il porte une extension Office', async () => {
    const s = svc();
    const ok = await s.saveDocument(U1, { buffer: zip(), originalname: 'rapport.docx' });
    expect(ok.reference).toMatch(/\.docx$/);
    await expect(
      s.saveDocument(U1, { buffer: zip(), originalname: 'archive.zip' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      s.saveDocument(U1, { buffer: zip(), originalname: 'virus.exe' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('ancien format Office (OLE): extension doc, ppt ou xls exigee', async () => {
    const s = svc();
    const ok = await s.saveDocument(U1, { buffer: ole(), originalname: 'notes.xls' });
    expect(ok.reference).toMatch(/\.xls$/);
    await expect(
      s.saveDocument(U1, { buffer: ole(), originalname: 'notes.exe' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('texte: accepte de l UTF-8, refuse un binaire deguise en .txt', async () => {
    const s = svc();
    const ok = await s.saveDocument(U1, {
      buffer: Buffer.from('bonjour le monde', 'utf8'),
      originalname: 'notes.txt',
    });
    expect(ok.reference).toMatch(/\.txt$/);
    await expect(
      s.saveDocument(U1, {
        buffer: Buffer.from([0x41, 0x00, 0x42]),
        originalname: 'notes.txt',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      s.saveDocument(U1, { buffer: Buffer.from([0xff, 0xfe, 0xfd]), originalname: 'notes.txt' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('un contenu inconnu est refuse', async () => {
    await expect(
      svc().saveDocument(U1, { buffer: Buffer.from('MZ binaire'), originalname: 'a.pdf' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('retablit les accents du nom envoye en latin1 par multer', async () => {
    const mal = Buffer.from('R\u00e9sum\u00e9.pdf', 'utf8').toString('latin1');
    const r = await svc().saveDocument(U1, { buffer: pdf(), originalname: mal });
    expect(r.nomOriginal).toBe('R\u00e9sum\u00e9.pdf');
  });

  it('propriete, info et lecture du document', async () => {
    const s = svc();
    const r = await s.saveDocument(U1, { buffer: pdf(), originalname: 'a.pdf' });
    expect(s.ownsDocument(U1, r.reference)).toBe(true);
    expect(s.ownsDocument(U2, r.reference)).toBe(false);
    expect(s.ownsDocument(U1, 'private:documents/../../x.pdf')).toBe(false);
    const info = await s.info(r.reference);
    expect(info).toEqual({ tailleOctets: pdf().length, mimeType: 'application/pdf' });
    const read = await s.readDocument(r.reference);
    expect(read.ext).toBe('pdf');
    expect(read.buffer.equals(pdf())).toBe(true);
  });

  it('info et readDocument: reference invalide ou fichier supprime = 404', async () => {
    const s = svc();
    await expect(s.info('nimporte')).rejects.toThrow(NotFoundException);
    await expect(s.readDocument('nimporte')).rejects.toThrow(NotFoundException);
    const r = await s.saveDocument(U1, { buffer: pdf(), originalname: 'a.pdf' });
    await s.deleteQuietly(r.reference);
    await expect(s.readDocument(r.reference)).rejects.toThrow(NotFoundException);
    await expect(s.info(r.reference)).rejects.toThrow(NotFoundException);
  });
});