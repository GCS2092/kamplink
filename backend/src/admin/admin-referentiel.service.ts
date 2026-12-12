import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUniversiteDto, UpdateUniversiteDto } from './dto/universite.dto';
import { CreateFiliereDto, UpdateFiliereDto } from './dto/filiere.dto';

@Injectable()
export class AdminReferentielService {
  constructor(private prisma: PrismaService) {}

  private audit(adminId: string, action: string, ressource: string, ressourceId: string, metadata?: any) {
    return this.prisma.auditLog.create({
      data: { utilisateurId: adminId, action, ressource, ressourceId, metadata },
    });
  }

  // Les universites et filieres inactives restent visibles pour les admins
  listUniversites() {
    return this.prisma.universite.findMany({
      orderBy: { nom: 'asc' },
      include: { _count: { select: { filieres: true, profils: true } } },
    });
  }

  async createUniversite(adminId: string, dto: CreateUniversiteDto) {
    const created = await this.prisma.universite.create({
      data: {
        nom: dto.nom.trim(),
        ville: dto.ville.trim(),
        ...(dto.pays !== undefined && { pays: dto.pays.trim() }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
      },
    });
    await this.audit(adminId, 'CREATE_UNIVERSITE', 'universite', created.id, { nom: created.nom });
    return created;
  }

  async updateUniversite(adminId: string, id: string, dto: UpdateUniversiteDto) {
    const existing = await this.prisma.universite.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Universite introuvable');
    const data: any = {};
    if (dto.nom !== undefined) data.nom = dto.nom.trim();
    if (dto.ville !== undefined) data.ville = dto.ville.trim();
    if (dto.pays !== undefined) data.pays = dto.pays.trim();
    if (dto.logoUrl !== undefined) data.logoUrl = dto.logoUrl;
    if (dto.estActif !== undefined) data.estActif = dto.estActif;
    if (Object.keys(data).length === 0)
      throw new BadRequestException('Aucun champ a modifier');
    const updated = await this.prisma.universite.update({ where: { id }, data });
    await this.audit(adminId, 'UPDATE_UNIVERSITE', 'universite', id, data);
    return updated;
  }

  async listFilieres(universiteId: string) {
    const u = await this.prisma.universite.findUnique({ where: { id: universiteId } });
    if (!u) throw new NotFoundException('Universite introuvable');
    return this.prisma.filiere.findMany({
      where: { universiteId },
      orderBy: { nom: 'asc' },
    });
  }

  async createFiliere(adminId: string, universiteId: string, dto: CreateFiliereDto) {
    const u = await this.prisma.universite.findUnique({ where: { id: universiteId } });
    if (!u) throw new NotFoundException('Universite introuvable');
    const created = await this.prisma.filiere.create({
      data: {
        universiteId,
        nom: dto.nom.trim(),
        ...(dto.code !== undefined && { code: dto.code.trim() }),
      },
    });
    await this.audit(adminId, 'CREATE_FILIERE', 'filiere', created.id, { universiteId, nom: created.nom });
    return created;
  }

  async updateFiliere(adminId: string, id: string, dto: UpdateFiliereDto) {
    const existing = await this.prisma.filiere.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Filiere introuvable');
    const data: any = {};
    if (dto.nom !== undefined) data.nom = dto.nom.trim();
    if (dto.code !== undefined) data.code = dto.code.trim();
    if (dto.estActif !== undefined) data.estActif = dto.estActif;
    if (Object.keys(data).length === 0)
      throw new BadRequestException('Aucun champ a modifier');
    const updated = await this.prisma.filiere.update({ where: { id }, data });
    await this.audit(adminId, 'UPDATE_FILIERE', 'filiere', id, data);
    return updated;
  }
}