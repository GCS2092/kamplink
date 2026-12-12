import { NotFoundException } from '@nestjs/common';
import { OpportunitesService } from './opportunites.service';

function setup() {
  const prisma: any = {
    opportunite: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'o1', ...data })),
    },
  };
  const notifications = { notifySafe: jest.fn() };
  return { svc: new OpportunitesService(prisma, notifications as any), prisma, notifications };
}

const opp = { id: 'o1', titre: 'Stage', auteurId: 'u2' };

describe('OpportunitesService.getAllOpportunites', () => {
  it('base: seulement les offres actives, visibles et non supprimees', async () => {
    const { svc, prisma } = setup();
    await svc.getAllOpportunites();
    expect(prisma.opportunite.findMany.mock.calls[0][0].where).toEqual({
      estActive: true,
      estMasque: false,
      deletedAt: null,
    });
  });

  it('filtres: type, domaine (insensible a la casse), niveau, non expirees', async () => {
    const { svc, prisma } = setup();
    await svc.getAllOpportunites(1, 20, {
      typeOffre: 'stage',
      domaine: 'info',
      niveauRequis: 'L3',
      estExpiree: false,
    });
    expect(prisma.opportunite.findMany.mock.calls[0][0].where).toEqual({
      estActive: true,
      estMasque: false,
      deletedAt: null,
      typeOffre: 'stage',
      domaine: { contains: 'info', mode: 'insensitive' },
      niveauRequis: 'L3',
      estExpiree: false,
    });
  });

  it('pagination bornee et meta', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.count.mockResolvedValue(250);
    const r = await svc.getAllOpportunites(3, 5000);
    const args = prisma.opportunite.findMany.mock.calls[0][0];
    expect(args.take).toBe(100);
    expect(args.skip).toBe(200);
    expect(r.meta).toEqual({ total: 250, page: 3, limit: 100, totalPages: 3 });
  });
});

describe('OpportunitesService.getMyOpportunites', () => {
  it('l auteur voit aussi ses offres en attente (pas de filtre estMasque)', async () => {
    const { svc, prisma } = setup();
    await svc.getMyOpportunites('u1');
    expect(prisma.opportunite.findMany.mock.calls[0][0].where).toEqual({
      auteurId: 'u1',
      deletedAt: null,
    });
  });
});

describe('OpportunitesService - moderation', () => {
  it('approve: offre inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(null);
    await expect(svc.approveOpportunite('o1')).rejects.toThrow(NotFoundException);
  });

  it('approve: publie et previent l auteur', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp);
    await svc.approveOpportunite('o1');
    expect(prisma.opportunite.update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: { estMasque: false },
    });
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u2', 'opportunite', 'Opportunité approuvée', expect.any(String), { opportuniteId: 'o1' },
    );
  });

  it('reject: masque et previent l auteur', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp);
    await svc.rejectOpportunite('o1');
    expect(prisma.opportunite.update.mock.calls[0][0].data).toEqual({ estMasque: true });
    expect(notifications.notifySafe.mock.calls[0][1]).toBe('moderation');
  });

  it('reject et expire: offre inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(null);
    await expect(svc.rejectOpportunite('o1')).rejects.toThrow(NotFoundException);
    await expect(svc.markAsExpired('o1')).rejects.toThrow(NotFoundException);
  });

  it('expire: marque expiree sans notification', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp);
    await svc.markAsExpired('o1');
    expect(prisma.opportunite.update.mock.calls[0][0].data).toEqual({ estExpiree: true });
    expect(notifications.notifySafe).not.toHaveBeenCalled();
  });
});