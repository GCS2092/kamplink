import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GLOBAL_ADMIN_ROLES } from '../common/services/canal-access.service';
import { CanauxService } from './canaux.service';

function setup() {
  const prisma: any = {
    espace: { findUnique: jest.fn() },
    espaceMembre: { findUnique: jest.fn().mockResolvedValue(null) },
    canal: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'c1' }),
      update: jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve({ id: 'c1', ...data })),
    },
    canalMembre: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
    },
    utilisateur: { findUnique: jest.fn().mockResolvedValue({ id: 't1' }) },
    $transaction: jest.fn((cb: any) => cb(prisma)),
  };
  const canalAccess = {
    assertCanAccess: jest.fn().mockResolvedValue(undefined),
    assertCanModerate: jest.fn().mockResolvedValue(undefined),
    assertCanAdminCanal: jest.fn().mockResolvedValue(undefined),
  };
  const svc = new CanauxService(prisma, canalAccess as any);
  return { svc, prisma, canalAccess };
}

const student = { id: 'u1', role: 'student' };
const delegate = { id: 'd1', role: 'delegate' };
const admin = { id: 'a1', role: GLOBAL_ADMIN_ROLES[0] };

const canal = (extra: any = {}) => ({
  id: 'c1',
  espaceId: 'es1',
  estActif: true,
  estPublic: true,
  ...extra,
});

describe('CanauxService.getCanauxByEspace', () => {
  it('espace inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(null);
    await expect(svc.getCanauxByEspace(student, 'es1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('un etudiant ne voit que les canaux publics ou ceux dont il est membre', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1' });
    await svc.getCanauxByEspace(student, 'es1');
    const where = prisma.canal.findMany.mock.calls[0][0].where;
    expect(where.estActif).toBe(true);
    expect(where.OR).toEqual([
      { estPublic: true },
      { membres: { some: { utilisateurId: 'u1' } } },
    ]);
  });

  it('un admin global voit aussi les canaux prives', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1' });
    await svc.getCanauxByEspace(admin, 'es1');
    expect(prisma.canal.findMany.mock.calls[0][0].where.OR).toBeUndefined();
  });
});

describe('CanauxService.getCanalById', () => {
  it('verifie l acces avant de lire', async () => {
    const { svc, prisma, canalAccess } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.getCanalById(student, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.canal.findUnique).not.toHaveBeenCalled();
  });
});

describe('CanauxService.joinCanal', () => {
  it('canal inconnu ou inactif: 404', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal({ estActif: false }));
    await expect(svc.joinCanal('u1', 'c1')).rejects.toThrow(NotFoundException);
  });

  it('canal prive: reserve aux membres de l espace', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal({ estPublic: false }));
    prisma.espaceMembre.findUnique.mockResolvedValue(null);
    await expect(svc.joinCanal('u1', 'c1')).rejects.toThrow(ForbiddenException);
    expect(prisma.canalMembre.create).not.toHaveBeenCalled();
  });

  it('canal prive: un membre de l espace peut le rejoindre', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal({ estPublic: false }));
    prisma.espaceMembre.findUnique.mockResolvedValue({ id: 'm1' });
    await svc.joinCanal('u1', 'c1');
    expect(prisma.canalMembre.create).toHaveBeenCalledWith({
      data: { canalId: 'c1', utilisateurId: 'u1' },
    });
  });

  it('deja membre: 409', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    prisma.canalMembre.findUnique.mockResolvedValue({ id: 'cm1' });
    await expect(svc.joinCanal('u1', 'c1')).rejects.toThrow(ConflictException);
  });

  it('canal public: rejoint meme sans etre membre de l espace (comportement actuel)', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    await svc.joinCanal('u1', 'c1');
    expect(prisma.canalMembre.create).toHaveBeenCalled();
  });
});

describe('CanauxService.leaveCanal', () => {
  it('pas membre: 404', async () => {
    const { svc } = setup();
    await expect(svc.leaveCanal('u1', 'c1')).rejects.toThrow(NotFoundException);
  });

  it('membre: supprime son appartenance', async () => {
    const { svc, prisma } = setup();
    prisma.canalMembre.findUnique.mockResolvedValue({ id: 'cm1' });
    await svc.leaveCanal('u1', 'c1');
    expect(prisma.canalMembre.delete).toHaveBeenCalledWith({ where: { id: 'cm1' } });
  });
});

describe('CanauxService.createCanal', () => {
  const dto: any = { espaceId: 'es1', nom: 'General' };

  it('espace inactif ou inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1', estActif: false });
    await expect(svc.createCanal(delegate, dto)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('un delegue doit etre membre de l espace', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1', estActif: true });
    prisma.espaceMembre.findUnique.mockResolvedValue(null);
    await expect(svc.createCanal(delegate, dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.canal.create).not.toHaveBeenCalled();
  });

  it('un delegue membre cree un canal public et en devient admin', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1', estActif: true });
    prisma.espaceMembre.findUnique.mockResolvedValue({ id: 'm1' });
    await svc.createCanal(delegate, dto);
    expect(prisma.canal.create.mock.calls[0][0].data.estPublic).toBe(true);
    expect(prisma.canalMembre.create).toHaveBeenCalledWith({
      data: { canalId: 'c1', utilisateurId: 'd1', role: 'admin' },
    });
  });

  it('un admin global n a pas besoin d etre membre de l espace', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue({ id: 'es1', estActif: true });
    await svc.createCanal(admin, dto);
    expect(prisma.espaceMembre.findUnique).not.toHaveBeenCalled();
    expect(prisma.canal.create).toHaveBeenCalled();
  });
});

describe('CanauxService.updateCanal / deleteCanal', () => {
  it('canal inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(null);
    await expect(svc.updateCanal(delegate, 'c1', {} as any)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('exige le droit de moderer', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    canalAccess.assertCanModerate.mockRejectedValue(new ForbiddenException());
    await expect(
      svc.updateCanal(student, 'c1', { nom: 'X' } as any),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.canal.update).not.toHaveBeenCalled();
  });

  it('estActif ne change que par un admin global', async () => {
    const a = setup();
    a.prisma.canal.findUnique.mockResolvedValue(canal());
    await a.svc.updateCanal(delegate, 'c1', { nom: 'X', estActif: false } as any);
    expect(a.prisma.canal.update.mock.calls[0][0].data.estActif).toBeUndefined();
    expect(a.prisma.canal.update.mock.calls[0][0].data.nom).toBe('X');

    const b = setup();
    b.prisma.canal.findUnique.mockResolvedValue(canal());
    await b.svc.updateCanal(admin, 'c1', { estActif: false } as any);
    expect(b.prisma.canal.update.mock.calls[0][0].data.estActif).toBe(false);
  });

  it('suppression = desactivation, sous controle du droit d administrer', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    await svc.deleteCanal(delegate, 'c1');
    expect(canalAccess.assertCanAdminCanal).toHaveBeenCalledWith(delegate, 'c1');
    expect(prisma.canal.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { estActif: false },
    });
  });

  it('suppression refusee sans droit: rien n est ecrit', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    canalAccess.assertCanAdminCanal.mockRejectedValue(new ForbiddenException());
    await expect(svc.deleteCanal(student, 'c1')).rejects.toThrow(ForbiddenException);
    expect(prisma.canal.update).not.toHaveBeenCalled();
  });
});

describe('CanauxService.setMemberRole', () => {
  it('sans droit d administrer le canal: refuse', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    canalAccess.assertCanAdminCanal.mockRejectedValue(new ForbiddenException());
    await expect(
      svc.setMemberRole(student, 'c1', 't1', 'moderateur'),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.canalMembre.upsert).not.toHaveBeenCalled();
  });

  it('un non-admin global ne change pas son propre role', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    await expect(
      svc.setMemberRole(delegate, 'c1', 'd1', 'admin'),
    ).rejects.toThrow(BadRequestException);
  });

  it('utilisateur cible inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    prisma.utilisateur.findUnique.mockResolvedValue(null);
    await expect(
      svc.setMemberRole(delegate, 'c1', 't1', 'moderateur'),
    ).rejects.toThrow(NotFoundException);
  });

  it('attribue le role (cree ou met a jour l appartenance, la desarchive)', async () => {
    const { svc, prisma } = setup();
    prisma.canal.findUnique.mockResolvedValue(canal());
    await svc.setMemberRole(delegate, 'c1', 't1', 'moderateur');
    expect(prisma.canalMembre.upsert).toHaveBeenCalledWith({
      where: { canalId_utilisateurId: { canalId: 'c1', utilisateurId: 't1' } },
      update: { role: 'moderateur', estArchive: false },
      create: { canalId: 'c1', utilisateurId: 't1', role: 'moderateur' },
    });
  });
});