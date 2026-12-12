import { ForbiddenException } from '@nestjs/common';
import { SecurityService } from './security.service';

function setup() {
  const prisma: any = {
    tentativeConnexion: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    ipBloquee: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    tokenResetPassword: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  return { svc: new SecurityService(prisma), prisma };
}

describe('SecurityService - connexion', () => {
  it('connexion reussie: les echecs du compte et du telephone sont remis a zero', async () => {
    const { svc, prisma } = setup();
    await svc.recordLoginAttempt('+221770000001', '1.1.1.1', 'ua', true, 'u1');
    expect(prisma.tentativeConnexion.updateMany).toHaveBeenCalledWith({
      where: {
        OR: [{ utilisateurId: 'u1' }, { telephone: '+221770000001' }],
        statut: { in: ['echoue', 'bloque'] },
      },
      data: { nbEchecs: 0, bloqueJusqua: null, statut: 'reussi' },
    });
    expect(prisma.tentativeConnexion.create).not.toHaveBeenCalled();
  });

  it('premier echec: enregistre avec nbEchecs 1', async () => {
    const { svc, prisma } = setup();
    await svc.recordLoginAttempt('ip:1.1.1.1', '1.1.1.1', 'ua', false);
    expect(prisma.tentativeConnexion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ statut: 'echoue', nbEchecs: 1 }),
    });
  });

  it('isAccountBlocked: pas de blocage actif: false', async () => {
    const { svc } = setup();
    expect(await svc.isAccountBlocked('t', '1.1.1.1')).toBe(false);
  });

  it('isAccountBlocked: blocage actif: 403 avec le temps restant', async () => {
    const { svc, prisma } = setup();
    prisma.tentativeConnexion.findFirst.mockResolvedValue({
      bloqueJusqua: new Date(Date.now() + 5 * 60000),
    });
    await expect(svc.isAccountBlocked('t', '1.1.1.1')).rejects.toThrow(ForbiddenException);
    await expect(svc.isAccountBlocked('t', '1.1.1.1')).rejects.toThrow(/minutes/);
  });

  it('isAccountBlocked: ne regarde que les blocages non expires', async () => {
    const { svc, prisma } = setup();
    await svc.isAccountBlocked('t', '1.1.1.1');
    const where = prisma.tentativeConnexion.findFirst.mock.calls[0][0].where;
    expect(where.statut).toBe('bloque');
    expect(where.bloqueJusqua.gt).toBeInstanceOf(Date);
  });
});

describe('SecurityService - IP', () => {
  it('isIpBlocked: vrai si une ligne active existe, faux sinon', async () => {
    const { svc, prisma } = setup();
    expect(await svc.isIpBlocked('9.9.9.9')).toBe(false);
    prisma.ipBloquee.findFirst.mockResolvedValue({ ip: '9.9.9.9' });
    expect(await svc.isIpBlocked('9.9.9.9')).toBe(true);
    const where = prisma.ipBloquee.findFirst.mock.calls[0][0].where;
    expect(where.ip).toBe('9.9.9.9');
    expect(where.OR).toHaveLength(2);
  });

  it('recordSuspiciousIp: premiere fois, enregistre sans bloquer', async () => {
    const { svc, prisma } = setup();
    await svc.recordSuspiciousIp('9.9.9.9', 'rate_limit');
    expect(prisma.ipBloquee.create).toHaveBeenCalledWith({
      data: { ip: '9.9.9.9', raison: 'rate_limit' },
    });
  });

  it('recordSuspiciousIp: sous le seuil de 10, pas de blocage', async () => {
    const { svc, prisma } = setup();
    prisma.ipBloquee.findUnique.mockResolvedValue({ nbRequetes: 3 });
    await svc.recordSuspiciousIp('9.9.9.9', 'rate_limit');
    const data = prisma.ipBloquee.update.mock.calls[0][0].data;
    expect(data.expireLe).toBeUndefined();
    expect(data.nbRequetes).toEqual({ increment: 1 });
  });

  it('recordSuspiciousIp: au 10e signalement, blocage d environ 1 heure', async () => {
    const { svc, prisma } = setup();
    prisma.ipBloquee.findUnique.mockResolvedValue({ nbRequetes: 9 });
    await svc.recordSuspiciousIp('9.9.9.9', 'rate_limit');
    const exp: Date = prisma.ipBloquee.update.mock.calls[0][0].data.expireLe;
    expect(exp).toBeInstanceOf(Date);
    const delta = exp.getTime() - Date.now();
    expect(delta).toBeGreaterThan(59 * 60000);
    expect(delta).toBeLessThanOrEqual(60 * 60000);
  });

  it('listBlockedIps et unblockIp', async () => {
    const { svc, prisma } = setup();
    await svc.listBlockedIps();
    expect(prisma.ipBloquee.findMany.mock.calls[0][0].orderBy).toEqual({ derniereRequete: 'desc' });
    await svc.unblockIp('9.9.9.9');
    expect(prisma.ipBloquee.deleteMany).toHaveBeenCalledWith({ where: { ip: '9.9.9.9' } });
  });
});

describe('SecurityService - tokens de reinitialisation (code actuellement inutilise)', () => {
  it('createPasswordResetToken: invalide les anciens et cree un nouveau', async () => {
    const { svc, prisma } = setup();
    const token = await svc.createPasswordResetToken('u1');
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(prisma.tokenResetPassword.updateMany.mock.calls[0][0].where).toEqual({
      utilisateurId: 'u1',
      utiliseLe: null,
    });
    expect(prisma.tokenResetPassword.create.mock.calls[0][0].data.token).toBe(token);
  });

  it.each([
    ['inconnu', null],
    ['deja utilise', { utiliseLe: new Date(), expireLe: new Date(Date.now() + 60000), utilisateurId: 'u1' }],
    ['expire', { utiliseLe: null, expireLe: new Date(Date.now() - 1000), utilisateurId: 'u1' }],
  ])('validatePasswordResetToken: token %s: null', async (_n, rec) => {
    const { svc, prisma } = setup();
    prisma.tokenResetPassword.findUnique.mockResolvedValue(rec);
    expect(await svc.validatePasswordResetToken('t')).toBeNull();
  });

  it('validatePasswordResetToken: token valide: id utilisateur', async () => {
    const { svc, prisma } = setup();
    prisma.tokenResetPassword.findUnique.mockResolvedValue({
      utiliseLe: null,
      expireLe: new Date(Date.now() + 60000),
      utilisateurId: 'u1',
    });
    expect(await svc.validatePasswordResetToken('t')).toBe('u1');
    await svc.invalidatePasswordResetToken('t');
    expect(prisma.tokenResetPassword.update.mock.calls[0][0].where).toEqual({ token: 't' });
  });
});