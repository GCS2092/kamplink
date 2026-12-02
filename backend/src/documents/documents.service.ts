import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Niveau } from '@prisma/client';
import {
  CanalAccessService,
  MODERATOR_ROLES,
} from '../common/services/canal-access.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UploadsService } from '../uploads/uploads.service';
import { DocumentDossiersService } from '../document-dossiers/document-dossiers.service';
import {
  classerType,
  suggererCategorie,
  suggererTitre,
} from './document-classifier';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';

type Actor = { id: string; role: string };

const TYPES_FICHIER = ['cours', 'exam', 'resume', 'exercice', 'autre'];

const UPLOADER = {
  select: {
    id: true,
    profil: {
      select: {
        prenom: true,
        nom: true,
        avatarUrl: true,
        statutVerification: true,
      },
    },
  },
};

const CATEGORIES = {
  category: { select: { id: true, nom: true } },
  subcategory: { select: { id: true, nom: true } },
};

function paginate(page: number, limit: number) {
  const p = Math.max(1, Number.isFinite(page) ? page : 1);
  const l = Math.min(Math.max(1, Number.isFinite(limit) ? limit : 20), 100);
  return { page: p, limit: l, skip: (p - 1) * l };
}

function meta(total: number, pg: { page: number; limit: number }) {
  return {
    total,
    page: pg.page,
    limit: pg.limit,
    totalPages: Math.ceil(total / pg.limit),
  };
}

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private canalAccess: CanalAccessService,
    private notifications: NotificationsService,
    private uploads: UploadsService,
    private dossiers: DocumentDossiersService,
  ) {}

  // Niveau et filiere du profil du lecteur (pour l'acces restreint)
  private async viewerProfile(userId: string) {
    const p = await this.prisma.profil.findUnique({
      where: { utilisateurId: userId },
      select: { niveau: true, filiereId: true },
    });
    return { niveau: p?.niveau ?? null, filiereId: p?.filiereId ?? null };
  }

  // Condition Prisma: document public, ou restreint mais autorise pour ce lecteur
  private restrictionFilter(vp: {
    niveau: Niveau | null;
    filiereId: string | null;
  }) {
    const niveauOk: any[] = [{ allowedNiveaux: { isEmpty: true } }];
    if (vp.niveau) niveauOk.push({ allowedNiveaux: { has: vp.niveau } });
    const filiereOk: any[] = [{ allowedFiliereIds: { isEmpty: true } }];
    if (vp.filiereId)
      filiereOk.push({ allowedFiliereIds: { has: vp.filiereId } });
    return {
      OR: [
        { accessScope: 'public' as const },
        { AND: [{ OR: niveauOk }, { OR: filiereOk }] },
      ],
    };
  }

  private canSeeRestricted(
    doc: any,
    vp: { niveau: Niveau | null; filiereId: string | null },
  ): boolean {
    if (doc.accessScope !== 'restricted') return true;
    const niveauOk =
      !doc.allowedNiveaux?.length ||
      (vp.niveau && doc.allowedNiveaux.includes(vp.niveau));
    const filiereOk =
      !doc.allowedFiliereIds?.length ||
      (vp.filiereId && doc.allowedFiliereIds.includes(vp.filiereId));
    return !!(niveauOk && filiereOk);
  }

  // ---------- Lecture ----------
  // estMasque = decision d'un moderateur; estPublic = choix de l'auteur (document prive)

  async getDocumentsByCanal(
    user: Actor,
    canalId: string,
    page: number = 1,
    limit: number = 20,
    categoryId?: string,
    opts: { dossierId?: string; type?: string; sort?: string } = {},
  ) {
    await this.canalAccess.assertCanAccess(user, canalId);
    const pg = paginate(page, limit);
    const vp = await this.viewerProfile(user.id);
    const isMod = await this.canalAccess.canModerate(user, canalId);

    const where: any = {
      canalId,
      deletedAt: null,
      estMasque: false,
      AND: [
        { OR: [{ estPublic: true }, { uploaderId: user.id }] },
        // Les moderateurs et l'auteur voient aussi les documents restreints
        isMod
          ? {}
          : { OR: [{ uploaderId: user.id }, this.restrictionFilter(vp)] },
      ],
    };
    if (categoryId) where.categoryId = categoryId;
    if (opts.dossierId === 'racine') where.dossierId = null;
    else if (opts.dossierId) where.dossierId = opts.dossierId;
    if (opts.type) {
      if (!TYPES_FICHIER.includes(opts.type))
        throw new BadRequestException('Type de fichier invalide');
      where.typeFichier = opts.type;
    }
    const orderBy: any =
      opts.sort === 'titre'
        ? { titre: 'asc' }
        : opts.sort === 'populaire'
          ? { nbTelechargements: 'desc' }
          : opts.sort === 'taille'
            ? { tailleOctets: 'desc' }
            : { createdAt: 'desc' };

    const [documents, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy,
        skip: pg.skip,
        take: pg.limit,
        include: {
          uploader: UPLOADER,
          ...CATEGORIES,
          dossier: { select: { id: true, nom: true } },
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    return { data: documents, meta: meta(total, pg) };
  }

  async getDocumentById(user: Actor, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        uploader: UPLOADER,
        canal: { select: { id: true, nom: true, espaceId: true } },
        _count: { select: { signalements: true } },
        ...CATEGORIES,
      },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');

    const isMod = MODERATOR_ROLES.includes(user.role);
    const isOwner = document.uploaderId === user.id;
    if ((document.estMasque || !document.estPublic) && !isMod && !isOwner) {
      throw new NotFoundException('Document introuvable');
    }
    if (document.canalId) {
      await this.canalAccess.assertCanAccess(user, document.canalId);
    }
    if (!isOwner && !isMod) {
      const vp = await this.viewerProfile(user.id);
      if (!this.canSeeRestricted(document, vp))
        throw new NotFoundException('Document introuvable');
    }

    if (!isOwner) {
      await this.prisma.document.update({
        where: { id: documentId },
        data: { nbTelechargements: { increment: 1 } },
      });
    }
    return document;
  }

  // Document lisible par cet utilisateur (memes regles que getDocumentById), sans compteur
  private async readable(user: Actor, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    const isMod = MODERATOR_ROLES.includes(user.role);
    const isOwner = document.uploaderId === user.id;
    if ((document.estMasque || !document.estPublic) && !isMod && !isOwner) {
      throw new NotFoundException('Document introuvable');
    }
    if (document.canalId)
      await this.canalAccess.assertCanAccess(user, document.canalId);
    if (!isOwner && !isMod) {
      const vp = await this.viewerProfile(user.id);
      if (!this.canSeeRestricted(document, vp))
        throw new NotFoundException('Document introuvable');
    }
    return document;
  }

  // Etape 1: televerser le fichier; renvoie la reference et des suggestions (titre, type, categorie)
  async televerser(user: Actor, file: any) {
    const saved = await this.uploads.saveDocument(user.id, file);
    const categories = await this.prisma.documentCategory.findMany({
      where: { estActive: true },
      select: {
        id: true,
        nom: true,
        subcategories: {
          where: { estActive: true },
          select: { id: true, nom: true },
        },
      },
    });
    return {
      fichier: saved.reference,
      nomOriginal: saved.nomOriginal,
      mimeType: saved.mimeType,
      tailleOctets: saved.tailleOctets,
      suggestion: {
        titre: suggererTitre(saved.nomOriginal),
        typeFichier: classerType(saved.nomOriginal),
        ...suggererCategorie(saved.nomOriginal, categories),
      },
    };
  }

  async telecharger(user: Actor, documentId: string) {
    const doc = await this.readable(user, documentId);
    const { buffer, mime, ext } = await this.uploads.readDocument(
      doc.urlFichier,
    );
    if (doc.uploaderId !== user.id) {
      await this.prisma.document.update({
        where: { id: documentId },
        data: { nbTelechargements: { increment: 1 } },
      });
    }
    const nom = `${doc.titre.replace(/[\\/:*?"<>|\r\n]/g, '_')}.${ext}`;
    return { buffer, mime, ext, nom };
  }

  async getDocumentsByUser(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const pg = paginate(page, limit);
    const where = { uploaderId: userId, deletedAt: null };

    const [documents, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
        include: { canal: { select: { id: true, nom: true } }, ...CATEGORIES },
      }),
      this.prisma.document.count({ where }),
    ]);

    return { data: documents, meta: meta(total, pg) };
  }

  async searchDocuments(
    query: string,
    typeFichier?: string,
    page: number = 1,
    limit: number = 20,
  ) {
    if (!query || !query.trim())
      throw new BadRequestException('Paramètre q requis');
    if (typeFichier && !TYPES_FICHIER.includes(typeFichier)) {
      throw new BadRequestException('Type de fichier invalide');
    }
    const pg = paginate(page, limit);

    const where: any = {
      deletedAt: null,
      estPublic: true,
      estMasque: false,
      accessScope: 'public', // les documents restreints n'apparaissent pas dans la recherche globale
      AND: [
        {
          OR: [
            { canalId: null },
            { canal: { estPublic: true, estActif: true } },
          ],
        },
      ],
      OR: [
        { titre: { contains: query.trim(), mode: 'insensitive' } },
        { description: { contains: query.trim(), mode: 'insensitive' } },
      ],
    };
    if (typeFichier) where.typeFichier = typeFichier;

    const [documents, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
        include: {
          uploader: {
            select: {
              id: true,
              profil: { select: { prenom: true, nom: true, avatarUrl: true } },
            },
          },
          canal: { select: { id: true, nom: true } },
          ...CATEGORIES,
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    return { data: documents, meta: meta(total, pg) };
  }

  // ---------- Creation / modification ----------

  async createDocument(user: Actor, dto: CreateDocumentDto) {
    if (dto.canalId) {
      await this.canalAccess.assertCanAccess(user, dto.canalId);
    }

    // Le fichier doit avoir ete televerse par cet utilisateur et ne servir qu'une fois
    if (!this.uploads.ownsDocument(user.id, dto.fichier)) {
      throw new BadRequestException(
        "Fichier introuvable : téléversez-le d'abord via POST /documents/upload",
      );
    }
    const info = await this.uploads.info(dto.fichier);
    const deja = await this.prisma.document.findFirst({
      where: { urlFichier: dto.fichier },
      select: { id: true },
    });
    if (deja)
      throw new ConflictException('Ce fichier est déjà rattaché à un document');

    const typeFichier = dto.typeFichier ?? classerType(dto.titre);

    // Categorie: celle donnee, sinon devinee d'apres le titre si autoClasser
    let categoryId = dto.categoryId;
    let subcategoryId = dto.subcategoryId;
    if (dto.autoClasser && !categoryId) {
      const cats = await this.prisma.documentCategory.findMany({
        where: { estActive: true },
        select: {
          id: true,
          nom: true,
          subcategories: {
            where: { estActive: true },
            select: { id: true, nom: true },
          },
        },
      });
      const s = suggererCategorie(dto.titre, cats);
      categoryId = s.categoryId;
      subcategoryId = s.subcategoryId;
    }
    if (subcategoryId && !categoryId)
      throw new BadRequestException('categoryId requis avec subcategoryId');
    if (categoryId) {
      const cat = await this.prisma.documentCategory.findUnique({
        where: { id: categoryId },
      });
      if (!cat || !cat.estActive)
        throw new BadRequestException('Catégorie invalide');
    }
    if (subcategoryId) {
      const sub = await this.prisma.documentSubcategory.findUnique({
        where: { id: subcategoryId },
      });
      if (!sub || !sub.estActive || sub.categoryId !== categoryId) {
        throw new BadRequestException(
          'Sous-catégorie invalide pour cette catégorie',
        );
      }
    }

    // Acces restreint: il faut au moins un critere
    const restricted = dto.accessScope === 'restricted';
    const niveaux = dto.allowedNiveaux ?? [];
    const filieres = dto.allowedFiliereIds ?? [];
    if (restricted && !niveaux.length && !filieres.length) {
      throw new BadRequestException(
        'Un accès restreint exige au moins un niveau ou une filière',
      );
    }
    if (!restricted && (niveaux.length || filieres.length)) {
      throw new BadRequestException(
        'Niveaux et filières exigent accessScope = restricted',
      );
    }
    if (filieres.length) {
      const n = await this.prisma.filiere.count({
        where: { id: { in: filieres } },
      });
      if (n !== new Set(filieres).size)
        throw new BadRequestException('Filière inconnue');
    }

    // Dossier: celui demande (meme portee que le document), sinon un dossier par type
    let dossierId: string | undefined = dto.dossierId;
    if (dossierId) {
      const d = await this.prisma.documentDossier.findUnique({
        where: { id: dossierId },
      });
      const memePortee =
        !!d &&
        (d.canalId ?? null) === (dto.canalId ?? null) &&
        (d.canalId ? true : d.proprietaireId === user.id);
      if (!memePortee)
        throw new BadRequestException('Dossier invalide pour ce document');
    } else if (dto.autoClasser) {
      dossierId = await this.dossiers.ensureTypeFolder(
        { canalId: dto.canalId ?? null, userId: user.id },
        typeFichier,
      );
    }

    // Document + point de reputation (RG-06) dans la meme transaction
    const [document] = await this.prisma.$transaction([
      this.prisma.document.create({
        data: {
          canalId: dto.canalId,
          uploaderId: user.id,
          titre: dto.titre.trim(),
          description: dto.description,
          typeFichier,
          urlFichier: dto.fichier,
          mimeType: info.mimeType,
          tailleOctets: info.tailleOctets,
          estPublic: dto.estPublic ?? true,
          categoryId,
          subcategoryId,
          dossierId,
          accessScope: restricted ? 'restricted' : 'public',
          allowedNiveaux: niveaux,
          allowedFiliereIds: filieres,
        },
        include: {
          uploader: UPLOADER,
          ...CATEGORIES,
          dossier: { select: { id: true, nom: true } },
        },
      }),
      this.prisma.profil.updateMany({
        where: { utilisateurId: user.id },
        data: { scoreReputation: { increment: 1 } },
      }),
    ]);

    return document;
  }
  async updateDocument(
    userId: string,
    documentId: string,
    dto: UpdateDocumentDto,
  ) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    if (document.uploaderId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez modifier que vos propres documents',
      );
    }

    return this.prisma.document.update({
      where: { id: documentId },
      data: {
        ...(dto.titre && { titre: dto.titre }),
        ...(dto.description && { description: dto.description }),
        ...(dto.estPublic !== undefined && { estPublic: dto.estPublic }),
      },
    });
  }

  // Deplacer un document dans un dossier (dossierId = null: retour a la racine)
  async deplacerDocument(
    user: Actor,
    documentId: string,
    dossierId: string | null | undefined,
  ) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    const isOwner = document.uploaderId === user.id;
    const isMod = await this.canalAccess.canModerate(user, document.canalId);
    if (!isOwner && !(document.canalId && isMod)) {
      throw new ForbiddenException(
        'Vous ne pouvez déplacer que vos propres documents',
      );
    }
    if (dossierId) {
      const d = await this.prisma.documentDossier.findUnique({
        where: { id: dossierId },
      });
      const memePortee =
        !!d &&
        (d.canalId ?? null) === (document.canalId ?? null) &&
        (d.canalId ? true : d.proprietaireId === user.id);
      if (!memePortee)
        throw new BadRequestException('Dossier invalide pour ce document');
    }
    return this.prisma.document.update({
      where: { id: documentId },
      data: { dossierId: dossierId ?? null },
      include: { dossier: { select: { id: true, nom: true } } },
    });
  }

  async deleteDocument(userId: string, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    if (document.uploaderId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez supprimer que vos propres documents',
      );
    }

    return this.prisma.document.update({
      where: { id: documentId },
      data: { deletedAt: new Date() },
    });
  }

  // ---------- Moderation ----------

  async hideDocument(user: Actor, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    await this.canalAccess.assertCanModerate(user, document.canalId);

    const updated = await this.prisma.document.update({
      where: { id: documentId },
      data: { estMasque: true },
    });
    this.notifications.notifySafe(
      document.uploaderId,
      'moderation',
      'Document masqué',
      `Votre document « ${document.titre} » a été masqué par la modération.`,
      { documentId },
    );
    return updated;
  }

  async unhideDocument(user: Actor, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document || document.deletedAt)
      throw new NotFoundException('Document introuvable');
    await this.canalAccess.assertCanModerate(user, document.canalId);

    return this.prisma.document.update({
      where: { id: documentId },
      data: { estMasque: false },
    });
  }
}
