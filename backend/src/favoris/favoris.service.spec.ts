import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { FavorisService } from './favoris.service';

function setup() {
  const prisma: any = {
    opportunite: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    message: { findUnique: jest.fn() },
    document: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    favori: {
      upsert: jest.fn().mockResolvedValue({ id: 'f1' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const canalAccess = { assertCanAccess: jest.fn().mockResolvedValue(undefined) };
  const svc = new FavorisService(prisma, canalAccess as any);
  return { svc, prisma, canalAccess };
}

const user = { id: 'u1', role: 'student' };
const ok = (extra: any = {}) => ({
  id: 'x1',
  deletedAt: null,
  estMasque: false,
  estActive: true,
  estPublic: true,
  uploaderId: 'u2',
  canalId: null,
  ...extra,
});

describe('FavorisService.add', () => {
  it('type inconnu: 400', async () => {
    const { svc } = setup();
    await expect(svc.add(user, { type: 'autre', ressourceId: 'x1' } as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each([
    ['supprimee', { deletedAt: new Date() }],
    ['masquee', { estMasque: true }],
    ['inactive', { estActive: false }],
  ])('offre %s: introuvable', async (_n, extra) => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(ok(extra));
    await expect(
      svc.add(user, { type: 'opportunite', ressourceId: 'x1' } as any),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.favori.upsert).not.toHaveBeenCalled();
  });

  it('offre visible: favori enregistre sans doublon (upsert)', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(ok());
    await svc.add(user, { type: 'opportunite', ressourceId: 'x1' } as any);
    expect(prisma.favori.upsert).toHaveBeenCalledWith({
      where: {
        utilisateurId_type_ressourceId: {
          utilisateurId: 'u1',
          type: 'opportunite',
          ressourceId: 'x1',
        },
      },
      update: {},
      create: { utilisateurId: 'u1', type: 'opportunite', ressourceId: 'x1' },
    });
  });

  it('message: introuvable s il est masque, acces au canal exige sinon', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.message.findUnique.mockResolvedValue(ok({ canalId: 'c1', estMasque: true }));
    await expect(svc.add(user, { type: 'message', ressourceId: 'x1' } as any)).rejects.toThrow(
      NotFoundException,
    );

    prisma.message.findUnique.mockResolvedValue(ok({ canalId: 'c1' }));
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.add(user, { type: 'message', ressourceId: 'x1' } as any)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.favori.upsert).not.toHaveBeenCalled();
  });

  it('document prive d un autre: introuvable; le sien: accepte', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(ok({ estPublic: false }));
    await expect(svc.add(user, { type: 'document', ressourceId: 'x1' } as any)).rejects.toThrow(
      NotFoundException,
    );
    prisma.document.findUnique.mockResolvedValue(ok({ estPublic: false, uploaderId: 'u1' }));
    await svc.add(user, { type: 'document', ressourceId: 'x1' } as any);
    expect(prisma.favori.upsert).toHaveBeenCalledTimes(1);
  });

  it('document de canal: acces au canal exige', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.document.findUnique.mockResolvedValue(ok({ canalId: 'c9' }));
    await svc.add(user, { type: 'document', ressourceId: 'x1' } as any);
    expect(canalAccess.assertCanAccess).toHaveBeenCalledWith(user, 'c9');
  });
});

describe('FavorisService.remove', () => {
  it('type invalide: 400', async () => {
    const { svc } = setup();
    await expect(svc.remove('u1', 'zzz', 'x1')).rejects.toThrow(BadRequestException);
  });

  it('ne retire que les favoris de l utilisateur', async () => {
    const { svc, prisma } = setup();
    await svc.remove('u1', 'document', 'x1');
    expect(prisma.favori.deleteMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'u1', type: 'document', ressourceId: 'x1' },
    });
  });
});

describe('FavorisService.list', () => {
  it('type invalide: 400', async () => {
    const { svc } = setup();
    await expect(svc.list(user, 'zzz')).rejects.toThrow(BadRequestException);
  });

  it('pagination bornee et filtre par utilisateur', async () => {
    const { svc, prisma } = setup();
    const r = await svc.list(user, 'document', 1, 5000);
    const args = prisma.favori.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ utilisateurId: 'u1', type: 'document' });
    expect(args.take).toBe(100);
    expect(r.meta.limit).toBe(100);
  });

  it('joint offres et documents visibles, ressource null sinon (dont les messages)', async () => {
    const { svc, prisma } = setup();
    prisma.favori.findMany.mockResolvedValue([
      { type: 'opportunite', ressourceId: 'o1' },
      { type: 'message', ressourceId: 'm1' },
      { type: 'document', ressourceId: 'd1' },
    ]);
    prisma.favori.count.mockResolvedValue(3);
    prisma.opportunite.findMany.mockResolvedValue([{ id: 'o1', titre: 'Stage' }]);
    prisma.document.findMany.mockResolvedValue([]);
    const r = await svc.list(user);
    expect(r.data[0].ressource).toEqual({ id: 'o1', titre: 'Stage' });
    expect(r.data[1].ressource).toBeNull();
    expect(r.data[2].ressource).toBeNull();
    const where = prisma.document.findMany.mock.calls[0][0].where;
    expect(where.estMasque).toBe(false);
    expect(where.OR).toEqual([{ estPublic: true }, { uploaderId: 'u1' }]);
  });
});