import { HttpException, HttpStatus } from '@nestjs/common';
import { RedisThrottlerGuard } from './redis-throttler.guard';

function setup({
  connected = true,
  blocked = false,
  count = 1,
  options,
}: any = {}) {
  const redisService = {
    isConnected: jest.fn().mockReturnValue(connected),
    exists: jest.fn().mockResolvedValue(blocked),
    ttl: jest.fn().mockResolvedValue(120),
    incr: jest.fn().mockResolvedValue(count),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };
  const reflector = {
    get: jest
      .fn()
      .mockReturnValue(options ?? { ttl: 60, limit: 5, blockDuration: 300 }),
  };
  const securityService = {
    recordSuspiciousIp: jest.fn().mockResolvedValue(undefined),
  };
  const guard = new RedisThrottlerGuard(
    redisService as any,
    reflector as any,
    securityService as any,
  );

  const makeCtx = (req: any) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as any;

  return { guard, redisService, reflector, securityService, makeCtx };
}

const baseReq = {
  headers: {},
  ip: '9.9.9.9',
  socket: { remoteAddress: '9.9.9.9' },
};

describe('RedisThrottlerGuard', () => {
  it('laisse passer si Redis est indisponible (fail open)', async () => {
    const { guard, makeCtx, redisService } = setup({ connected: false });
    await expect(guard.canActivate(makeCtx(baseReq))).resolves.toBe(true);
    expect(redisService.incr).not.toHaveBeenCalled();
  });

  it('bloque avec 429 si la cle de blocage existe', async () => {
    const { guard, makeCtx } = setup({ blocked: true });
    await expect(guard.canActivate(makeCtx(baseReq))).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });

  it('compte sous la limite = autorise', async () => {
    const { guard, makeCtx } = setup({ count: 3 });
    await expect(guard.canActivate(makeCtx(baseReq))).resolves.toBe(true);
  });

  it('depasse la limite = 429 + cle de blocage posee', async () => {
    const { guard, makeCtx, redisService } = setup({ count: 6 });
    try {
      await guard.canActivate(makeCtx(baseReq));
      fail('aurait du lever 429');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    expect(redisService.set).toHaveBeenCalledWith('block:ip:9.9.9.9', '1', 300);
    expect(redisService.del).toHaveBeenCalledWith('rate:ip:9.9.9.9');
  });

  it('enregistre l IP comme suspecte quand la limite est depassee', async () => {
    const { guard, makeCtx, securityService } = setup({ count: 6 });
    await expect(guard.canActivate(makeCtx(baseReq))).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(securityService.recordSuspiciousIp).toHaveBeenCalledWith(
      '9.9.9.9',
      'rate_limit',
    );
  });

  it('utilise le user.id quand la requete est authentifiee', async () => {
    const { guard, makeCtx, redisService } = setup({ count: 1 });
    const req = { ...baseReq, user: { id: 'u42' } };
    await guard.canActivate(makeCtx(req));
    expect(redisService.incr).toHaveBeenCalledWith('rate:u:u42', 60);
  });

  it('utilise la premiere IP de X-Forwarded-For seulement si TRUST_PROXY', async () => {
    const { guard, makeCtx, redisService } = setup({ count: 1 });
    const req = {
      headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
      ip: '10.0.0.1',
      socket: { remoteAddress: '10.0.0.1' },
    };

    // Sans TRUST_PROXY : X-Forwarded-For est spoofable, on ignore le header
    delete process.env.TRUST_PROXY;
    await guard.canActivate(makeCtx(req));
    expect(redisService.incr).toHaveBeenCalledWith('rate:ip:10.0.0.1', 60);

    // Avec TRUST_PROXY : on fait confiance au proxy declare
    process.env.TRUST_PROXY = '1';
    try {
      await guard.canActivate(makeCtx(req));
    } finally {
      delete process.env.TRUST_PROXY;
    }
    expect(redisService.incr).toHaveBeenCalledWith('rate:ip:1.2.3.4', 60);
  });

  it('erreur Redis = fail open', async () => {
    const { guard, makeCtx, redisService } = setup({ count: 1 });
    redisService.incr.mockRejectedValue(new Error('redis down'));
    await expect(guard.canActivate(makeCtx(baseReq))).resolves.toBe(true);
  });
});
