import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ReactionsService } from './reactions.service';

function setup() {
  const prisma: any = {
    message: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'm1', canalId: 'c1', deletedAt: null, estMasque: false }),
    },
    messageReaction: {
      groupBy: jest.fn().mockResolvedValue([{ emoji: ':+1:', _count: { emoji: 2 } }]),
      findMany: jest.fn().mockResolvedValue([{ emoji: ':+1:' }]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
  };
  const canalAccess = { assertCanAccess: jest.fn().mockResolvedValue(undefined) };
  const svc = new ReactionsService(prisma, canalAccess as any);
  return { svc, prisma, canalAccess };
}

const user = { id: 'u1', role: 'student' };

describe('ReactionsService.list', () => {
  it('message inconnu, supprime ou masque: 404', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(null);
    await expect(svc.list(user, 'm1')).rejects.toThrow(NotFoundException);
    prisma.message.findUnique.mockResolvedValue({ canalId: 'c1', deletedAt: new Date() });
    await expect(svc.list(user, 'm1')).rejects.toThrow(NotFoundException);
    prisma.message.findUnique.mockResolvedValue({ canalId: 'c1', deletedAt: null, estMasque: true });
    await expect(svc.list(user, 'm1')).rejects.toThrow(NotFoundException);
  });

  it('acces au canal exige', async () => {
    const { svc, canalAccess, prisma } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.list(user, 'm1')).rejects.toThrow(ForbiddenException);
    expect(prisma.messageReaction.groupBy).not.toHaveBeenCalled();
  });

  it('renvoie les compteurs par emoji et mes propres reactions', async () => {
    const { svc } = setup();
    const r = await svc.list(user, 'm1');
    expect(r).toEqual({ reactions: [{ emoji: ':+1:', count: 2 }], mine: [':+1:'] });
  });
});

describe('ReactionsService.toggle', () => {
  it('acces refuse: aucune ecriture', async () => {
    const { svc, canalAccess, prisma } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.toggle(user, 'm1', ':+1:')).rejects.toThrow(ForbiddenException);
    expect(prisma.messageReaction.create).not.toHaveBeenCalled();
  });

  it('emoji vide: 400', async () => {
    const { svc } = setup();
    await expect(svc.toggle(user, 'm1', '   ')).rejects.toThrow(BadRequestException);
  });

  it('ajoute une reaction, nettoyee des espaces', async () => {
    const { svc, prisma } = setup();
    await svc.toggle(user, 'm1', ' :+1: ');
    expect(prisma.messageReaction.create).toHaveBeenCalledWith({
      data: { messageId: 'm1', auteurId: 'u1', emoji: ':+1:' },
    });
    expect(prisma.messageReaction.delete).not.toHaveBeenCalled();
  });

  it('meme emoji deja pose: il est retire', async () => {
    const { svc, prisma } = setup();
    prisma.messageReaction.findUnique.mockResolvedValue({ id: 'r1' });
    await svc.toggle(user, 'm1', ':+1:');
    expect(prisma.messageReaction.delete).toHaveBeenCalledWith({ where: { id: 'r1' } });
    expect(prisma.messageReaction.create).not.toHaveBeenCalled();
  });

  it('limite de 10 reactions par message et par utilisateur', async () => {
    const { svc, prisma } = setup();
    prisma.messageReaction.count.mockResolvedValue(10);
    await expect(svc.toggle(user, 'm1', ':x:')).rejects.toThrow(BadRequestException);
    expect(prisma.messageReaction.create).not.toHaveBeenCalled();
  });

  it('9 reactions: la dixieme passe', async () => {
    const { svc, prisma } = setup();
    prisma.messageReaction.count.mockResolvedValue(9);
    await svc.toggle(user, 'm1', ':x:');
    expect(prisma.messageReaction.create).toHaveBeenCalled();
  });
});