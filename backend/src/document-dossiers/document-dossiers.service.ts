import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TypeFichier } from '@prisma/client';
import { CanalAccessService } from '../common/services/canal-access.service';
import { classerType, LIBELLES_TYPE } from '../documents/document-classifier';
import { CreateDossierDto, UpdateDossierDto } from './dto/dossier.dto';

type Actor = { id: string; role: string };
const MAX_DEPTH = 5;

@Injectable()
export class DocumentDossiersService {
  constructor(
    private prisma: PrismaService,
    private canalAccess: CanalAccessService,
  ) {}

  // Dossier de canal: moderateurs du canal. Dossier personnel: son proprietaire.
  private async assertManage(
    user: Actor,
    d: { canalId: string | null; proprietaireId: string },
  ) {
    if (d.canalId) await this.canalAccess.assertCanModerate(user, d.canalId);
    else if (d.proprietaireId !== user.id)
      throw new NotFoundException('Dossier introuvable');
  }

  // Nombre de niveaux de l'arbre jusqu'a ce dossier (un dossier a la racine = 1)
  private async depthOf(id: string | null): Promise<number> {
    let depth = 0;
    let cur = id;
    while (cur && depth < 10) {
      const p = await this.prisma.documentDossier.findUnique({
        where: { id: cur },
        select: { parentId: true },
      });
      if (!p) break;
      depth++;
      cur = p.parentId;
    }
    return depth;
  }

  async list(user: Actor, canalId?: string) {
    if (canalId) await this.canalAccess.assertCanAccess(user, canalId);
    const where = canalId
      ? { canalId }
      : { canalId: null, proprietaireId: user.id };
    return this.prisma.documentDossier.findMany({
      where,
      orderBy: { nom: 'asc' },
      include: {
        _count: { select: { documents: { where: { deletedAt: null } } } },
      },
    });
  }

  async create(user: Actor, dto: CreateDossierDto) {
    const nom = dto.nom.trim();
    if (!nom) throw new BadRequestException('Nom requis');
    let canalId: string | null = dto.canalId ?? null;

    if (dto.parentId) {
      const parent = await this.prisma.documentDossier.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) throw new NotFoundException('Dossier parent introuvable');
      if (dto.canalId && dto.canalId !== parent.canalId) {
        throw new BadRequestException(
          'Le dossier parent appartient à un autre espace',
        );
      }
      canalId = parent.canalId;
      await this.assertManage(user, parent);
      if ((await this.depthOf(parent.id)) >= MAX_DEPTH) {
        throw new BadRequestException(
          `Profondeur maximale atteinte (${MAX_DEPTH} niveaux)`,
        );
      }
    } else if (canalId) {
      await this.canalAccess.assertCanModerate(user, canalId);
    }

    const doublon = await this.prisma.documentDossier.findFirst({
      where: {
        nom: { equals: nom, mode: 'insensitive' },
        parentId: dto.parentId ?? null,
        canalId,
        ...(canalId ? {} : { proprietaireId: user.id }),
      },
    });
    if (doublon)
      throw new ConflictException('Un dossier de ce nom existe déjà ici');

    return this.prisma.documentDossier.create({
      data: {
        nom,
        parentId: dto.parentId ?? null,
        canalId,
        proprietaireId: user.id,
      },
    });
  }

  // Renommer et/ou deplacer
  async update(user: Actor, id: string, dto: UpdateDossierDto) {
    const d = await this.prisma.documentDossier.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Dossier introuvable');
    await this.assertManage(user, d);

    const data: any = {};
    if (dto.nom !== undefined) {
      const nom = dto.nom.trim();
      if (!nom) throw new BadRequestException('Nom requis');
      data.nom = nom;
    }
    if (dto.parentId !== undefined) {
      if (dto.parentId === null) {
        data.parentId = null;
      } else {
        if (dto.parentId === id)
          throw new BadRequestException(
            'Un dossier ne peut pas être son propre parent',
          );
        const parent = await this.prisma.documentDossier.findUnique({
          where: { id: dto.parentId },
        });
        if (
          !parent ||
          parent.canalId !== d.canalId ||
          (!d.canalId && parent.proprietaireId !== user.id)
        ) {
          throw new NotFoundException('Dossier parent introuvable');
        }
        // Anti-cycle: un dossier ne peut pas aller dans l'un de ses descendants
        let cur: string | null = parent.parentId;
        for (let i = 0; cur && i < 10; i++) {
          if (cur === id)
            throw new BadRequestException('Déplacement impossible : cycle');
          const up = await this.prisma.documentDossier.findUnique({
            where: { id: cur },
            select: { parentId: true },
          });
          cur = up?.parentId ?? null;
        }
        if ((await this.depthOf(parent.id)) >= MAX_DEPTH) {
          throw new BadRequestException(
            `Profondeur maximale atteinte (${MAX_DEPTH} niveaux)`,
          );
        }
        data.parentId = dto.parentId;
      }
    }

    const nomFinal = data.nom ?? d.nom;
    const parentFinal =
      data.parentId !== undefined ? data.parentId : d.parentId;
    const doublon = await this.prisma.documentDossier.findFirst({
      where: {
        id: { not: id },
        nom: { equals: nomFinal, mode: 'insensitive' },
        parentId: parentFinal,
        canalId: d.canalId,
        ...(d.canalId ? {} : { proprietaireId: user.id }),
      },
    });
    if (doublon)
      throw new ConflictException('Un dossier de ce nom existe déjà ici');

    return this.prisma.documentDossier.update({ where: { id }, data });
  }

  // Supprime le dossier: son contenu (documents et sous-dossiers) remonte d'un niveau
  async remove(user: Actor, id: string) {
    const d = await this.prisma.documentDossier.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Dossier introuvable');
    await this.assertManage(user, d);

    await this.prisma.$transaction([
      this.prisma.document.updateMany({
        where: { dossierId: id },
        data: { dossierId: d.parentId },
      }),
      this.prisma.documentDossier.updateMany({
        where: { parentId: id },
        data: { parentId: d.parentId },
      }),
      this.prisma.documentDossier.delete({ where: { id } }),
    ]);
    return { message: 'Dossier supprimé, son contenu a été conservé' };
  }

  // Dossier racine nomme d'apres le type (Cours, Examens, ...), cree s'il n'existe pas
  async ensureTypeFolder(
    scope: { canalId: string | null; userId: string },
    type: string,
  ): Promise<string> {
    const nom = LIBELLES_TYPE[type] ?? LIBELLES_TYPE.autre;
    const where: any = { nom, parentId: null, canalId: scope.canalId };
    if (!scope.canalId) where.proprietaireId = scope.userId;
    const existing = await this.prisma.documentDossier.findFirst({ where });
    if (existing) return existing.id;
    const created = await this.prisma.documentDossier.create({
      data: { nom, canalId: scope.canalId, proprietaireId: scope.userId },
    });
    return created.id;
  }

  // Tri automatique: range les documents sans dossier dans un dossier par type.
  // Un document de type "autre" est reclasse d'apres son titre.
  async autoClasser(user: Actor, canalId?: string) {
    if (canalId) await this.canalAccess.assertCanModerate(user, canalId);
    const where: any = { deletedAt: null, dossierId: null };
    if (canalId) where.canalId = canalId;
    else {
      where.canalId = null;
      where.uploaderId = user.id;
    }
    const docs = await this.prisma.document.findMany({
      where,
      select: { id: true, titre: true, typeFichier: true },
      take: 2000,
    });

    const parType = new Map<string, string[]>();
    for (const doc of docs) {
      const type =
        doc.typeFichier !== 'autre' ? doc.typeFichier : classerType(doc.titre);
      parType.set(type, [...(parType.get(type) ?? []), doc.id]);
    }

    let deplaces = 0;
    for (const [type, ids] of parType) {
      const dossierId = await this.ensureTypeFolder(
        { canalId: canalId ?? null, userId: user.id },
        type,
      );
      const r = await this.prisma.document.updateMany({
        where: { id: { in: ids } },
        data: { dossierId, typeFichier: type as TypeFichier },
      });
      deplaces += r.count;
    }
    return { deplaces, dossiers: parType.size };
  }
}
