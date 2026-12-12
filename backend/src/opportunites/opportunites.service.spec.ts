import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OpportunitesService } from './opportunites.service';

function setup(overrides: Record<string, any> = {}) {
  const prisma: any = {
    entreprise: { findFirst: jest.fn().mockResolvedValue(null) },
    opportunite: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    opportuniteTag: {
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({}),
    },
    // $transaction exécute le callback avec prisma lui-même comme tx
    $transaction: jest.fn((cb: any) => cb(prisma)),
    ...overrides,
  };
  const notifications = { notifySafe: jest.fn() };
  const svc = new OpportunitesService(prisma, notifications as any);
  return { svc, prisma, notifications };
}

const dtoCreate: any = {
  titre: 'Stage',
  description: 'Desc',
  typeOffre: 'stage',
  tags: ['Dev', 'web'],
};

describe('OpportunitesService.searchOpportunites', () => {
  it('rejette une recherche sans query', async () => {
    const { svc } = setup();
    await expect(svc.searchOpportunites('', 1, 20)).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.searchOpportunites('   ', 1, 20)).rejects.toThrow(
      BadRequestException,
    );
    // @ts-expect-error query absente
    await expect(svc.searchOpportunites(undefined, 1, 20)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('cherche sur titre, description et entreprise avec la query trimée', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findMany.mockResolvedValue([]);
    prisma.opportunite.count.mockResolvedValue(0);

    await svc.searchOpportunites('  data  ', 1, 20);

    const where = prisma.opportunite.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { titre: { contains: 'data', mode: 'insensitive' } },
      { description: { contains: 'data', mode: 'insensitive' } },
      { entreprise: { contains: 'data', mode: 'insensitive' } },
    ]);
  });
});

describe('OpportunitesService.getOpportuniteById', () => {
  const base = {
    id: 'o1',
    deletedAt: null,
    estMasque: false,
    auteurId: 'u2',
    titre: 'Offre',
  };

  it('increment les vues par defaut', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(base);
    prisma.opportunite.update.mockResolvedValue(base);

    await svc.getOpportuniteById('o1');
    expect(prisma.opportunite.update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: { nbVues: { increment: 1 } },
    });
  });

  it('ne compte pas de vue quand countView=false', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(base);

    await svc.getOpportuniteById('o1', false);
    expect(prisma.opportunite.update).not.toHaveBeenCalled();
  });

  it('introuvable si supprimee ou masquee', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue({
      ...base,
      deletedAt: new Date(),
    });
    await expect(svc.getOpportuniteById('o1')).rejects.toThrow(
      NotFoundException,
    );

    prisma.opportunite.findUnique.mockResolvedValue({
      ...base,
      estMasque: true,
    });
    await expect(svc.getOpportuniteById('o1')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('OpportunitesService.createOpportunite', () => {
  it('cree opportunite et tags dans une transaction, sans compter de vue', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.create.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'o1',
      deletedAt: null,
      estMasque: false,
      auteurId: 'u1',
      titre: 'Stage',
    });

    await svc.createOpportunite('u1', dtoCreate);

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.opportuniteTag.create).toHaveBeenCalledTimes(2);
    expect(prisma.opportuniteTag.create).toHaveBeenCalledWith({
      data: { opportuniteId: 'o1', tag: 'dev' },
    });
    // getOpportuniteById(id, false) -> pas d'increment nbVues
    expect(prisma.opportunite.update).not.toHaveBeenCalled();
  });

  it('un tag en double ne casse pas la transaction (comportement existant conserve)', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.create.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'o1',
      deletedAt: null,
      estMasque: false,
      auteurId: 'u1',
    });

    await svc.createOpportunite('u1', { ...dtoCreate, tags: ['Dev', 'DEV'] });
    expect(prisma.opportuniteTag.create).toHaveBeenCalledTimes(2);
  });
});

describe('OpportunitesService.updateOpportunite', () => {
  const existing = { id: 'o1', auteurId: 'u1', deletedAt: null };

  it('interdit de modifier la opportunite d un autre', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue({
      ...existing,
      auteurId: 'u2',
    });
    await expect(svc.updateOpportunite('u1', 'o1', {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('remplace les tags dans la transaction', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(existing);
    prisma.opportunite.update.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique
      .mockResolvedValueOnce(existing) // check auteur
      .mockResolvedValue({
        id: 'o1',
        deletedAt: null,
        estMasque: false,
        auteurId: 'u1',
      }); // getById

    await svc.updateOpportunite('u1', 'o1', { tags: ['data'] });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.opportuniteTag.deleteMany).toHaveBeenCalledWith({
      where: { opportuniteId: 'o1' },
    });
    expect(prisma.opportuniteTag.create).toHaveBeenCalledWith({
      data: { opportuniteId: 'o1', tag: 'data' },
    });
  });
});

describe('OpportunitesService.deleteOpportunite', () => {
  it('soft delete uniquement par l auteur', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'o1',
      auteurId: 'u2',
      deletedAt: null,
    });
    await expect(svc.deleteOpportunite('u1', 'o1')).rejects.toThrow(
      ForbiddenException,
    );

    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'o1',
      auteurId: 'u1',
      deletedAt: null,
    });
    prisma.opportunite.update.mockResolvedValue({});
    await svc.deleteOpportunite('u1', 'o1');
    expect(prisma.opportunite.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { deletedAt: expect.any(Date) } }),
    );
  });
});

describe('OpportunitesService.createOpportunite - moderation a la creation', () => {
  async function creer(role?: string, ent: any = null) {
    const { svc, prisma } = setup();
    prisma.entreprise.findFirst.mockResolvedValue(ent);
    prisma.opportunite.create.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'o1',
      deletedAt: null,
      estMasque: false,
      auteurId: 'u1',
      titre: 'Stage',
    });
    await svc.createOpportunite('u1', dtoCreate, role);
    return prisma.opportunite.create.mock.calls[0][0].data.estMasque;
  }

  it('un etudiant sans entreprise: offre masquee (en attente)', async () => {
    expect(await creer('student')).toBe(true);
  });

  it('un representant avec entreprise active: publiee directement', async () => {
    expect(await creer('company', { id: 'e1', nom: 'ACME' })).toBe(false);
  });

  it('un admin: publiee directement', async () => {
    expect(await creer('admin')).toBe(false);
  });
});

describe('OpportunitesService - offre en attente (masquee)', () => {
  const masquee = {
    id: 'o1',
    deletedAt: null,
    estMasque: true,
    auteurId: 'u1',
    titre: 'Stage',
  };

  it('getOpportuniteById: l auteur voit son offre en attente', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(masquee);
    const r = await svc.getOpportuniteById('o1', false, {
      id: 'u1',
      role: 'student',
    });
    expect(r.id).toBe('o1');
  });

  it('getOpportuniteById: un admin la voit', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(masquee);
    const r = await svc.getOpportuniteById('o1', false, {
      id: 'a1',
      role: 'admin',
    });
    expect(r.id).toBe('o1');
  });

  it('getOpportuniteById: un autre etudiant ne la voit pas', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(masquee);
    await expect(
      svc.getOpportuniteById('o1', false, { id: 'u2', role: 'student' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('createOpportunite: un etudiant recoit son offre en attente, pas un 404', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.create.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique.mockResolvedValue(masquee);
    const r = await svc.createOpportunite('u1', dtoCreate, 'student');
    expect(r.id).toBe('o1');
  });

  it('updateOpportunite: l auteur peut modifier son offre en attente', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.update.mockResolvedValue({ id: 'o1' });
    prisma.opportunite.findUnique
      .mockResolvedValueOnce({ id: 'o1', auteurId: 'u1', deletedAt: null })
      .mockResolvedValue(masquee);
    const r = await svc.updateOpportunite('u1', 'o1', { titre: 'Nouveau' });
    expect(r.id).toBe('o1');
  });
});
