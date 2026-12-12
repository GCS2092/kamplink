import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const ROLES = [
  'student',
  'delegate',
  'content_admin',
  'company',
  'admin',
  'superadmin',
];

// Garde les 3 derniers caracteres: assez pour reconnaitre un compte, pas pour le contacter
export function masquerTelephone(t?: string | null): string | null {
  if (!t) return null;
  return t.length <= 3 ? '***' : '*'.repeat(t.length - 3) + t.slice(-3);
}

@Injectable()
export class AdminUsersService {
  constructor(private prisma: PrismaService) {}

  async list(opts: {
    q?: string;
    role?: string;
    banni?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(opts.page) || 1);
    const limit = Math.min(Math.max(1, Number(opts.limit) || 20), 100);
    const where: any = { deletedAt: null };

    if (opts.role) {
      if (!ROLES.includes(opts.role))
        throw new BadRequestException('Role invalide');
      where.role = opts.role;
    }
    if (opts.banni === 'true') where.estBanni = true;
    else if (opts.banni === 'false') where.estBanni = false;

    const q = (opts.q || '').trim();
    if (q.length > 100) throw new BadRequestException('Recherche trop longue');
    if (q) {
      if (/^\+?\d{4,}$/.test(q)) {
        where.telephone = { contains: q };
      } else {
        where.AND = q
          .split(/\s+/)
          .slice(0, 4)
          .map((terme) => ({
            OR: [
              { profil: { is: { prenom: { contains: terme, mode: 'insensitive' } } } },
              { profil: { is: { nom: { contains: terme, mode: 'insensitive' } } } },
            ],
          }));
      }
    }

    const [rows, total] = await Promise.all([
      this.prisma.utilisateur.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          role: true,
          estActif: true,
          estBanni: true,
          banniLe: true,
          createdAt: true,
          telephone: true, // masque avant envoi
          profil: {
            select: {
              prenom: true,
              nom: true,
              niveau: true,
              statutVerification: true,
              scoreReputation: true,
              universite: { select: { id: true, nom: true } },
              filiere: { select: { id: true, nom: true } },
            },
          },
        },
      }),
      this.prisma.utilisateur.count({ where }),
    ]);

    const data = rows.map((u: any) => {
      const { telephone, ...rest } = u;
      return { ...rest, telephoneMasque: masquerTelephone(telephone) };
    });
    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}