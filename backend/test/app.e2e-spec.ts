import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app-setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { FirebaseService } from '../src/firebase/firebase.service';
import { RedisService } from '../src/redis/redis.service';

// Mock Prisma minimal couvrant les endpoints testes
function createPrismaMock() {
  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([{}]),
    $transaction: jest.fn((cb: any) => cb(prisma)),
    $connect: jest.fn(),
    $disconnect: jest.fn(),

    ipBloquee: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    tentativeConnexion: {
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
    tokenResetPassword: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    utilisateur: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    profil: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    universite: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() },
    filiere: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    opportunite: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    opportuniteTag: { create: jest.fn(), deleteMany: jest.fn() },
    entreprise: { findFirst: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    canal: { findUnique: jest.fn() },
    canalMembre: { findUnique: jest.fn() },
    message: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    voteMessage: { findUnique: jest.fn() },
    document: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    notification: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    signalement: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    espace: { findMany: jest.fn().mockResolvedValue([]) },
    espaceMembre: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    favori: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    candidature: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    entrepriseModel: {},
    reaction: { findMany: jest.fn().mockResolvedValue([]) },
    tokenAppareil: { findMany: jest.fn().mockResolvedValue([]) },
    articleMarche: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    verification: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() },
    documentDossier: { findMany: jest.fn().mockResolvedValue([]) },
    documentCategory: { findMany: jest.fn().mockResolvedValue([]) },
    listeEtudiant: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
  };
  return prisma;
}

const activeUser = {
  id: 'u1',
  firebaseUid: 'fb1',
  role: 'student',
  estBanni: false,
  estActif: true,
  deletedAt: null,
  telephone: '+221770000000',
  profil: { statutVerification: 'verified', prenom: 'Awa', nom: 'Diop' },
};

describe('CampusLink API (e2e, providers mockes)', () => {
  let app: INestApplication;
  let prisma: any;
  let firebase: { verifyToken: jest.Mock };
  let server: any;

  beforeAll(async () => {
    prisma = createPrismaMock();
    firebase = { verifyToken: jest.fn() };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(FirebaseService)
      .useValue(firebase)
      .overrideProvider(RedisService)
      .useValue({
        isConnected: jest.fn().mockReturnValue(false),
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn(),
        del: jest.fn(),
        incr: jest.fn().mockResolvedValue(0),
        decr: jest.fn().mockResolvedValue(0),
        ttl: jest.fn().mockResolvedValue(-1),
        exists: jest.fn().mockResolvedValue(false),
        expire: jest.fn(),
        keys: jest.fn().mockResolvedValue([]),
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    server = app.getHttpServer();
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset valeurs par defaut
    prisma.$queryRaw.mockResolvedValue([{}]);
    prisma.ipBloquee.findFirst.mockResolvedValue(null);
    prisma.ipBloquee.findMany.mockResolvedValue([]);
    prisma.ipBloquee.deleteMany.mockResolvedValue({ count: 1 });
    prisma.tentativeConnexion.findFirst.mockResolvedValue(null);
    prisma.tentativeConnexion.updateMany.mockResolvedValue({ count: 0 });
    prisma.utilisateur.findUnique.mockResolvedValue(activeUser);
    prisma.utilisateur.findMany.mockResolvedValue([]);
    prisma.profil.findUnique.mockResolvedValue({
      prenom: 'Awa',
      nom: 'Diop',
      statutVerification: 'verified',
      universiteId: null,
      filiereId: null,
    });
    prisma.profil.findMany.mockResolvedValue([]);
    prisma.universite.findMany.mockResolvedValue([]);
    prisma.filiere.findMany.mockResolvedValue([]);
    prisma.opportunite.findMany.mockResolvedValue([]);
    prisma.opportunite.count.mockResolvedValue(0);
    prisma.document.findMany.mockResolvedValue([]);
    prisma.document.count.mockResolvedValue(0);
    prisma.notification.findMany.mockResolvedValue([]);
    prisma.notification.count.mockResolvedValue(0);
    prisma.espace.findMany.mockResolvedValue([]);
    firebase.verifyToken.mockResolvedValue({ uid: 'fb1', phone_number: '+221770000000' });
  });

  const auth = { Authorization: 'Bearer fake-token' };

  // ─────────────────────────────────────────
  // ROUTAGE / VERSIONING
  // ─────────────────────────────────────────

  it('GET /api/v1/health repond 200 sans auth (@Public)', async () => {
    const res = await request(server).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.checks.database.status).toBe('up');
  });

  it('GET /api/v1/v1/health n existe plus (pas de double version)', async () => {
    const res = await request(server).get('/api/v1/v1/health');
    expect(res.status).toBe(404);
  });

  it('IP bloquee = 403 meme sur route publique', async () => {
    prisma.ipBloquee.findFirst.mockResolvedValue({ ip: '127.0.0.1', raison: 'test', expireLe: null });
    const res = await request(server).get('/api/v1/health');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Accès interdit');
  });

  it('route inconnue = 404', async () => {
    const res = await request(server).get('/api/v1/inexistant');
    expect(res.status).toBe(404);
  });

  // ─────────────────────────────────────────
  // ROUTES PUBLIQUES
  // ─────────────────────────────────────────

  it('GET /api/v1/users/universites est public', async () => {
    prisma.universite.findMany.mockResolvedValue([{ id: 'un1', nom: 'UCAD' }]);
    const res = await request(server).get('/api/v1/users/universites');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(firebase.verifyToken).not.toHaveBeenCalled();
  });

  it('POST /api/v1/auth/login est public et retourne l utilisateur', async () => {
    prisma.utilisateur.findUnique.mockResolvedValue(activeUser);
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ idToken: 'fake-token' });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBe('Connecté');
  });

  it('POST /api/v1/auth/login avec token invalide = 401', async () => {
    const { UnauthorizedException } = await import('@nestjs/common');
    firebase.verifyToken.mockRejectedValue(new UnauthorizedException('Token Firebase invalide ou expiré'));
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ idToken: 'bad' });
    expect(res.status).toBe(401);
  });

  // ─────────────────────────────────────────
  // AUTH GUARD GLOBAL
  // ─────────────────────────────────────────

  it('route protegee sans token = 401', async () => {
    const res = await request(server).get('/api/v1/users/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('route protegee avec token invalide = 401', async () => {
    firebase.verifyToken.mockRejectedValue(new Error('invalid'));
    const res = await request(server).get('/api/v1/users/me').set(auth);
    expect(res.status).toBe(401);
  });

  it('utilisateur inconnu en base = 401', async () => {
    prisma.utilisateur.findUnique.mockResolvedValue(null);
    const res = await request(server).get('/api/v1/users/me').set(auth);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Utilisateur introuvable');
  });

  it('compte banni = 401', async () => {
    prisma.utilisateur.findUnique.mockResolvedValue({ ...activeUser, estBanni: true });
    const res = await request(server).get('/api/v1/users/me').set(auth);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Compte suspendu');
  });

  it('GET /api/v1/users/me avec token valide = 200', async () => {
    const res = await request(server).get('/api/v1/users/me').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.prenom).toBe('Awa');
  });

  it('GET /api/v1/opportunites avec token = 200', async () => {
    const res = await request(server).get('/api/v1/opportunites').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
  });

  it('GET /api/v1/opportunites/search/global sans q = 400', async () => {
    const res = await request(server).get('/api/v1/opportunites/search/global').set(auth);
    expect(res.status).toBe(400);
  });

  // ─────────────────────────────────────────
  // ROLES GUARD (ordre : AuthGuard global -> RolesGuard)
  // ─────────────────────────────────────────

  it('route admin avec role student = 403', async () => {
    const res = await request(server)
      .patch('/api/v1/users/admin/u2/ban')
      .set(auth)
      .send({ raison: 'test' });
    expect(res.status).toBe(403);
  });

  it('route admin sans token = 401 (auth avant role)', async () => {
    const res = await request(server)
      .patch('/api/v1/users/admin/u2/ban')
      .send({ raison: 'test' });
    expect(res.status).toBe(401);
  });

  // ─────────────────────────────────────────
  // SECURITY : gestion des IPs bloquees (admin)
  // ─────────────────────────────────────────

  it('GET /api/v1/security/ips-bloquees sans token = 401', async () => {
    const res = await request(server).get('/api/v1/security/ips-bloquees');
    expect(res.status).toBe(401);
  });

  it('GET /api/v1/security/ips-bloquees role student = 403', async () => {
    const res = await request(server).get('/api/v1/security/ips-bloquees').set(auth);
    expect(res.status).toBe(403);
  });

  it('GET /api/v1/security/ips-bloquees admin = 200', async () => {
    prisma.utilisateur.findUnique.mockResolvedValue({ ...activeUser, role: 'admin' });
    prisma.ipBloquee.findMany.mockResolvedValue([{ ip: '1.2.3.4', raison: 'rate_limit' }]);
    const res = await request(server).get('/api/v1/security/ips-bloquees').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].ip).toBe('1.2.3.4');
  });

  it('DELETE /api/v1/security/ips-bloquees/:ip admin = 200', async () => {
    prisma.utilisateur.findUnique.mockResolvedValue({ ...activeUser, role: 'admin' });
    const res = await request(server)
      .delete('/api/v1/security/ips-bloquees/1.2.3.4')
      .set(auth);
    expect(res.status).toBe(200);
    expect(prisma.ipBloquee.deleteMany).toHaveBeenCalledWith({ where: { ip: '1.2.3.4' } });
  });

  // ─────────────────────────────────────────
  // ACCES CROISE ENTRE UTILISATEURS
  // ─────────────────────────────────────────

  it('modifier l opportunite d un autre utilisateur = 403', async () => {
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      auteurId: 'autre-user',
      deletedAt: null,
    });
    const res = await request(server)
      .patch('/api/v1/opportunites/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      .set(auth)
      .send({ titre: 'Detournement' });
    expect(res.status).toBe(403);
  });

  it('supprimer l opportunite d un autre utilisateur = 403', async () => {
    prisma.opportunite.findUnique.mockResolvedValue({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      auteurId: 'autre-user',
      deletedAt: null,
    });
    const res = await request(server)
      .delete('/api/v1/opportunites/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      .set(auth);
    expect(res.status).toBe(403);
  });
});
