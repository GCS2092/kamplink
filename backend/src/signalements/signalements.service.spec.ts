import { BadRequestException } from '@nestjs/common';
import { SignalementsService } from './signalements.service';

function setup(sig: any) {
  const prisma: any = {
    signalement: {
      findFirst: jest.fn().mockResolvedValue(sig),
      update: jest.fn().mockResolvedValue({ id: 's1', statut: 'resolu' }),
    },
    message: {
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue({ auteurId: 'u9' }),
    },
    document: {
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue({ uploaderId: 'u8' }),
    },
    opportunite: {
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue({ auteurId: 'u7' }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    actionModeration_: { create: jest.fn().mockResolvedValue({}) },
    canalMembre: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const svc = new (SignalementsService as any)(prisma) as SignalementsService;
  return { svc, prisma };
}

const base = { id: 's1', messageId: null, documentId: null, opportuniteId: null };

describe('SignalementsService.updateSignalement (masquer le contenu)', () => {
  it('sans masquerContenu: seul le statut change', async () => {
    const { svc, prisma } = setup({ ...base, messageId: 'm1' });
    await svc.updateSignalement('s1', { statut: 'resolu' }, 'a1', 'admin');
    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('masquerContenu: masque le message et ecrit la trace', async () => {
    const { svc, prisma } = setup({ ...base, messageId: 'm1' });
    await svc.updateSignalement('s1', { statut: 'resolu', masquerContenu: true }, 'a1', 'admin');
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { estMasque: true },
    });
    expect(prisma.auditLog.create).toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('masquerContenu: masque le document', async () => {
    const { svc, prisma } = setup({ ...base, documentId: 'd1' });
    await svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin');
    expect(prisma.document.update).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: { estMasque: true },
    });
  });

  it('masquerContenu sans contenu cible: 400, rien d ecrit', async () => {
    const { svc, prisma } = setup(base);
    await expect(
      svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.signalement.update).not.toHaveBeenCalled();
  });
});
describe('SignalementsService.updateSignalement (ActionModeration_)', () => {
  it('masquer un message: action visant son auteur', async () => {
    const { svc, prisma } = setup({ ...base, messageId: 'm1' });
    await svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin');
    expect(prisma.actionModeration_.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ moderateurId: 'a1', cibleId: 'u9', action: 'masquer' }),
    });
  });

  it('masquer un document: la cible est son auteur', async () => {
    const { svc, prisma } = setup({ ...base, documentId: 'd1' });
    await svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin');
    expect(prisma.actionModeration_.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ cibleId: 'u8' }),
    });
  });

  it('masquer une offre: la cible est son auteur', async () => {
    const { svc, prisma } = setup({ ...base, opportuniteId: 'o1' });
    await svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin');
    expect(prisma.actionModeration_.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ cibleId: 'u7' }),
    });
  });

  it('auteur introuvable: le contenu est masque mais aucune action ecrite', async () => {
    const { svc, prisma } = setup({ ...base, messageId: 'm1' });
    prisma.message.findUnique.mockResolvedValue(null);
    await svc.updateSignalement('s1', { masquerContenu: true }, 'a1', 'admin');
    expect(prisma.message.update).toHaveBeenCalled();
    expect(prisma.actionModeration_.create).not.toHaveBeenCalled();
  });

  it('sans masquerContenu: aucune action de moderation', async () => {
    const { svc, prisma } = setup({ ...base, messageId: 'm1' });
    await svc.updateSignalement('s1', { statut: 'classe' }, 'a1', 'admin');
    expect(prisma.actionModeration_.create).not.toHaveBeenCalled();
  });
});
