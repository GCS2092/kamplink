import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GLOBAL_ADMIN_ROLES } from '../common/services/canal-access.service';
import { SignalementsService } from './signalements.service';

function setup() {
  const prisma: any = {
    signalement: {
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 's1', ...data })),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    canalMembre: {
      findMany: jest.fn().mockResolvedValue([{ canalId: 'c1' }, { canalId: 'c2' }]),
    },
  };
  const svc = new (SignalementsService as any)(prisma) as SignalementsService;
  return { svc, prisma };
}

const admin = { id: 'a1', role: GLOBAL_ADMIN_ROLES[0] };
const delegate = { id: 'd1', role: 'delegate' };

describe('SignalementsService.createSignalement', () => {
  it('sans cible: 400', async () => {
    const { svc, prisma } = setup();
    await expect(svc.createSignalement('u1', { raison: 'spam' } as any)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.signalement.create).not.toHaveBeenCalled();
  });

  it('cree un signalement ouvert rattache au rapporteur', async () => {
    const { svc, prisma } = setup();
    await svc.createSignalement('u1', { raison: 'spam', messageId: 'm1', details: 'x' } as any);
    expect(prisma.signalement.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ rapporteurId: 'u1', messageId: 'm1', statut: 'ouvert', raison: 'spam' }),
    );
  });
});

describe('SignalementsService - perimetre de lecture', () => {
  it('admin global: aucun filtre de canal', async () => {
    const { svc, prisma } = setup();
    await svc.getAllSignalements(admin, 'ouvert');
    const where = prisma.signalement.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ statut: 'ouvert' });
    expect(prisma.canalMembre.findMany).not.toHaveBeenCalled();
  });

  it('delegue: limite aux canaux ou il est admin ou moderateur (non archive)', async () => {
    const { svc, prisma } = setup();
    await svc.getAllSignalements(delegate);
    expect(prisma.canalMembre.findMany.mock.calls[0][0].where).toEqual({
      utilisateurId: 'd1',
      role: { in: ['admin', 'moderateur'] },
      estArchive: false,
    });
    expect(prisma.signalement.findMany.mock.calls[0][0].where.OR).toEqual([
      { message: { canalId: { in: ['c1', 'c2'] } } },
      { document: { canalId: { in: ['c1', 'c2'] } } },
    ]);
  });

  it('pagination bornee a 100', async () => {
    const { svc, prisma } = setup();
    const r = await svc.getAllSignalements(admin, undefined, 1, 5000);
    expect(prisma.signalement.findMany.mock.calls[0][0].take).toBe(100);
    expect(r.meta.limit).toBe(100);
  });

  it('detail: hors perimetre = 404', async () => {
    const { svc, prisma } = setup();
    prisma.signalement.findFirst.mockResolvedValue(null);
    await expect(svc.getSignalementById(delegate, 's1')).rejects.toThrow(NotFoundException);
    expect(prisma.signalement.findFirst.mock.calls[0][0].where.OR).toBeDefined();
  });

  it('mes signalements: seulement ceux que j ai faits', async () => {
    const { svc, prisma } = setup();
    await svc.getMySignalements('u1');
    expect(prisma.signalement.findMany.mock.calls[0][0].where).toEqual({ rapporteurId: 'u1' });
  });

  it('modifier hors perimetre: 404 et rien n est ecrit', async () => {
    const { svc, prisma } = setup();
    prisma.signalement.findFirst.mockResolvedValue(null);
    prisma.$transaction = jest.fn();
    await expect(
      svc.updateSignalement('s1', { statut: 'resolu' } as any, 'd1', 'delegate'),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('SignalementsService.getStats', () => {
  it('compte par statut', async () => {
    const { svc, prisma } = setup();
    prisma.signalement.count
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);
    expect(await svc.getStats()).toEqual({ total: 10, ouverts: 4, enCours: 3, resolus: 2, classes: 1 });
  });
});