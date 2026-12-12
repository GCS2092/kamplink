import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CanalAccessService, GLOBAL_ADMIN_ROLES } from './canal-access.service';

function setup(canal: any, membre: any = null) {
  const prisma: any = {
    canal: { findUnique: jest.fn().mockResolvedValue(canal) },
    canalMembre: { findUnique: jest.fn().mockResolvedValue(membre) },
  };
  return { svc: new CanalAccessService(prisma), prisma };
}

const student = { id: 'u1', role: 'student' };
const admin = { id: 'a1', role: GLOBAL_ADMIN_ROLES[0] };
const pub = { id: 'c1', estActif: true, estPublic: true };
const priv = { id: 'c1', estActif: true, estPublic: false };

describe('CanalAccessService.assertCanAccess', () => {
  it('canal inconnu ou desactive: 404, meme pour un admin', async () => {
    await expect(setup(null).svc.assertCanAccess(admin, 'c1')).rejects.toThrow(NotFoundException);
    await expect(
      setup({ ...pub, estActif: false }).svc.assertCanAccess(admin, 'c1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('canal public: tout utilisateur connecte', async () => {
    const { svc, prisma } = setup(pub);
    expect((await svc.assertCanAccess(student, 'c1')).id).toBe('c1');
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });

  it('canal prive: admin global passe sans etre membre', async () => {
    const { svc, prisma } = setup(priv);
    await svc.assertCanAccess(admin, 'c1');
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });

  it('canal prive: un non-membre est refuse (403)', async () => {
    await expect(setup(priv, null).svc.assertCanAccess(student, 'c1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('canal prive: un membre passe', async () => {
    const { svc } = setup(priv, { role: 'membre', estArchive: false });
    await svc.assertCanAccess(student, 'c1');
  });

  it('canal prive: un membre ARCHIVE passe aussi cote HTTP (le chat le refuse: a harmoniser)', async () => {
    const { svc } = setup(priv, { role: 'membre', estArchive: true });
    await expect(svc.assertCanAccess(student, 'c1')).resolves.toBeDefined();
  });
});

describe('CanalAccessService.canModerate / assertCanModerate', () => {
  it('admin global: toujours, meme sans canal', async () => {
    const { svc } = setup(pub);
    expect(await svc.canModerate(admin, null)).toBe(true);
    expect(await svc.canModerate(admin, 'c1')).toBe(true);
  });

  it('sans canal, un non-admin ne modere pas', async () => {
    const { svc, prisma } = setup(pub);
    expect(await svc.canModerate(student, null)).toBe(false);
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['admin', true],
    ['moderateur', true],
    ['membre', false],
    ['invite', false],
  ])('role de canal %s: %s', async (role, attendu) => {
    const { svc } = setup(pub, { role, estArchive: false });
    expect(await svc.canModerate(student, 'c1')).toBe(attendu);
  });

  it('un moderateur archive ne modere plus', async () => {
    const { svc } = setup(pub, { role: 'moderateur', estArchive: true });
    expect(await svc.canModerate(student, 'c1')).toBe(false);
  });

  it('non-membre: ne modere pas; assertCanModerate leve 403', async () => {
    const { svc } = setup(pub, null);
    expect(await svc.canModerate(student, 'c1')).toBe(false);
    await expect(svc.assertCanModerate(student, 'c1')).rejects.toThrow(ForbiddenException);
  });
});

describe('CanalAccessService.assertCanAdminCanal', () => {
  it('admin global: passe sans requete', async () => {
    const { svc, prisma } = setup(pub);
    await svc.assertCanAdminCanal(admin, 'c1');
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });

  it('admin du canal: passe', async () => {
    const { svc } = setup(pub, { role: 'admin', estArchive: false });
    await svc.assertCanAdminCanal(student, 'c1');
  });

  it.each([
    ['moderateur non archive', { role: 'moderateur', estArchive: false }],
    ['admin archive', { role: 'admin', estArchive: true }],
    ['non-membre', null],
  ])('%s: 403', async (_n, membre) => {
    const { svc } = setup(pub, membre);
    await expect(svc.assertCanAdminCanal(student, 'c1')).rejects.toThrow(ForbiddenException);
  });
});