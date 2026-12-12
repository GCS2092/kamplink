import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

function setup() {
  const prisma: any = {
    notification: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'n1', ...data })),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    tokenAppareil: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const firebase = { sendMulticast: jest.fn().mockResolvedValue({ responses: [] }) };
  const svc = new NotificationsService(prisma, firebase as any);
  return { svc, prisma, firebase };
}

describe('NotificationsService.getMyNotifications', () => {
  it('pagination bornee, filtree sur l utilisateur, avec le nombre de non lues', async () => {
    const { svc, prisma } = setup();
    prisma.notification.count.mockResolvedValueOnce(30).mockResolvedValueOnce(4);
    const r = await svc.getMyNotifications('u1', 2, 5000);
    const args = prisma.notification.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ utilisateurId: 'u1' });
    expect(args.take).toBe(100);
    expect(r.meta.nonLues).toBe(4);
  });

  it('getUnreadCount', async () => {
    const { svc, prisma } = setup();
    prisma.notification.count.mockResolvedValue(7);
    expect(await svc.getUnreadCount('u1')).toEqual({ count: 7 });
  });
});

describe('NotificationsService - creation et push', () => {
  it('createNotification: enregistre avec donnees vides par defaut', async () => {
    const { svc, prisma } = setup();
    await svc.createNotification('u1', 'systeme', 'T', 'C');
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: { utilisateurId: 'u1', type: 'systeme', titre: 'T', corps: 'C', donnees: {} },
    });
    await flush();
  });

  it('notifySafe ne leve jamais, meme si la base echoue', async () => {
    const { svc, prisma } = setup();
    prisma.notification.create.mockRejectedValue(new Error('db down'));
    expect(() => svc.notifySafe('u1', 'systeme', 'T', 'C')).not.toThrow();
    await flush();
  });

  it('sans appareil enregistre: aucun push', async () => {
    const { svc, firebase } = setup();
    await svc.createNotification('u1', 'systeme', 'T', 'C');
    await flush();
    expect(firebase.sendMulticast).not.toHaveBeenCalled();
  });

  it('push: ne cible que les appareils actifs et convertit les donnees en texte', async () => {
    const { svc, prisma, firebase } = setup();
    prisma.tokenAppareil.findMany.mockResolvedValue([{ token: 't1' }]);
    firebase.sendMulticast.mockResolvedValue({ responses: [{ success: true }] });
    await svc.createNotification('u1', 'message', 'T', 'C', { n: 5 });
    await flush();
    expect(prisma.tokenAppareil.findMany.mock.calls[0][0].where).toEqual({ utilisateurId: 'u1', estActif: true });
    expect(firebase.sendMulticast).toHaveBeenCalledWith({
      tokens: ['t1'], title: 'T', body: 'C', data: { n: '5' },
    });
    expect(prisma.tokenAppareil.updateMany).not.toHaveBeenCalled();
  });

  it('les appareils refuses par FCM sont desactives, les autres conserves', async () => {
    const { svc, prisma, firebase } = setup();
    prisma.tokenAppareil.findMany.mockResolvedValue([{ token: 't1' }, { token: 't2' }, { token: 't3' }]);
    firebase.sendMulticast.mockResolvedValue({
      responses: [
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: true },
        { success: false, error: { code: 'messaging/internal-error' } },
      ],
    });
    await svc.createNotification('u1', 'systeme', 'T', 'C');
    await flush();
    expect(prisma.tokenAppareil.updateMany).toHaveBeenCalledWith({
      where: { token: { in: ['t1'] } },
      data: { estActif: false },
    });
  });

  it('une panne Firebase ne fait pas echouer la creation', async () => {
    const { svc, prisma, firebase } = setup();
    prisma.tokenAppareil.findMany.mockResolvedValue([{ token: 't1' }]);
    firebase.sendMulticast.mockRejectedValue(new Error('fcm down'));
    await expect(svc.createNotification('u1', 'systeme', 'T', 'C')).resolves.toEqual(
      expect.objectContaining({ id: 'n1' }),
    );
    await flush();
  });
});

describe('NotificationsService - appareils', () => {
  it('enregistrer un token le rattache au compte courant et le reactive', async () => {
    const { svc, prisma } = setup();
    await svc.registerDeviceToken('u1', 'tok', 'android');
    expect(prisma.tokenAppareil.upsert).toHaveBeenCalledWith({
      where: { token: 'tok' },
      update: { utilisateurId: 'u1', plateforme: 'android', estActif: true },
      create: { utilisateurId: 'u1', token: 'tok', plateforme: 'android' },
    });
  });

  it('supprimer un token ne touche que ceux de l utilisateur', async () => {
    const { svc, prisma } = setup();
    await svc.unregisterDeviceToken('u1', 'tok');
    expect(prisma.tokenAppareil.deleteMany).toHaveBeenCalledWith({
      where: { token: 'tok', utilisateurId: 'u1' },
    });
  });
});

describe('NotificationsService - lecture, suppression et propriete', () => {
  it('lire la notification d un autre: 404', async () => {
    const { svc, prisma } = setup();
    prisma.notification.findUnique.mockResolvedValue({ id: 'n1', utilisateurId: 'autre' });
    await expect(svc.markAsRead('u1', 'n1')).rejects.toThrow(NotFoundException);
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('marquer comme lue: la sienne', async () => {
    const { svc, prisma } = setup();
    prisma.notification.findUnique.mockResolvedValue({ id: 'n1', utilisateurId: 'u1' });
    await svc.markAsRead('u1', 'n1');
    expect(prisma.notification.update.mock.calls[0][0].data.estLue).toBe(true);
  });

  it('supprimer: seulement la sienne', async () => {
    const { svc, prisma } = setup();
    prisma.notification.findUnique.mockResolvedValue(null);
    await expect(svc.deleteNotification('u1', 'n1')).rejects.toThrow(NotFoundException);
    prisma.notification.findUnique.mockResolvedValue({ id: 'n1', utilisateurId: 'u1' });
    await svc.deleteNotification('u1', 'n1');
    expect(prisma.notification.delete).toHaveBeenCalledWith({ where: { id: 'n1' } });
  });

  it('tout marquer lu et tout supprimer: limites a l utilisateur', async () => {
    const { svc, prisma } = setup();
    await svc.markAllAsRead('u1');
    expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ utilisateurId: 'u1', estLue: false });
    await svc.deleteAllNotifications('u1');
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({ where: { utilisateurId: 'u1' } });
  });
});