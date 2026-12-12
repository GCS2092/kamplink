jest.mock('@upstash/redis', () => ({ Redis: jest.fn() }));

import { Redis } from '@upstash/redis';
import { RedisService } from './redis.service';

function client(over: any = {}) {
  return {
    ping: jest.fn().mockResolvedValue('PONG'),
    get: jest.fn().mockResolvedValue('v'),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    incr: jest.fn().mockResolvedValue(1),
    decr: jest.fn().mockResolvedValue(0),
    expire: jest.fn().mockResolvedValue(1),
    ttl: jest.fn().mockResolvedValue(42),
    exists: jest.fn().mockResolvedValue(1),
    keys: jest.fn().mockResolvedValue(['a']),
    ...over,
  };
}

async function build(cfg: Record<string, string | undefined>, c?: any) {
  (Redis as unknown as jest.Mock).mockImplementation(() => c);
  const config: any = { get: jest.fn((k: string) => cfg[k]) };
  const svc = new RedisService(config);
  await svc.onModuleInit();
  return svc;
}

const CFG = { UPSTASH_REDIS_REST_URL: 'https://x', UPSTASH_REDIS_REST_TOKEN: 't' };

describe('RedisService sans connexion', () => {
  it('sans configuration: tout est inerte, rien ne plante', async () => {
    const svc = await build({});
    expect(svc.isConnected()).toBe(false);
    expect(await svc.get('k')).toBeNull();
    expect(await svc.incr('k', 10)).toBe(0);
    expect(await svc.decr('k')).toBe(0);
    expect(await svc.ttl('k')).toBe(-1);
    expect(await svc.exists('k')).toBe(false);
    expect(await svc.keys('*')).toEqual([]);
    await expect(svc.set('k', 1, 10)).resolves.toBeUndefined();
    await expect(svc.del('k')).resolves.toBeUndefined();
    await expect(svc.expire('k', 5)).resolves.toBeUndefined();
  });

  it('ping en echec: non connecte', async () => {
    const svc = await build(CFG, client({ ping: jest.fn().mockRejectedValue(new Error('fetch failed')) }));
    expect(svc.isConnected()).toBe(false);
    expect(await svc.get('k')).toBeNull();
  });
});

describe('RedisService connecte', () => {
  it('isConnected et lecture', async () => {
    const c = client();
    const svc = await build(CFG, c);
    expect(svc.isConnected()).toBe(true);
    expect(await svc.get('k')).toBe('v');
  });

  it('set exige un TTL positif', async () => {
    const c = client();
    const svc = await build(CFG, c);
    await svc.set('k', 'v', 0);
    await svc.set('k', 'v', -5);
    expect(c.set).not.toHaveBeenCalled();
    await svc.set('k', 'v', 60);
    expect(c.set).toHaveBeenCalledWith('k', 'v', { ex: 60 });
  });

  it('set refuse une valeur trop grosse (plus de 10000 caracteres)', async () => {
    const c = client();
    const svc = await build(CFG, c);
    await svc.set('k', 'x'.repeat(10001), 60);
    expect(c.set).not.toHaveBeenCalled();
  });

  it('incr pose le TTL seulement au premier increment', async () => {
    const c = client();
    const svc = await build(CFG, c);
    c.incr.mockResolvedValue(1);
    expect(await svc.incr('k', 30)).toBe(1);
    expect(c.expire).toHaveBeenCalledWith('k', 30);
    c.expire.mockClear();
    c.incr.mockResolvedValue(2);
    expect(await svc.incr('k', 30)).toBe(2);
    expect(c.expire).not.toHaveBeenCalled();
  });

  it('exists: vrai seulement pour 1', async () => {
    const c = client();
    const svc = await build(CFG, c);
    expect(await svc.exists('k')).toBe(true);
    c.exists.mockResolvedValue(0);
    expect(await svc.exists('k')).toBe(false);
  });

  it('ttl, del, expire, keys, decr delegues au client', async () => {
    const c = client();
    const svc = await build(CFG, c);
    expect(await svc.ttl('k')).toBe(42);
    await svc.del('k');
    expect(c.del).toHaveBeenCalledWith('k');
    await svc.expire('k', 9);
    expect(c.expire).toHaveBeenCalledWith('k', 9);
    expect(await svc.keys('a*')).toEqual(['a']);
    expect(await svc.decr('k')).toBe(0);
  });

  it('les erreurs du client sont avalees avec une valeur neutre', async () => {
    const boom = () => jest.fn().mockRejectedValue(new Error('boom'));
    const c = client({ get: boom(), set: boom(), del: boom(), incr: boom(), decr: boom(), ttl: boom(), exists: boom(), expire: boom(), keys: boom() });
    const svc = await build(CFG, c);
    expect(await svc.get('k')).toBeNull();
    expect(await svc.incr('k', 5)).toBe(0);
    expect(await svc.decr('k')).toBe(0);
    expect(await svc.ttl('k')).toBe(-1);
    expect(await svc.exists('k')).toBe(false);
    expect(await svc.keys('*')).toEqual([]);
    await expect(svc.set('k', 'v', 5)).resolves.toBeUndefined();
    await expect(svc.del('k')).resolves.toBeUndefined();
    await expect(svc.expire('k', 5)).resolves.toBeUndefined();
  });
});