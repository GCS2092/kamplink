import { ForbiddenException } from '@nestjs/common';
import { IpBlockerGuard } from './ip-blocker.guard';

function setup(isBlocked: boolean) {
  const securityService = {
    isIpBlocked: jest.fn().mockResolvedValue(isBlocked),
  };
  const guard = new IpBlockerGuard(securityService as any);

  const makeCtx = (req: any) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
    }) as any;

  return { guard, securityService, makeCtx };
}

const baseReq = {
  headers: {},
  ip: '9.9.9.9',
  socket: { remoteAddress: '9.9.9.9' },
};

describe('IpBlockerGuard', () => {
  it('laisse passer une IP non bloquee', async () => {
    const { guard, securityService, makeCtx } = setup(false);
    await expect(guard.canActivate(makeCtx(baseReq))).resolves.toBe(true);
    expect(securityService.isIpBlocked).toHaveBeenCalledWith('9.9.9.9');
  });

  it('rejette avec 403 une IP bloquee', async () => {
    const { guard, makeCtx } = setup(true);
    await expect(guard.canActivate(makeCtx(baseReq))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('ignore X-Forwarded-For sans TRUST_PROXY (anti-spoofing)', async () => {
    const { guard, securityService, makeCtx } = setup(false);
    const req = {
      headers: { 'x-forwarded-for': '1.2.3.4' },
      ip: '10.0.0.1',
      socket: { remoteAddress: '10.0.0.1' },
    };
    delete process.env.TRUST_PROXY;
    await guard.canActivate(makeCtx(req));
    expect(securityService.isIpBlocked).toHaveBeenCalledWith('10.0.0.1');
  });

  it('honore X-Forwarded-For avec TRUST_PROXY', async () => {
    const { guard, securityService, makeCtx } = setup(false);
    const req = {
      headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
      ip: '10.0.0.1',
      socket: { remoteAddress: '10.0.0.1' },
    };
    process.env.TRUST_PROXY = '1';
    try {
      await guard.canActivate(makeCtx(req));
    } finally {
      delete process.env.TRUST_PROXY;
    }
    expect(securityService.isIpBlocked).toHaveBeenCalledWith('1.2.3.4');
  });
});
