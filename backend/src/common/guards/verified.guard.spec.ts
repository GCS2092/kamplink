import { ForbiddenException } from '@nestjs/common';
import { VerifiedGuard } from './verified.guard';

const guard = new VerifiedGuard();

function ctx(user: any) {
  return { switchToHttp: () => ({ getRequest: () => ({ user }) }) } as any;
}

const OLD_ENV = process.env.ENFORCE_VERIFICATION;

afterEach(() => {
  if (OLD_ENV === undefined) delete process.env.ENFORCE_VERIFICATION;
  else process.env.ENFORCE_VERIFICATION = OLD_ENV;
});

describe('VerifiedGuard', () => {
  it('inactif si ENFORCE_VERIFICATION != true', () => {
    delete process.env.ENFORCE_VERIFICATION;
    expect(guard.canActivate(ctx(null))).toBe(true);
    process.env.ENFORCE_VERIFICATION = 'false';
    expect(guard.canActivate(ctx(null))).toBe(true);
  });

  describe('avec ENFORCE_VERIFICATION=true', () => {
    beforeEach(() => {
      process.env.ENFORCE_VERIFICATION = 'true';
    });

    it('sans user = refuse', () => {
      expect(() => guard.canActivate(ctx(null))).toThrow(ForbiddenException);
    });

    it.each(['admin', 'superadmin', 'delegate', 'content_admin', 'company'])(
      'role privilegie %s exempte',
      (role) => {
        expect(
          guard.canActivate(
            ctx({ id: 'u', role, profil: { statutVerification: 'pending' } }),
          ),
        ).toBe(true);
      },
    );

    it('etudiant verifie = autorise', () => {
      expect(
        guard.canActivate(
          ctx({
            id: 'u',
            role: 'student',
            profil: { statutVerification: 'verified' },
          }),
        ),
      ).toBe(true);
    });

    it('etudiant non verifie = refuse', () => {
      expect(() =>
        guard.canActivate(
          ctx({
            id: 'u',
            role: 'student',
            profil: { statutVerification: 'pending' },
          }),
        ),
      ).toThrow(ForbiddenException);
    });

    it('etudiant sans profil = refuse', () => {
      expect(() =>
        guard.canActivate(ctx({ id: 'u', role: 'student', profil: null })),
      ).toThrow(ForbiddenException);
    });
  });
});
