import { BadRequestException } from '@nestjs/common';
import { AdminUsersService, masquerTelephone } from './admin-users.service';

function setup(rows: any[] = []) {
  const prisma: any = {
    utilisateur: {
      findMany: jest.fn().mockResolvedValue(rows),
      count: jest.fn().mockResolvedValue(rows.length),
    },
  };
  return { svc: new AdminUsersService(prisma), prisma };
}

describe('AdminUsersService.list', () => {
  it('masque le telephone et ne renvoie ni email ni firebaseUid', async () => {
    const { svc } = setup([{ id: 'u1', role: 'student', telephone: '+221770000001', profil: null }]);
    const r = await svc.list({});
    expect(r.data[0]).not.toHaveProperty('telephone');
    expect(r.data[0].telephoneMasque).toBe('**********001');
  });

  it('la selection Prisma ne demande ni email ni firebaseUid', async () => {
    const { svc, prisma } = setup();
    await svc.list({});
    const sel = prisma.utilisateur.findMany.mock.calls[0][0].select;
    expect(sel.email).toBeUndefined();
    expect(sel.firebaseUid).toBeUndefined();
  });

  it('pagine et plafonne limit a 100', async () => {
    const { svc, prisma } = setup();
    const r = await svc.list({ page: 3, limit: 5000 });
    const args = prisma.utilisateur.findMany.mock.calls[0][0];
    expect(args.take).toBe(100);
    expect(args.skip).toBe(200);
    expect(r.meta.page).toBe(3);
  });

  it('exclut les comptes supprimes', async () => {
    const { svc, prisma } = setup();
    await svc.list({});
    expect(prisma.utilisateur.findMany.mock.calls[0][0].where.deletedAt).toBeNull();
  });

  it('role inconnu: 400', async () => {
    const { svc } = setup();
    await expect(svc.list({ role: 'root' })).rejects.toThrow(BadRequestException);
  });

  it('un numero cherche dans le telephone', async () => {
    const { svc, prisma } = setup();
    await svc.list({ q: '+22177' });
    expect(prisma.utilisateur.findMany.mock.calls[0][0].where.telephone).toEqual({ contains: '+22177' });
  });

  it('un nom compose: un critere par mot (prenom ou nom)', async () => {
    const { svc, prisma } = setup();
    await svc.list({ q: 'Awa Diop' });
    expect(prisma.utilisateur.findMany.mock.calls[0][0].where.AND).toHaveLength(2);
  });

  it('filtre banni', async () => {
    const { svc, prisma } = setup();
    await svc.list({ banni: 'true' });
    expect(prisma.utilisateur.findMany.mock.calls[0][0].where.estBanni).toBe(true);
  });
});

describe('masquerTelephone', () => {
  it('cas limites', () => {
    expect(masquerTelephone(null)).toBeNull();
    expect(masquerTelephone('12')).toBe('***');
  });
});