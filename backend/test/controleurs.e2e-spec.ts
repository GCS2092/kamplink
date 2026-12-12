import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app-setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { FirebaseService } from '../src/firebase/firebase.service';
import { RedisService } from '../src/redis/redis.service';

const UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

// Mock generique: chaque modele a des methodes par defaut, surchargeables dans les tests
function createPrisma() {
  const models: Record<string, any> = {};
  const model = () => ({
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    delete: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    upsert: jest.fn().mockResolvedValue({}),
    groupBy: jest.fn().mockResolvedValue([]),
  });
  const base: any = {
    $queryRaw: jest.fn().mockResolvedValue([{}]),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn((arg: any) =>
      typeof arg === 'function' ? arg(proxy) : Promise.all(arg),
    ),
  };
  const proxy: any = new Proxy(base, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol' || prop === 'then') return undefined;
      return (models[prop] ??= model());
    },
  });
  return proxy;
}

const user = (over: any = {}) => ({
  id: UUID,
  firebaseUid: 'fb1',
  role: 'student',
  estBanni: false,
  estActif: true,
  deletedAt: null,
  telephone: '+221770000000',
  profil: { statutVerification: 'verified', prenom: 'Awa', nom: 'Diop' },
  ...over,
});

describe('Controleurs (e2e, providers mockes)', () => {
  let app: INestApplication;
  let prisma: any;
  let server: any;
  const firebase = { verifyToken: jest.fn() };
  const auth = { Authorization: 'Bearer fake' };

  beforeAll(async () => {
    prisma = createPrisma();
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
    firebase.verifyToken.mockResolvedValue({ uid: 'fb1', phone_number: '+221770000000' });
    prisma.utilisateur.findUnique.mockResolvedValue(user());
    prisma.ipBloquee.findFirst.mockResolvedValue(null);
    delete process.env.ENFORCE_VERIFICATION;
  });

  afterEach(() => {
    delete process.env.ENFORCE_VERIFICATION;
  });

  describe('ordre des routes (me/list avant :id)', () => {
    it('GET /espaces/me/list: 200 et non 400 (pas pris pour un id)', async () => {
      const res = await request(server).get('/api/v1/espaces/me/list').set(auth);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('GET /opportunites/me/list: 200', async () => {
      const res = await request(server).get('/api/v1/opportunites/me/list').set(auth);
      expect(res.status).toBe(200);
    });
  });

  describe('validation', () => {
    it('id non UUID: 400', async () => {
      const res = await request(server).get('/api/v1/opportunites/pas-un-uuid').set(auth);
      expect(res.status).toBe(400);
    });

    it('espace avec id non UUID: 400', async () => {
      const res = await request(server).get('/api/v1/espaces/xyz').set(auth);
      expect(res.status).toBe(400);
    });

    it('champ inconnu dans le corps: 400 (forbidNonWhitelisted)', async () => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ idToken: 'tok', intrus: 'x' });
      expect(res.status).toBe(400);
    });

    it('GET /espaces: reponse paginee', async () => {
      const res = await request(server).get('/api/v1/espaces?page=1&limit=5').set(auth);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  describe('administration', () => {
    it('GET /admin/utilisateurs: etudiant 403, sans token 401', async () => {
      expect((await request(server).get('/api/v1/admin/utilisateurs').set(auth)).status).toBe(403);
      expect((await request(server).get('/api/v1/admin/utilisateurs')).status).toBe(401);
    });

    it('GET /admin/utilisateurs: admin 200, telephone masque', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(user({ role: 'admin' }));
      prisma.utilisateur.findMany.mockResolvedValue([
        { id: 'x', role: 'student', telephone: '+221770000001', profil: null },
      ]);
      const res = await request(server).get('/api/v1/admin/utilisateurs?q=awa').set(auth);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain('+221770000001');
    });

    it('GET /admin/universites: etudiant 403, admin 200', async () => {
      expect((await request(server).get('/api/v1/admin/universites').set(auth)).status).toBe(403);
      prisma.utilisateur.findUnique.mockResolvedValue(user({ role: 'admin' }));
      expect((await request(server).get('/api/v1/admin/universites').set(auth)).status).toBe(200);
    });

    it('PATCH /users/admin/:id/role: un admin simple est refuse (superadmin requis)', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(user({ role: 'admin' }));
      const res = await request(server)
        .patch('/api/v1/users/admin/' + 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' + '/role')
        .set(auth)
        .send({ role: 'delegate' });
      expect(res.status).toBe(403);
    });
  });

  describe('verification de compte (RG-02)', () => {
    it('ENFORCE_VERIFICATION=true: un compte non verifie ne peut pas poster (403)', async () => {
      process.env.ENFORCE_VERIFICATION = 'true';
      prisma.utilisateur.findUnique.mockResolvedValue(
        user({ profil: { statutVerification: 'pending', prenom: 'A', nom: 'B' } }),
      );
      const res = await request(server)
        .post('/api/v1/messages')
        .set(auth)
        .send({ canalId: UUID, contenu: 'Bonjour', type: 'discussion' });
      expect(res.status).toBe(403);
    });

    it('ENFORCE_VERIFICATION=false: le meme compte passe le garde', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(
        user({ profil: { statutVerification: 'pending', prenom: 'A', nom: 'B' } }),
      );
      const res = await request(server)
        .post('/api/v1/messages')
        .set(auth)
        .send({ canalId: UUID, contenu: 'Bonjour', type: 'discussion' });
      expect(res.status).not.toBe(403);
    });
  });
});