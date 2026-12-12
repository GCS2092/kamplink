// SanitizationService charge isomorphic-dompurify (ESM): on le remplace
jest.mock('../common/services/sanitization.service', () => ({
  SanitizationService: class {},
}));

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GLOBAL_ADMIN_ROLES } from '../common/services/canal-access.service';
import { CandidaturesService } from './candidatures.service';

function setup() {
  const prisma: any = {
    opportunite: { findUnique: jest.fn() },
    profil: { findUnique: jest.fn().mockResolvedValue(null) },
    candidature: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest
        .fn()
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'c1', ...data }),
        ),
      update: jest
        .fn()
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'c1', ...data }),
        ),
    },
  };
  const sanitization = {
    sanitizePlainText: jest.fn((s: string) => `clean:${s}`),
  };
  const notifications = { notifySafe: jest.fn() };
  const svc = new CandidaturesService(
    prisma,
    sanitization as any,
    notifications as any,
  );
  return { svc, prisma, sanitization, notifications };
}

const candidat = { id: 'u1', role: 'student' };
const adminRole = GLOBAL_ADMIN_ROLES[0];

function opp(extra: any = {}) {
  return {
    id: 'o1',
    titre: 'Stage',
    auteurId: 'u2',
    deletedAt: null,
    estMasque: false,
    estActive: true,
    estExpiree: false,
    dateLimite: null,
    ...extra,
  };
}

describe('CandidaturesService.apply', () => {
  it.each([
    ['inconnue', null],
    ['supprimee', opp({ deletedAt: new Date() })],
    ['masquee', opp({ estMasque: true })],
    ['inactive', opp({ estActive: false })],
    ['expiree', opp({ estExpiree: true })],
  ])('offre %s: 404', async (_n, value) => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(value);
    await expect(svc.apply(candidat, 'o1', {} as any)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.candidature.create).not.toHaveBeenCalled();
  });

  it('date limite depassee: 400', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(
      opp({ dateLimite: new Date(Date.now() - 86400000) }),
    );
    await expect(svc.apply(candidat, 'o1', {} as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('pas de candidature a sa propre offre', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp({ auteurId: 'u1' }));
    await expect(svc.apply(candidat, 'o1', {} as any)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('une seule candidature active par offre: 409', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    prisma.candidature.findUnique.mockResolvedValue({
      id: 'c1',
      statut: 'envoyee',
    });
    await expect(svc.apply(candidat, 'o1', {} as any)).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.candidature.create).not.toHaveBeenCalled();
  });

  it('apres un retrait, on peut repostuler (mise a jour, pas de doublon)', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    prisma.candidature.findUnique.mockResolvedValue({
      id: 'c1',
      statut: 'retiree',
    });
    await svc.apply(candidat, 'o1', {} as any);
    expect(prisma.candidature.create).not.toHaveBeenCalled();
    expect(prisma.candidature.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({ statut: 'envoyee' }),
    });
  });

  it('cree la candidature: CV du profil par defaut, lettre nettoyee, auteur prevenu', async () => {
    const { svc, prisma, sanitization, notifications } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    prisma.profil.findUnique.mockResolvedValue({ cvUrl: 'https://cv/profil' });
    await svc.apply(candidat, 'o1', { lettreMotivation: 'Bonjour' } as any);
    expect(sanitization.sanitizePlainText).toHaveBeenCalledWith('Bonjour');
    expect(prisma.candidature.create).toHaveBeenCalledWith({
      data: {
        opportuniteId: 'o1',
        candidatId: 'u1',
        cvUrl: 'https://cv/profil',
        lettreMotivation: 'clean:Bonjour',
      },
    });
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u2',
      'opportunite',
      'Nouvelle candidature',
      expect.any(String),
      expect.objectContaining({ opportuniteId: 'o1' }),
    );
  });

  it('le CV fourni l emporte sur celui du profil', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    prisma.profil.findUnique.mockResolvedValue({ cvUrl: 'https://cv/profil' });
    await svc.apply(candidat, 'o1', { cvUrl: 'https://cv/autre' } as any);
    expect(prisma.candidature.create.mock.calls[0][0].data.cvUrl).toBe(
      'https://cv/autre',
    );
  });
});

describe('CandidaturesService.listForOpportunite', () => {
  it('offre inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(null);
    await expect(
      svc.listForOpportunite(candidat, 'o1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('reserve a l auteur et aux admins', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    await expect(
      svc.listForOpportunite(candidat, 'o1'),
    ).rejects.toThrow(ForbiddenException);
    await svc.listForOpportunite({ id: 'u2', role: 'student' }, 'o1');
    await svc.listForOpportunite({ id: 'a1', role: adminRole }, 'o1');
    expect(prisma.candidature.findMany).toHaveBeenCalledTimes(2);
  });

  it('exclut les candidatures retirees', async () => {
    const { svc, prisma } = setup();
    prisma.opportunite.findUnique.mockResolvedValue(opp());
    await svc.listForOpportunite({ id: 'u2', role: 'student' }, 'o1');
    expect(prisma.candidature.findMany.mock.calls[0][0].where).toEqual({
      opportuniteId: 'o1',
      statut: { not: 'retiree' },
    });
  });
});

describe('CandidaturesService.mine', () => {
  it('ne liste que mes candidatures, pagination bornee', async () => {
    const { svc, prisma } = setup();
    const r = await svc.mine(candidat, 2, 5000);
    const args = prisma.candidature.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ candidatId: 'u1' });
    expect(args.take).toBe(100);
    expect(r.meta.page).toBe(2);
  });
});

describe('CandidaturesService.setStatut', () => {
  const cand = (extra: any = {}) => ({
    id: 'c1',
    candidatId: 'u1',
    opportuniteId: 'o1',
    statut: 'envoyee',
    opportunite: { auteurId: 'u2', titre: 'Stage' },
    ...extra,
  });

  it('candidature inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue(null);
    await expect(
      svc.setStatut({ id: 'u2', role: 'student' }, 'c1', 'vue'),
    ).rejects.toThrow(NotFoundException);
  });

  it('seul l auteur de l offre (ou un admin) change le statut', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue(cand());
    await expect(svc.setStatut(candidat, 'c1', 'acceptee')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.candidature.update).not.toHaveBeenCalled();
    await svc.setStatut({ id: 'a1', role: adminRole }, 'c1', 'vue');
    expect(prisma.candidature.update).toHaveBeenCalledTimes(1);
  });

  it('une candidature retiree ne change plus: 409', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue(cand({ statut: 'retiree' }));
    await expect(
      svc.setStatut({ id: 'u2', role: 'student' }, 'c1', 'acceptee'),
    ).rejects.toThrow(ConflictException);
  });

  it('accepter ou refuser previent le candidat, "vue" non', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.candidature.findUnique.mockResolvedValue(cand());
    const auteur = { id: 'u2', role: 'student' };
    await svc.setStatut(auteur, 'c1', 'vue');
    expect(notifications.notifySafe).not.toHaveBeenCalled();
    await svc.setStatut(auteur, 'c1', 'acceptee');
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u1',
      'opportunite',
      'Candidature acceptée',
      expect.any(String),
      expect.any(Object),
    );
    await svc.setStatut(auteur, 'c1', 'refusee');
    expect(notifications.notifySafe).toHaveBeenCalledTimes(2);
  });
});

describe('CandidaturesService.withdraw', () => {
  it('on ne retire que sa propre candidature', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue({
      id: 'c1',
      candidatId: 'autre',
      statut: 'envoyee',
    });
    await expect(svc.withdraw(candidat, 'c1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('une candidature acceptee ne se retire pas: 409', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue({
      id: 'c1',
      candidatId: 'u1',
      statut: 'acceptee',
    });
    await expect(svc.withdraw(candidat, 'c1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('retire: statut retiree', async () => {
    const { svc, prisma } = setup();
    prisma.candidature.findUnique.mockResolvedValue({
      id: 'c1',
      candidatId: 'u1',
      statut: 'envoyee',
    });
    await svc.withdraw(candidat, 'c1');
    expect(prisma.candidature.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { statut: 'retiree' },
    });
  });
});