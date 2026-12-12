import { AuthService } from './auth.service';

function setup(existing: any, token: any = { uid: 'f1', phone_number: '+221770000001' }, updateFails = false) {
  const prisma: any = {
    utilisateur: {
      findUnique: jest.fn().mockResolvedValue(existing),
      create: jest.fn(),
      update: updateFails
        ? jest.fn().mockRejectedValue(new Error('Unique constraint failed'))
        : jest.fn().mockImplementation(({ data }: any) =>
            Promise.resolve({ ...existing, ...data }),
          ),
    },
  };
  const firebase: any = { verifyToken: jest.fn().mockResolvedValue(token) };
  const svc = new AuthService(firebase, prisma);
  return { svc, prisma };
}

const user = { id: 'u1', firebaseUid: 'f1', telephone: '+221770000000', profil: null };

describe('AuthService.loginWithFirebaseToken (telephone)', () => {
  it('resynchronise le telephone quand Firebase en renvoie un autre', async () => {
    const { svc, prisma } = setup(user);
    const r = await svc.loginWithFirebaseToken('tok');
    expect(prisma.utilisateur.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { telephone: '+221770000001' } }),
    );
    expect(r.user.telephone).toBe('+221770000001');
  });

  it('ne touche pas a la base si le numero est identique', async () => {
    const { svc, prisma } = setup(user, { uid: 'f1', phone_number: '+221770000000' });
    await svc.loginWithFirebaseToken('tok');
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('sans numero dans le token: aucune mise a jour', async () => {
    const { svc, prisma } = setup(user, { uid: 'f1' });
    await svc.loginWithFirebaseToken('tok');
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('numero deja pris par un autre compte: connexion OK, ancien numero conserve', async () => {
    const { svc } = setup(user, undefined, true);
    const r = await svc.loginWithFirebaseToken('tok');
    expect(r.user.telephone).toBe('+221770000000');
  });
});