// isomorphic-dompurify (via SanitizationService) est ESM et casse jest : mock
jest.mock('../common/services/sanitization.service', () => ({
  SanitizationService: jest.fn(),
}));

import { ChatGateway } from './chat.gateway';

// Teste le middleware d'authentification WebSocket (afterInit -> authenticate)
// Un socket sans token ou avec un token invalide doit etre refuse.

function setup({ verifyResult, user }: any = {}) {
  const chatService = {
    canAccessCanal: jest.fn().mockResolvedValue(true),
    createMessage: jest.fn(),
    markMessagesAsRead: jest.fn(),
    addUserToRoom: jest.fn(),
    removeUserFromRoom: jest.fn(),
    removeUserFromAllRooms: jest.fn(),
  };
  const firebase = { verifyToken: jest.fn() };
  const prisma = { utilisateur: { findUnique: jest.fn() } };
  const securityService = { isIpBlocked: jest.fn().mockResolvedValue(false) };

  if (verifyResult instanceof Error) {
    firebase.verifyToken.mockRejectedValue(verifyResult);
  } else {
    firebase.verifyToken.mockResolvedValue(verifyResult ?? { uid: 'fb1' });
  }
  prisma.utilisateur.findUnique.mockResolvedValue(user ?? null);

  const gateway = new ChatGateway(
    chatService as any,
    firebase as any,
    prisma as any,
    securityService as any,
  );

  let middleware: any;
  const server = { use: jest.fn((mw: any) => (middleware = mw)) };
  gateway.afterInit(server as any);

  const makeSocket = (auth: any, query: any = {}) =>
    ({
      id: 'sock1',
      handshake: { auth, query, address: '9.9.9.9', headers: {} },
    }) as any;

  const run = (socket: any) =>
    new Promise<{ err?: Error }>((resolve) => {
      middleware(socket, (err?: Error) => resolve({ err }));
    });

  return { gateway, firebase, prisma, securityService, chatService, makeSocket, run };
}

const validUser = {
  id: 'u1',
  firebaseUid: 'fb1',
  role: 'student',
  estActif: true,
  estBanni: false,
  deletedAt: null,
  profil: { prenom: 'Awa', statutVerification: 'verified' },
};

describe('ChatGateway - authentification WebSocket', () => {
  it('refuse un socket sans token', async () => {
    const { makeSocket, run } = setup({ user: validUser });
    const socket = makeSocket({}, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Token manquant');
    expect(socket.user).toBeUndefined();
  });

  it('refuse un token Firebase invalide', async () => {
    const { makeSocket, run } = setup({ verifyResult: new Error('bad token'), user: validUser });
    const socket = makeSocket({ token: 'bad' }, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Authentification échouée');
  });

  it('refuse un utilisateur inconnu en base', async () => {
    const { makeSocket, run } = setup({ user: null });
    const socket = makeSocket({ token: 'tok' }, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Authentification échouée');
  });

  it('refuse un utilisateur banni', async () => {
    const { makeSocket, run } = setup({ user: { ...validUser, estBanni: true } });
    const socket = makeSocket({ token: 'tok' }, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Authentification échouée');
  });

  it('refuse un compte desactive (estActif=false)', async () => {
    const { makeSocket, run } = setup({ user: { ...validUser, estActif: false } });
    const socket = makeSocket({ token: 'tok' }, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Authentification échouée');
  });

  it('refuse une IP bloquee', async () => {
    const { makeSocket, run, securityService } = setup({ user: validUser });
    securityService.isIpBlocked.mockResolvedValue(true);
    const socket = makeSocket({ token: 'tok' }, {});
    const { err } = await run(socket);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe('Accès interdit');
    expect(securityService.isIpBlocked).toHaveBeenCalledWith('9.9.9.9');
  });

  it('accepte un token valide et attache user au socket', async () => {
    const { makeSocket, run, firebase } = setup({ user: validUser });
    const socket = makeSocket({ token: 'Bearer good-token' }, {});
    const { err } = await run(socket);
    expect(err).toBeUndefined();
    expect(firebase.verifyToken).toHaveBeenCalledWith('good-token');
    expect(socket.user.id).toBe('u1');
    expect(socket.user.profil.prenom).toBe('Awa');
  });

  it('accepte le token via query string', async () => {
    const { makeSocket, run } = setup({ user: validUser });
    const socket = makeSocket({}, { token: 'tok123' });
    const { err } = await run(socket);
    expect(err).toBeUndefined();
    expect(socket.user.id).toBe('u1');
  });
});
