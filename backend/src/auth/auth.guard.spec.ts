import { UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

function setup({
  verifyResult,
  verifyError,
  user,
  isPublic = false,
}: any = {}) {
  const firebase = {
    verifyToken: verifyError
      ? jest.fn().mockRejectedValue(verifyError)
      : jest.fn().mockResolvedValue(verifyResult ?? { uid: 'fb1' }),
  };
  const prisma = {
    utilisateur: { findUnique: jest.fn().mockResolvedValue(user ?? null) },
  };
  const reflector = {
    getAllAndOverride: jest
      .fn()
      .mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? isPublic : undefined,
      ),
  };
  const guard = new AuthGuard(firebase as any, prisma as any, reflector as any);

  const makeCtx = (headers: any = { authorization: 'Bearer tok' }) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as any;

  return { guard, firebase, prisma, reflector, makeCtx };
}

const activeUser = {
  id: 'u1',
  firebaseUid: 'fb1',
  estBanni: false,
  estActif: true,
  deletedAt: null,
  profil: null,
};

describe('AuthGuard', () => {
  it('route @Public : laisse passer sans token', async () => {
    const { guard, makeCtx, firebase } = setup({ isPublic: true });
    await expect(guard.canActivate(makeCtx({}))).resolves.toBe(true);
    expect(firebase.verifyToken).not.toHaveBeenCalled();
  });

  it('rejette sans header Authorization', async () => {
    const { guard, makeCtx } = setup({ user: activeUser });
    await expect(guard.canActivate(makeCtx({}))).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(makeCtx({ authorization: 'Basic x' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejette un token Firebase invalide', async () => {
    const { guard, makeCtx } = setup({
      verifyError: new Error('bad token'),
      user: activeUser,
    });
    await expect(guard.canActivate(makeCtx())).rejects.toThrow(
      'Token invalide ou expiré',
    );
  });

  it('utilisateur inconnu en base', async () => {
    const { guard, makeCtx } = setup({ user: null });
    await expect(guard.canActivate(makeCtx())).rejects.toThrow(
      'Utilisateur introuvable',
    );
  });

  it('compte banni', async () => {
    const { guard, makeCtx } = setup({
      user: { ...activeUser, estBanni: true },
    });
    await expect(guard.canActivate(makeCtx())).rejects.toThrow(
      'Compte suspendu',
    );
  });

  it('compte desactive', async () => {
    const { guard, makeCtx } = setup({
      user: { ...activeUser, estActif: false },
    });
    await expect(guard.canActivate(makeCtx())).rejects.toThrow(
      'Compte désactivé',
    );
  });

  it('compte soft-delete', async () => {
    const { guard, makeCtx } = setup({
      user: { ...activeUser, deletedAt: new Date() },
    });
    await expect(guard.canActivate(makeCtx())).rejects.toThrow(
      'Compte désactivé',
    );
  });

  it('attache request.user quand tout est valide', async () => {
    const { guard, makeCtx } = setup({ user: activeUser });
    const req: any = { headers: { authorization: 'Bearer tok' } };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual(activeUser);
  });

  it('une erreur Prisma n est PAS convertie en 401', async () => {
    const { guard, prisma, makeCtx } = setup({ user: activeUser });
    prisma.utilisateur.findUnique.mockRejectedValue(new Error('DB down'));

    await expect(guard.canActivate(makeCtx())).rejects.toThrow('DB down');
    await expect(guard.canActivate(makeCtx())).rejects.not.toThrow(
      UnauthorizedException,
    );
  });
});
