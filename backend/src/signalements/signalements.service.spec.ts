import { BadRequestException } from '@nestjs/common';
import { SignalementsService } from './signalements.service';

function setup(sig: any) {
  const prisma: any = {
    signalement: {
      findFirst: jest.fn().mockResolvedValue(sig),
      update: jest.fn().mockResolvedValue({ id: 's1', statut: 'resolu' }),
    },
    message: { update: jest.fn().mockResolvedValue({}) },
    document: { update: jest.fn().mockResolvedValue({}) },
    opportunite: { update: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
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