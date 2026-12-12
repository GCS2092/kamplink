import { NotFoundException } from '@nestjs/common';
import { EspacesService } from './espaces.service';

function setup(espace: any, membre: any = null) {
  const prisma: any = {
    espace: {
      findUnique: jest.fn().mockResolvedValue(espace),
      findMany: jest.fn().mockResolvedValue([espace]),
      count: jest.fn().mockResolvedValue(1),
    },
    espaceMembre: { findFirst: jest.fn().mockResolvedValue(membre) },
  };
  const svc = new (EspacesService as any)(prisma) as EspacesService;
  return { svc, prisma };
}

const prive = { id: 'e1', estActif: true, estPublic: false };
const publicE = { id: 'e2', estActif: true, estPublic: true };
const inactif = { id: 'e3', estActif: false, estPublic: true };

describe('EspacesService.getEspaceById (acces)', () => {
  it('espace public: visible', async () => {
    const { svc } = setup(publicE);
    const r = await svc.getEspaceById('e2', { id: 'u1', role: 'student' });
    expect(r.id).toBe('e2');
  });

  it('espace prive: introuvable pour un non-membre', async () => {
    const { svc } = setup(prive, null);
    await expect(
      svc.getEspaceById('e1', { id: 'u1', role: 'student' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('espace prive: introuvable sans lecteur', async () => {
    const { svc } = setup(prive, null);
    await expect(svc.getEspaceById('e1')).rejects.toThrow(NotFoundException);
  });

  it('espace prive: visible pour un membre', async () => {
    const { svc } = setup(prive, { espaceId: 'e1', utilisateurId: 'u1' });
    const r = await svc.getEspaceById('e1', { id: 'u1', role: 'student' });
    expect(r.id).toBe('e1');
  });

  it('espace prive: visible pour un admin', async () => {
    const { svc, prisma } = setup(prive, null);
    const r = await svc.getEspaceById('e1', { id: 'a1', role: 'admin' });
    expect(r.id).toBe('e1');
    expect(prisma.espaceMembre.findFirst).not.toHaveBeenCalled();
  });

  it('espace desactive: introuvable pour un etudiant, visible pour un admin', async () => {
    const a = setup(inactif);
    await expect(
      a.svc.getEspaceById('e3', { id: 'u1', role: 'student' }),
    ).rejects.toThrow(NotFoundException);
    const b = setup(inactif);
    const r = await b.svc.getEspaceById('e3', { id: 'a1', role: 'admin' });
    expect(r.id).toBe('e3');
  });
});

describe('EspacesService.getAllEspaces (pagination)', () => {
  it('applique skip/take et renvoie meta', async () => {
    const { svc, prisma } = setup(publicE);
    const r = await svc.getAllEspaces(2, 10);
    const args = prisma.espace.findMany.mock.calls[0][0];
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    expect(r.meta).toEqual({ total: 1, page: 2, limit: 10, totalPages: 1 });
  });

  it('plafonne limit a 100', async () => {
    const { svc, prisma } = setup(publicE);
    await svc.getAllEspaces(1, 5000);
    expect(prisma.espace.findMany.mock.calls[0][0].take).toBe(100);
  });
});