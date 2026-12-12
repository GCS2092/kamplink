import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateOpportuniteDto } from './dto/create-opportunite.dto';
import { UpdateOpportuniteDto } from './dto/update-opportunite.dto';

@Injectable()
export class OpportunitesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  // ─────────────────────────────────────────
  // LECTURE (authentification requise)
  // ─────────────────────────────────────────

  async getAllOpportunites(
    page: number = 1,
    limit: number = 20,
    filters?: {
      typeOffre?: string;
      domaine?: string;
      niveauRequis?: string;
      estExpiree?: boolean;
    },
  ) {
    page = Math.max(1, page || 1);
    limit = Math.min(Math.max(1, limit || 20), 100);
    const skip = (page - 1) * limit;

    const where: any = {
      estActive: true,
      estMasque: false,
      deletedAt: null,
    };

    if (filters?.typeOffre) where.typeOffre = filters.typeOffre;
    if (filters?.domaine)
      where.domaine = { contains: filters.domaine, mode: 'insensitive' };
    if (filters?.niveauRequis) where.niveauRequis = filters.niveauRequis;
    if (filters?.estExpiree === false) where.estExpiree = false;

    const [opportunites, total] = await Promise.all([
      this.prisma.opportunite.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          auteur: {
            select: {
              id: true,
              profil: {
                select: {
                  prenom: true,
                  nom: true,
                  avatarUrl: true,
                },
              },
            },
          },
          tags: true,
          _count: {
            select: { signalements: true },
          },
        },
      }),
      this.prisma.opportunite.count({ where }),
    ]);

    return {
      data: opportunites,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getOpportuniteById(
    opportuniteId: string,
    countView: boolean = true,
    viewer?: { id: string; role?: string },
  ) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
      include: {
        auteur: {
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
        },
        tags: true,
        _count: {
          select: { signalements: true },
        },
      },
    });

    if (!opportunite || opportunite.deletedAt) {
      throw new NotFoundException('Opportunité introuvable');
    }

    const estModerateur = ['admin', 'superadmin', 'content_admin'].includes(
      viewer?.role ?? '',
    );
    const estAuteur = !!viewer && viewer.id === opportunite.auteurId;
    if (opportunite.estMasque && !estAuteur && !estModerateur)
      throw new NotFoundException('Opportunité introuvable');

    // Incrémenter les vues (uniquement sur lecture publique, pas après create/update)
    if (countView) {
      await this.prisma.opportunite.update({
        where: { id: opportuniteId },
        data: { nbVues: { increment: 1 } },
      });
    }

    return opportunite;
  }

  async searchOpportunites(
    query: string,
    page: number = 1,
    limit: number = 20,
  ) {
    if (!query || !query.trim())
      throw new BadRequestException('Paramètre q requis');
    page = Math.max(1, page || 1);
    limit = Math.min(Math.max(1, limit || 20), 100);
    const skip = (page - 1) * limit;

    const where: any = {
      estActive: true,
      estMasque: false,
      deletedAt: null,
      OR: [
        { titre: { contains: query.trim(), mode: 'insensitive' } },
        { description: { contains: query.trim(), mode: 'insensitive' } },
        { entreprise: { contains: query.trim(), mode: 'insensitive' } },
      ],
    };

    const [opportunites, total] = await Promise.all([
      this.prisma.opportunite.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          auteur: {
            select: {
              id: true,
              profil: {
                select: {
                  prenom: true,
                  nom: true,
                },
              },
            },
          },
          tags: true,
        },
      }),
      this.prisma.opportunite.count({ where }),
    ]);

    return {
      data: opportunites,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ─────────────────────────────────────────
  // MES OPPORTUNITÉS (créées par l'utilisateur)
  // ─────────────────────────────────────────

  async getMyOpportunites(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    page = Math.max(1, page || 1);
    limit = Math.min(Math.max(1, limit || 20), 100);
    const skip = (page - 1) * limit;

    const [opportunites, total] = await Promise.all([
      this.prisma.opportunite.findMany({
        where: {
          auteurId: userId,
          deletedAt: null,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          tags: true,
          _count: {
            select: { signalements: true },
          },
        },
      }),
      this.prisma.opportunite.count({
        where: { auteurId: userId, deletedAt: null },
      }),
    ]);

    return {
      data: opportunites,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ─────────────────────────────────────────
  // CRÉATION / MODIFICATION
  // ─────────────────────────────────────────

  async createOpportunite(
    userId: string,
    dto: CreateOpportuniteDto,
    role?: string,
  ) {
    // Entreprise active du representant: rattachement automatique
    const ent = await this.prisma.entreprise.findFirst({
      where: { representantId: userId, statut: 'active' },
      select: { id: true, nom: true },
    });

    // Opportunité + tags dans la même transaction (pas d'état intermédiaire)
    const opportunite = await this.prisma.$transaction(async (tx) => {
      const created = await tx.opportunite.create({
        data: {
          auteurId: userId,
          entrepriseId: ent?.id,
          // Moderation: publication directe seulement pour une entreprise active ou un admin
          estMasque: !(
            ent ||
            ['admin', 'superadmin', 'content_admin'].includes(role ?? '')
          ),
          titre: dto.titre,
          description: dto.description,
          entreprise: dto.entreprise,
          typeOffre: dto.typeOffre,
          domaine: dto.domaine,
          niveauRequis: dto.niveauRequis,
          dateLimite: dto.dateLimite ? new Date(dto.dateLimite) : null,
          localisation: dto.localisation,
          urlExterne: dto.urlExterne,
        },
        include: {
          auteur: {
            select: {
              id: true,
              profil: {
                select: {
                  prenom: true,
                  nom: true,
                },
              },
            },
          },
        },
      });

      if (dto.tags && dto.tags.length > 0) {
        await Promise.all(
          dto.tags.map((tag) =>
            tx.opportuniteTag.create({
              data: {
                opportuniteId: created.id,
                tag: tag.toLowerCase().trim(),
              },
            }),
          ),
        );
      }

      return created;
    });

    return this.getOpportuniteById(opportunite.id, false, { id: userId, role });
  }

  async updateOpportunite(
    userId: string,
    opportuniteId: string,
    dto: UpdateOpportuniteDto,
  ) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
    });

    if (!opportunite || opportunite.deletedAt) {
      throw new NotFoundException('Opportunité introuvable');
    }

    if (opportunite.auteurId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez modifier que vos propres opportunités',
      );
    }

    // Mise à jour + remplacement des tags dans la même transaction
    const updated = await this.prisma.$transaction(async (tx) => {
      const opp = await tx.opportunite.update({
        where: { id: opportuniteId },
        data: {
          ...(dto.titre && { titre: dto.titre }),
          ...(dto.description && { description: dto.description }),
          ...(dto.entreprise !== undefined && { entreprise: dto.entreprise }),
          ...(dto.typeOffre && { typeOffre: dto.typeOffre }),
          ...(dto.domaine !== undefined && { domaine: dto.domaine }),
          ...(dto.niveauRequis && { niveauRequis: dto.niveauRequis }),
          ...(dto.dateLimite && { dateLimite: new Date(dto.dateLimite) }),
          ...(dto.localisation !== undefined && {
            localisation: dto.localisation,
          }),
          ...(dto.urlExterne !== undefined && { urlExterne: dto.urlExterne }),
          ...(dto.estActive !== undefined && { estActive: dto.estActive }),
        },
      });

      if (dto.tags) {
        await tx.opportuniteTag.deleteMany({ where: { opportuniteId } });
        if (dto.tags.length > 0) {
          await Promise.all(
            dto.tags.map((tag) =>
              tx.opportuniteTag.create({
                data: {
                  opportuniteId,
                  tag: tag.toLowerCase().trim(),
                },
              }),
            ),
          );
        }
      }

      return opp;
    });

    return this.getOpportuniteById(updated.id, false, { id: userId });
  }

  async deleteOpportunite(userId: string, opportuniteId: string) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
    });

    if (!opportunite || opportunite.deletedAt) {
      throw new NotFoundException('Opportunité introuvable');
    }

    if (opportunite.auteurId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez supprimer que vos propres opportunités',
      );
    }

    // Soft delete
    return this.prisma.opportunite.update({
      where: { id: opportuniteId },
      data: { deletedAt: new Date() },
    });
  }

  // ─────────────────────────────────────────
  // ADMIN / MODÉRATION
  // ─────────────────────────────────────────

  async approveOpportunite(opportuniteId: string) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
    });
    if (!opportunite) throw new NotFoundException('Opportunité introuvable');

    const updated = await this.prisma.opportunite.update({
      where: { id: opportuniteId },
      data: { estMasque: false },
    });
    this.notifications.notifySafe(
      opportunite.auteurId,
      'opportunite',
      'Opportunité approuvée',
      `Votre opportunité « ${opportunite.titre} » est visible.`,
      { opportuniteId },
    );
    return updated;
  }

  async rejectOpportunite(opportuniteId: string) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
    });
    if (!opportunite) throw new NotFoundException('Opportunité introuvable');

    const updated = await this.prisma.opportunite.update({
      where: { id: opportuniteId },
      data: { estMasque: true },
    });
    this.notifications.notifySafe(
      opportunite.auteurId,
      'moderation',
      'Opportunité rejetée',
      `Votre opportunité « ${opportunite.titre} » a été rejetée par la modération.`,
      { opportuniteId },
    );
    return updated;
  }

  async markAsExpired(opportuniteId: string) {
    const opportunite = await this.prisma.opportunite.findUnique({
      where: { id: opportuniteId },
    });
    if (!opportunite) throw new NotFoundException('Opportunité introuvable');

    return this.prisma.opportunite.update({
      where: { id: opportuniteId },
      data: { estExpiree: true },
    });
  }
}
