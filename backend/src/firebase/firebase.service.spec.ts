jest.mock('firebase-admin', () => ({
  apps: [] as any[],
  initializeApp: jest.fn(() => ({ name: 'app' })),
  credential: { cert: jest.fn((x: any) => x) },
  auth: jest.fn(),
  messaging: jest.fn(),
}));

import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import * as firebaseAdmin from 'firebase-admin';
import { FirebaseService } from './firebase.service';

const admin: any = firebaseAdmin;
const KEYS = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY', 'NODE_ENV'];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  KEYS.forEach((k) => {
    saved[k] = process.env[k];
    delete process.env[k];
  });
  admin.apps.length = 0;
  jest.clearAllMocks();
});
afterEach(() => {
  KEYS.forEach((k) => {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  });
});

const KEY = '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n';
function configure() {
  process.env.FIREBASE_PROJECT_ID = 'proj';
  process.env.FIREBASE_CLIENT_EMAIL = 'a@proj.iam.gserviceaccount.com';
  process.env.FIREBASE_PRIVATE_KEY = KEY;
}

describe('FirebaseService.onModuleInit', () => {
  it('non configure en developpement: pas d initialisation, pas d erreur', () => {
    new FirebaseService().onModuleInit();
    expect(admin.initializeApp).not.toHaveBeenCalled();
  });

  it('non configure en production: erreur fatale', () => {
    process.env.NODE_ENV = 'production';
    expect(() => new FirebaseService().onModuleInit()).toThrow(/Firebase/);
  });

  it('cle factice (avec ...): consideree comme non configuree', () => {
    process.env.FIREBASE_PROJECT_ID = 'proj';
    process.env.FIREBASE_CLIENT_EMAIL = 'a@b.c';
    process.env.FIREBASE_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----';
    new FirebaseService().onModuleInit();
    expect(admin.initializeApp).not.toHaveBeenCalled();
  });

  it('configure: initialise avec la cle dont les \\n sont convertis en vrais retours a la ligne', () => {
    configure();
    new FirebaseService().onModuleInit();
    expect(admin.initializeApp).toHaveBeenCalledTimes(1);
    const cert = admin.credential.cert.mock.calls[0][0];
    expect(cert.projectId).toBe('proj');
    expect(cert.privateKey).toContain('\n');
    expect(cert.privateKey).not.toContain('\\n');
  });

  it('application deja initialisee: reutilisee', () => {
    configure();
    admin.apps.push({ name: 'existante' });
    new FirebaseService().onModuleInit();
    expect(admin.initializeApp).not.toHaveBeenCalled();
  });
});

describe('FirebaseService - appels', () => {
  it('verifyToken: succes', async () => {
    admin.auth.mockReturnValue({ verifyIdToken: jest.fn().mockResolvedValue({ uid: 'f1' }) });
    expect(await new FirebaseService().verifyToken('tok')).toEqual({ uid: 'f1' });
  });

  it('verifyToken: token invalide ou service non configure: 401', async () => {
    admin.auth.mockReturnValue({ verifyIdToken: jest.fn().mockRejectedValue(new Error('expired')) });
    await expect(new FirebaseService().verifyToken('tok')).rejects.toThrow(UnauthorizedException);
    admin.auth.mockImplementation(() => {
      throw new Error('no app');
    });
    await expect(new FirebaseService().verifyToken('tok')).rejects.toThrow(UnauthorizedException);
  });

  it('getUserByPhone: succes et echec (400)', async () => {
    const getUserByPhoneNumber = jest.fn().mockResolvedValue({ uid: 'f1' });
    admin.auth.mockReturnValue({ getUserByPhoneNumber });
    expect(await new FirebaseService().getUserByPhone('+221')).toEqual({ uid: 'f1' });
    getUserByPhoneNumber.mockRejectedValue(new Error('x'));
    await expect(new FirebaseService().getUserByPhone('+221')).rejects.toThrow(BadRequestException);
  });

  it('sendPushNotification: succes puis echec (400)', async () => {
    const send = jest.fn().mockResolvedValue('id1');
    admin.messaging.mockReturnValue({ send });
    const p = { token: 't', title: 'T', body: 'B', data: { a: '1' } };
    expect(await new FirebaseService().sendPushNotification(p)).toBe('id1');
    expect(send.mock.calls[0][0].notification).toEqual({ title: 'T', body: 'B' });
    send.mockRejectedValue(new Error('x'));
    await expect(new FirebaseService().sendPushNotification(p)).rejects.toThrow(BadRequestException);
  });

  it('sendMulticast: succes puis echec (400)', async () => {
    const sendEachForMulticast = jest.fn().mockResolvedValue({ responses: [] });
    admin.messaging.mockReturnValue({ sendEachForMulticast });
    const p = { tokens: ['a', 'b'], title: 'T', body: 'B' };
    expect(await new FirebaseService().sendMulticast(p)).toEqual({ responses: [] });
    expect(sendEachForMulticast.mock.calls[0][0].tokens).toEqual(['a', 'b']);
    sendEachForMulticast.mockRejectedValue(new Error('x'));
    await expect(new FirebaseService().sendMulticast(p)).rejects.toThrow(BadRequestException);
  });
});