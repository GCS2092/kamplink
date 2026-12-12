// SanitizationService charge isomorphic-dompurify (ESM): inutile ici, on le remplace
jest.mock('../common/services/sanitization.service', () => ({
  SanitizationService: class {
    sanitizeHtml(s: string) {
      return s;
    }
  },
}));

import { ChatService } from './chat.service';
import { PRIVILEGED_ROLES } from '../common/services/canal-access.service';

function setup(canal: any, member: any = null, role: string = 'student') {
  const prisma: any = {
    canal: { findUnique: jest.fn().mockResolvedValue(canal) },
    utilisateur: { findUnique: jest.fn().mockResolvedValue({ role }) },
    canalMembre: { findUnique: jest.fn().mockResolvedValue(member) },
  };
  const svc = new ChatService(prisma, { sanitizeHtml: (s: string) => s } as any);
  return { svc, prisma };
}

const prive = { id: 'c1', estActif: true, estPublic: false };
const publicC = { id: 'c2', estActif: true, estPublic: true };

describe('ChatService.canAccessCanal', () => {
  it('canal inconnu ou inactif: refuse', async () => {
    expect(await setup(null).svc.canAccessCanal('u1', 'c1')).toBe(false);
    expect(
      await setup({ ...publicC, estActif: false }).svc.canAccessCanal('u1', 'c2'),
    ).toBe(false);
  });

  it('canal public: accepte', async () => {
    expect(await setup(publicC).svc.canAccessCanal('u1', 'c2')).toBe(true);
  });

  it('canal prive: refuse a un non-membre', async () => {
    expect(await setup(prive, null).svc.canAccessCanal('u1', 'c1')).toBe(false);
  });

  it('canal prive: accepte un membre actif', async () => {
    const { svc } = setup(prive, { estArchive: false });
    expect(await svc.canAccessCanal('u1', 'c1')).toBe(true);
  });

  it('canal prive: refuse un membre archive', async () => {
    const { svc } = setup(prive, { estArchive: true });
    expect(await svc.canAccessCanal('u1', 'c1')).toBe(false);
  });

  it('canal prive: accepte un admin global sans adhesion', async () => {
    const { svc, prisma } = setup(prive, null, PRIVILEGED_ROLES[0]);
    expect(await svc.canAccessCanal('a1', 'c1')).toBe(true);
    expect(prisma.canalMembre.findUnique).not.toHaveBeenCalled();
  });
});