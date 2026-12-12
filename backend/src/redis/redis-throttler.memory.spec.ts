import { HttpException } from '@nestjs/common';
import { RedisThrottlerGuard } from './redis-throttler.guard';

function ctx(ip = '10.0.0.1') {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers: {}, ip, socket: {} }) }),
    getHandler: () => ({}),
  } as any;
}

function guard(redis: any, options = { ttl: 60, limit: 2, blockDuration: 60 }) {
  const reflector: any = { get: jest.fn().mockReturnValue(options) };
  const security: any = { recordSuspiciousIp: jest.fn() };
  return new RedisThrottlerGuard(redis, reflector, security);
}

describe('RedisThrottlerGuard - repli memoire', () => {
  it('Redis deconnecte: la limite est quand meme appliquee', async () => {
    const g = guard({ isConnected: () => false });
    expect(await g.canActivate(ctx())).toBe(true);
    expect(await g.canActivate(ctx())).toBe(true);
    await expect(g.canActivate(ctx())).rejects.toBeInstanceOf(HttpException);
  });

  it('erreur Redis en cours de route: repli memoire', async () => {
    const g = guard({
      isConnected: () => true,
      exists: jest.fn().mockRejectedValue(new Error('boom')),
    });
    await g.canActivate(ctx());
    await g.canActivate(ctx());
    await expect(g.canActivate(ctx())).rejects.toBeInstanceOf(HttpException);
  });

  it('deux IP distinctes ont des compteurs separes', async () => {
    const g = guard({ isConnected: () => false });
    await g.canActivate(ctx('10.0.0.1'));
    await g.canActivate(ctx('10.0.0.1'));
    expect(await g.canActivate(ctx('10.0.0.2'))).toBe(true);
  });
});