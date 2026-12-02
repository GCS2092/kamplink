import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CanalAccessService } from './canal-access.service';

function setup(canal: any, membre: any = null) {
  const prisma: any = {
    canal: { findUnique: jest.fn().mockResolvedValue(canal) },
    canalMembre: { findUnique: jest.fn().mockResolvedValue(membre) },
  };
  return { svc: new CanalAccessService(prisma), prisma };
}

const etudiant = { id: 'u1', role: 'student' };
const admin = { id: 'a1', role: 'admin' };
const publicCanal = { id: 'c1', estActif: true, estPublic: true };
const privateCanal = { id: 'c1', estActif: true, estPublic: false };

describe('CanalAccessService.assertCanAccess', () => {
  it('refuse un canal introuvable', async () => {
    const { svc } = setup(null);
    await expect(svc.assertCanAccess(etudiant, 'c1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuse un canal desactive', async () => {
    const { svc } = setup({ ...publicCanal, estActif: false });
    await expect(svc.assertCanAccess(etudiant, 'c1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('autorise tout utilisateur sur un canal public', async () => {
    const { svc } = setup(publicCanal);
    await expect(svc.assertCanAccess(etudiant, 'c1')).resolves.toEqual(
      publicCanal,
    );
  });

  it('refuse un non-membre sur un canal prive', async () => {
    const { svc } = setup(privateCanal, null);
    await expect(svc.assertCanAccess(etudiant, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('autorise un membre sur un canal prive', async () => {
    const { svc } = setup(privateCanal, { role: 'membre' });
    await expect(svc.assertCanAccess(etudiant, 'c1')).resolves.toEqual(
      privateCanal,
    );
  });

  it('autorise un admin sans verifier l appartenance', async () => {
    const { svc, prisma } = setup(privateCanal, null);
    await expect(svc.assertCanAccess(admin, 'c1')).resolves.toEqual(
      privateCanal,
    );
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });

  it('un delegue n a pas d acces special a un canal prive', async () => {
    const { svc } = setup(privateCanal, null);
    await expect(
      svc.assertCanAccess({ id: 'd1', role: 'delegate' }, 'c1'),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('CanalAccessService.canModerate', () => {
  it('un admin global modere partout', async () => {
    const { svc } = setup(null);
    expect(await svc.canModerate(admin, 'c1')).toBe(true);
  });

  it('refuse sans canal pour un non-admin', async () => {
    const { svc } = setup(null);
    expect(await svc.canModerate(etudiant, null)).toBe(false);
  });

  it('autorise un moderateur du canal', async () => {
    const { svc } = setup(null, { role: 'moderateur', estArchive: false });
    expect(await svc.canModerate(etudiant, 'c1')).toBe(true);
  });

  it('autorise un admin du canal', async () => {
    const { svc } = setup(null, { role: 'admin', estArchive: false });
    expect(await svc.canModerate(etudiant, 'c1')).toBe(true);
  });

  it('refuse un simple membre', async () => {
    const { svc } = setup(null, { role: 'membre', estArchive: false });
    expect(await svc.canModerate(etudiant, 'c1')).toBe(false);
  });

  it('refuse un moderateur archive', async () => {
    const { svc } = setup(null, { role: 'moderateur', estArchive: true });
    expect(await svc.canModerate(etudiant, 'c1')).toBe(false);
  });

  it('refuse un non-membre', async () => {
    const { svc } = setup(null, null);
    expect(await svc.canModerate(etudiant, 'c1')).toBe(false);
  });

  it('assertCanModerate leve Forbidden quand il n y a pas le droit', async () => {
    const { svc } = setup(null, { role: 'membre', estArchive: false });
    await expect(svc.assertCanModerate(etudiant, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
  });
});

describe('CanalAccessService.assertCanAdminCanal', () => {
  it('un moderateur n administre pas le canal', async () => {
    const { svc } = setup(null, { role: 'moderateur', estArchive: false });
    await expect(svc.assertCanAdminCanal(etudiant, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un admin du canal l administre', async () => {
    const { svc } = setup(null, { role: 'admin', estArchive: false });
    await expect(
      svc.assertCanAdminCanal(etudiant, 'c1'),
    ).resolves.toBeUndefined();
  });

  it('un admin archive ne l administre plus', async () => {
    const { svc } = setup(null, { role: 'admin', estArchive: true });
    await expect(svc.assertCanAdminCanal(etudiant, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un admin global administre tout canal', async () => {
    const { svc } = setup(null, null);
    await expect(svc.assertCanAdminCanal(admin, 'c1')).resolves.toBeUndefined();
  });
});
