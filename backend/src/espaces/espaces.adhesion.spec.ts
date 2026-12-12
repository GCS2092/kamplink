import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GLOBAL_ADMIN_ROLES } from '../common/services/canal-access.service';
import { EspacesService } from './espaces.service';

function setup() {
  const prisma: any = {
    espace: {
      findUnique: jest.fn(),
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'e1', ...data })),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'e1', ...data })),
    },
    espaceMembre: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'm1' }),
      delete: jest.fn().mockResolvedValue({}),
    },
  };
  const svc = new (EspacesService as any)(prisma) as EspacesService;
  return { svc, prisma };
}

const student = { id: 'u1', role: 'student' };
const admin = { id: 'a1', role: GLOBAL_ADMIN_ROLES[0] };
const espace = (extra: any = {}) => ({ id: 'e1', estActif: true, estPublic: true, ...extra });

describe('EspacesService.joinEspace', () => {
  it('espace inconnu ou desactive: 404', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(null);
    await expect(svc.joinEspace(student, 'e1')).rejects.toThrow(NotFoundException);
    prisma.espace.findUnique.mockResolvedValue(espace({ estActif: false }));
    await expect(svc.joinEspace(student, 'e1')).rejects.toThrow(NotFoundException);
  });

  it('espace prive: refuse a un etudiant, accepte pour un admin', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(espace({ estPublic: false }));
    await expect(svc.joinEspace(student, 'e1')).rejects.toThrow(ForbiddenException);
    expect(prisma.espaceMembre.create).not.toHaveBeenCalled();
    await svc.joinEspace(admin, 'e1');
    expect(prisma.espaceMembre.create).toHaveBeenCalledWith({
      data: { espaceId: 'e1', utilisateurId: 'a1' },
    });
  });

  it('deja membre: refuse (403 actuellement, un 409 serait plus coherent)', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(espace());
    prisma.espaceMembre.findUnique.mockResolvedValue({ id: 'm1' });
    await expect(svc.joinEspace(student, 'e1')).rejects.toThrow(ForbiddenException);
    expect(prisma.espaceMembre.create).not.toHaveBeenCalled();
  });

  it('espace public: adhesion creee', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(espace());
    await svc.joinEspace(student, 'e1');
    expect(prisma.espaceMembre.create).toHaveBeenCalledWith({
      data: { espaceId: 'e1', utilisateurId: 'u1' },
    });
  });
});

describe('EspacesService - depart, liste, gestion', () => {
  it('quitter: pas membre: 404; membre: supprime', async () => {
    const { svc, prisma } = setup();
    await expect(svc.leaveEspace('u1', 'e1')).rejects.toThrow(NotFoundException);
    prisma.espaceMembre.findUnique.mockResolvedValue({ id: 'm1' });
    await svc.leaveEspace('u1', 'e1');
    expect(prisma.espaceMembre.delete).toHaveBeenCalledWith({ where: { id: 'm1' } });
  });

  it('mes espaces: renvoie les espaces des adhesions de l utilisateur', async () => {
    const { svc, prisma } = setup();
    prisma.espaceMembre.findMany.mockResolvedValue([{ espace: { id: 'e1' } }, { espace: { id: 'e2' } }]);
    expect(await svc.getMyEspaces('u1')).toEqual([{ id: 'e1' }, { id: 'e2' }]);
    expect(prisma.espaceMembre.findMany.mock.calls[0][0].where).toEqual({ utilisateurId: 'u1' });
  });

  it('creer: public par defaut', async () => {
    const { svc, prisma } = setup();
    await svc.createEspace('a1', { nom: 'L2 Info' } as any);
    expect(prisma.espace.create.mock.calls[0][0].data.estPublic).toBe(true);
  });

  it('modifier: espace inconnu 404; seuls les champs fournis changent', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(null);
    await expect(svc.updateEspace('e1', { nom: 'X' } as any)).rejects.toThrow(NotFoundException);
    prisma.espace.findUnique.mockResolvedValue(espace());
    await svc.updateEspace('e1', { estActif: false } as any);
    expect(prisma.espace.update.mock.calls[0][0].data).toEqual({ estActif: false });
  });

  it('supprimer = desactiver (les membres et canaux ne sont pas retires)', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(espace());
    await svc.deleteEspace('e1');
    expect(prisma.espace.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { estActif: false } });
    expect(prisma.espaceMembre.delete).not.toHaveBeenCalled();
  });

  it('membres: ni telephone ni email dans la selection; espace inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.espace.findUnique.mockResolvedValue(null);
    await expect(svc.getEspaceMembers('e1')).rejects.toThrow(NotFoundException);
    prisma.espace.findUnique.mockResolvedValue(espace());
    await svc.getEspaceMembers('e1');
    const sel = prisma.espaceMembre.findMany.mock.calls[0][0].include.utilisateur.select;
    expect(sel.telephone).toBeUndefined();
    expect(sel.email).toBeUndefined();
    expect(sel.firebaseUid).toBeUndefined();
  });
});