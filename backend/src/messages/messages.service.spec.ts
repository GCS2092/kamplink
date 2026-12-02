import { ForbiddenException, NotFoundException } from '@nestjs/common';

// isomorphic-dompurify tire jsdom (ESM) que jest ne transforme pas : on mocke le service
jest.mock('../common/services/sanitization.service', () => ({
  SanitizationService: class {},
}));

import { MessagesService } from './messages.service';

function setup() {
  const prisma: any = {
    message: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    voteMessage: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    profil: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $transaction: jest.fn((cb: any) => cb(prisma)),
  };
  const canalAccess = {
    assertCanAccess: jest.fn().mockResolvedValue({}),
    canModerate: jest.fn().mockResolvedValue(false),
    assertCanModerate: jest.fn().mockResolvedValue(undefined),
  };
  const sanitization = { sanitizeHtml: jest.fn((s: string) => s) };
  const notifications = { notifySafe: jest.fn() };
  const svc = new MessagesService(
    prisma,
    canalAccess as any,
    sanitization as any,
    notifications as any,
  );
  return { svc, prisma, canalAccess, notifications };
}

const voter = { id: 'v1', role: 'student' };
const target = {
  id: 'm1',
  canalId: 'c1',
  auteurId: 'a1',
  deletedAt: null,
  votesPositifs: 0,
};

describe('MessagesService.voteMessage', () => {
  it('message introuvable', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(null);
    await expect(svc.voteMessage(voter, 'm1', 'up')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('message supprime = introuvable', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue({
      ...target,
      deletedAt: new Date(),
    });
    await expect(svc.voteMessage(voter, 'm1', 'up')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('interdit de voter pour son propre message', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue({ ...target, auteurId: 'v1' });
    await expect(svc.voteMessage(voter, 'm1', 'up')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('premier vote up: cree le vote, +1 vote positif et +1 reputation', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(target);
    prisma.voteMessage.findUnique.mockResolvedValue(null);
    prisma.message.update.mockResolvedValue({ ...target, votesPositifs: 1 });

    const res = await svc.voteMessage(voter, 'm1', 'up');

    expect(prisma.voteMessage.create).toHaveBeenCalledWith({
      data: { messageId: 'm1', utilisateurId: 'v1', valeur: 1 },
    });
    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'a1' },
      data: { scoreReputation: { increment: 1 } },
    });
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { votesPositifs: { increment: 1 } },
    });
    expect(res.monVote).toBe('up');
  });

  it('vote down: pas de vote positif, pas de changement de reputation', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(target);
    prisma.voteMessage.findUnique.mockResolvedValue(null);

    const res = await svc.voteMessage(voter, 'm1', 'down');

    expect(prisma.voteMessage.create).toHaveBeenCalledWith({
      data: { messageId: 'm1', utilisateurId: 'v1', valeur: -1 },
    });
    expect(prisma.profil.updateMany).not.toHaveBeenCalled();
    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(res.monVote).toBe('down');
  });

  it('renvoyer le meme vote l annule', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue({
      ...target,
      votesPositifs: 3,
    });
    prisma.voteMessage.findUnique.mockResolvedValue({ id: 'vm1', valeur: 1 });

    const res = await svc.voteMessage(voter, 'm1', 'up');

    expect(prisma.voteMessage.delete).toHaveBeenCalledWith({
      where: { id: 'vm1' },
    });
    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'a1' },
      data: { scoreReputation: { increment: -1 } },
    });
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { votesPositifs: { increment: -1 } },
    });
    expect(res.monVote).toBeNull();
  });

  it('changer de vote met a jour la valeur et ajuste les positifs', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue({
      ...target,
      votesPositifs: 2,
    });
    prisma.voteMessage.findUnique.mockResolvedValue({ id: 'vm1', valeur: 1 });

    const res = await svc.voteMessage(voter, 'm1', 'down');

    expect(prisma.voteMessage.update).toHaveBeenCalledWith({
      where: { id: 'vm1' },
      data: { valeur: -1 },
    });
    // up -> down : un vote positif en moins
    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'a1' },
      data: { scoreReputation: { increment: -1 } },
    });
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { votesPositifs: { increment: -1 } },
    });
    expect(res.monVote).toBe('down');
  });

  it('down -> up : un vote positif en plus', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue({
      ...target,
      votesPositifs: 0,
    });
    prisma.voteMessage.findUnique.mockResolvedValue({ id: 'vm1', valeur: -1 });

    await svc.voteMessage(voter, 'm1', 'up');

    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'a1' },
      data: { scoreReputation: { increment: 1 } },
    });
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { votesPositifs: { increment: 1 } },
    });
  });

  it('verifie l acces au canal avant de voter', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.message.findUnique.mockResolvedValue(target);
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException('no'));

    await expect(svc.voteMessage(voter, 'm1', 'up')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.voteMessage.create).not.toHaveBeenCalled();
  });
});

describe('MessagesService (anonymat)', () => {
  it('masque l auteur d un message anonyme pour un tiers', async () => {
    const { svc } = setup();
    const msg: any = {
      id: 'm1',
      estAnonyme: true,
      auteurId: 'a1',
      auteur: { id: 'a1', profil: {} },
    };
    // @ts-expect-error mask est prive
    const out = svc.mask(msg, { id: 'v1', role: 'student' });
    expect(out.auteurId).toBeNull();
    expect(out.auteur).toBeNull();
  });

  it('ne masque pas pour l auteur ni pour un admin', async () => {
    const { svc } = setup();
    const msg: any = { id: 'm1', estAnonyme: true, auteurId: 'a1', auteur: {} };
    // @ts-expect-error mask est prive
    expect(svc.mask(msg, { id: 'a1', role: 'student' })).toBe(msg);
    // @ts-expect-error mask est prive
    expect(svc.mask(msg, { id: 'x', role: 'admin' })).toBe(msg);
  });

  it('ne touche pas un message non anonyme', async () => {
    const { svc } = setup();
    const msg: any = { id: 'm1', estAnonyme: false, auteurId: 'a1' };
    // @ts-expect-error mask est prive
    expect(svc.mask(msg, { id: 'v1', role: 'student' })).toBe(msg);
  });
});
