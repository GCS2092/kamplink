// SanitizationService charge isomorphic-dompurify (ESM): on le remplace
jest.mock('../common/services/sanitization.service', () => ({
  SanitizationService: class {},
}));

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  GLOBAL_ADMIN_ROLES,
  MODERATOR_ROLES,
} from '../common/services/canal-access.service';
import { MessagesService } from './messages.service';

function setup() {
  const prisma: any = {
    message: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'm1', ...data })),
    },
    voteMessage: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    profil: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $transaction: jest.fn((cb: any) => cb(prisma)),
  };
  const canalAccess = {
    assertCanAccess: jest.fn().mockResolvedValue(undefined),
    assertCanModerate: jest.fn().mockResolvedValue(undefined),
    canModerate: jest.fn().mockResolvedValue(false),
  };
  const sanitization = { sanitizeHtml: jest.fn((s: string) => s) };
  const notifications = { notifySafe: jest.fn() };
  const svc = new MessagesService(prisma, canalAccess as any, sanitization as any, notifications as any);
  return { svc, prisma, canalAccess, sanitization, notifications };
}

const student = { id: 'u1', role: 'student' };
const admin = { id: 'a1', role: GLOBAL_ADMIN_ROLES[0] };
const mod = { id: 'm9', role: MODERATOR_ROLES[0] };

const anon = (extra: any = {}) => ({
  id: 'm1', canalId: 'c1', auteurId: 'u9', estAnonyme: true, auteur: { id: 'u9' },
  deletedAt: null, estMasque: false, ...extra,
});

describe('MessagesService - lecture et anonymat', () => {
  it('liste: acces au canal exige, seulement les messages visibles de premier niveau', async () => {
    const { svc, prisma, canalAccess } = setup();
    await svc.getMessagesByCanal(student, 'c1', 1, 5000);
    expect(canalAccess.assertCanAccess).toHaveBeenCalledWith(student, 'c1');
    const args = prisma.message.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ canalId: 'c1', estMasque: false, deletedAt: null, parentId: null });
    expect(args.take).toBe(100);
  });

  it('acces refuse: rien n est lu', async () => {
    const { svc, prisma, canalAccess } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.getMessagesByCanal(student, 'c1')).rejects.toThrow(ForbiddenException);
    expect(prisma.message.findMany).not.toHaveBeenCalled();
  });

  it('message anonyme: auteur masque pour un tiers, visible pour l auteur et un admin', async () => {
    const { svc, prisma } = setup();
    prisma.message.findMany.mockResolvedValue([anon()]);
    const tiers: any = await svc.getMessagesByCanal(student, 'c1');
    expect(tiers.data[0].auteurId).toBeNull();
    expect(tiers.data[0].auteur).toBeNull();
    const auteur: any = await svc.getMessagesByCanal({ id: 'u9', role: 'student' }, 'c1');
    expect(auteur.data[0].auteurId).toBe('u9');
    const adm: any = await svc.getMessagesByCanal(admin, 'c1');
    expect(adm.data[0].auteurId).toBe('u9');
  });

  it('message non anonyme: auteur visible', async () => {
    const { svc, prisma } = setup();
    prisma.message.findMany.mockResolvedValue([anon({ estAnonyme: false })]);
    const r: any = await svc.getMessagesByCanal(student, 'c1');
    expect(r.data[0].auteurId).toBe('u9');
  });

  it('getMessageById: supprime ou masque (non moderateur): 404; moderateur: visible', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(anon({ deletedAt: new Date(), reponses: [] }));
    await expect(svc.getMessageById(student, 'm1')).rejects.toThrow(NotFoundException);
    prisma.message.findUnique.mockResolvedValue(anon({ estMasque: true, reponses: [] }));
    await expect(svc.getMessageById(student, 'm1')).rejects.toThrow(NotFoundException);
    const r: any = await svc.getMessageById(mod, 'm1');
    expect(r.id).toBe('m1');
  });

  it('getMessageById: les reponses anonymes sont masquees aussi', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(
      anon({ estAnonyme: false, reponses: [anon({ id: 'r1' })] }),
    );
    const r: any = await svc.getMessageById(student, 'm1');
    expect(r.reponses[0].auteurId).toBeNull();
  });

  it('getReponses: message supprime: 404', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(anon({ deletedAt: new Date() }));
    await expect(svc.getReponses(student, 'm1')).rejects.toThrow(NotFoundException);
  });

  it('recherche: parametre q requis, acces au canal exige', async () => {
    const { svc, canalAccess } = setup();
    await expect(svc.searchMessages(student, 'c1', '  ')).rejects.toThrow(BadRequestException);
    await svc.searchMessages(student, 'c1', 'maths');
    expect(canalAccess.assertCanAccess).toHaveBeenCalled();
  });
});

describe('MessagesService.createMessage', () => {
  const dto: any = { canalId: 'c1', contenu: 'Bonjour', type: 'discussion' };

  it('acces refuse: rien n est cree', async () => {
    const { svc, prisma, canalAccess } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.createMessage(student, dto)).rejects.toThrow(ForbiddenException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('parent inconnu: 404; parent d un autre canal: 403', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(null);
    await expect(svc.createMessage(student, { ...dto, parentId: 'p1' })).rejects.toThrow(NotFoundException);
    prisma.message.findUnique.mockResolvedValue({ id: 'p1', canalId: 'autre', auteurId: 'u2', deletedAt: null });
    await expect(svc.createMessage(student, { ...dto, parentId: 'p1' })).rejects.toThrow(ForbiddenException);
  });

  it('contenu vide apres nettoyage: 400', async () => {
    const { svc, sanitization, prisma } = setup();
    sanitization.sanitizeHtml.mockReturnValue('   ');
    await expect(svc.createMessage(student, dto)).rejects.toThrow(BadRequestException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('cree avec contenu nettoye, non anonyme par defaut, sans notification', async () => {
    const { svc, prisma, sanitization, notifications } = setup();
    sanitization.sanitizeHtml.mockReturnValue('propre');
    await svc.createMessage(student, dto);
    expect(prisma.message.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ contenu: 'propre', auteurId: 'u1', estAnonyme: false }),
    );
    expect(notifications.notifySafe).not.toHaveBeenCalled();
  });

  it('reponse: l auteur du parent est prevenu avec un texte qui ne revele pas l auteur', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.message.findUnique.mockResolvedValue({ id: 'p1', canalId: 'c1', auteurId: 'u2', deletedAt: null });
    await svc.createMessage(student, { ...dto, parentId: 'p1', estAnonyme: true });
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u2', 'message', 'Nouvelle réponse', "Quelqu'un a répondu à votre message", expect.any(Object),
    );
  });

  it('repondre a son propre message ne notifie personne', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.message.findUnique.mockResolvedValue({ id: 'p1', canalId: 'c1', auteurId: 'u1', deletedAt: null });
    await svc.createMessage(student, { ...dto, parentId: 'p1' });
    expect(notifications.notifySafe).not.toHaveBeenCalled();
  });
});

describe('MessagesService - modification, suppression, epingle', () => {
  it('modifier: seul l auteur', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(anon());
    await expect(svc.updateMessage(student, 'm1', { contenu: 'x' } as any)).rejects.toThrow(ForbiddenException);
    expect(prisma.message.update).not.toHaveBeenCalled();
  });

  it('modifier: contenu vide apres nettoyage: 400', async () => {
    const { svc, prisma, sanitization } = setup();
    prisma.message.findUnique.mockResolvedValue(anon({ auteurId: 'u1' }));
    sanitization.sanitizeHtml.mockReturnValue('');
    await expect(svc.updateMessage(student, 'm1', { contenu: 'x' } as any)).rejects.toThrow(BadRequestException);
  });

  it('supprimer: ni auteur ni moderateur: 403; moderateur: suppression logique', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.message.findUnique.mockResolvedValue(anon());
    await expect(svc.deleteMessage(student, 'm1')).rejects.toThrow(ForbiddenException);
    canalAccess.canModerate.mockResolvedValue(true);
    await svc.deleteMessage(mod, 'm1');
    expect(prisma.message.update.mock.calls[0][0].data.deletedAt).toBeInstanceOf(Date);
  });

  it('epingler: droit de moderer exige puis bascule', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.message.findUnique.mockResolvedValue(anon({ estEpingle: false }));
    await svc.toggleEpingle(mod, 'm1');
    expect(canalAccess.assertCanModerate).toHaveBeenCalledWith(mod, 'c1');
    expect(prisma.message.update.mock.calls[0][0].data).toEqual({ estEpingle: true });

    canalAccess.assertCanModerate.mockRejectedValue(new ForbiddenException());
    prisma.message.update.mockClear();
    await expect(svc.toggleEpingle(student, 'm1')).rejects.toThrow(ForbiddenException);
    expect(prisma.message.update).not.toHaveBeenCalled();
  });
});

describe('MessagesService.voteMessage', () => {
  const cible = anon({ estAnonyme: false });

  it('message inconnu: 404; pour son propre message: 403', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(null);
    await expect(svc.voteMessage(student, 'm1', 'up')).rejects.toThrow(NotFoundException);
    prisma.message.findUnique.mockResolvedValue(anon({ auteurId: 'u1' }));
    await expect(svc.voteMessage(student, 'm1', 'up')).rejects.toThrow(ForbiddenException);
    expect(prisma.voteMessage.create).not.toHaveBeenCalled();
  });

  it('acces au canal exige', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.message.findUnique.mockResolvedValue(cible);
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.voteMessage(student, 'm1', 'up')).rejects.toThrow(ForbiddenException);
  });

  it('premier vote positif: +1 vote, +1 reputation', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(cible);
    const r: any = await svc.voteMessage(student, 'm1', 'up');
    expect(prisma.voteMessage.create).toHaveBeenCalledWith({
      data: { messageId: 'm1', utilisateurId: 'u1', valeur: 1 },
    });
    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'u9' },
      data: { scoreReputation: { increment: 1 } },
    });
    expect(prisma.message.update.mock.calls[0][0].data).toEqual({ votesPositifs: { increment: 1 } });
    expect(r.monVote).toBe('up');
  });

  it('premier vote negatif: pas de changement de reputation', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(cible);
    const r: any = await svc.voteMessage(student, 'm1', 'down');
    expect(prisma.profil.updateMany).not.toHaveBeenCalled();
    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(r.monVote).toBe('down');
  });

  it('meme vote renvoye: annulation (-1 reputation), monVote null', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(cible);
    prisma.voteMessage.findUnique.mockResolvedValue({ id: 'v1', valeur: 1 });
    const r: any = await svc.voteMessage(student, 'm1', 'up');
    expect(prisma.voteMessage.delete).toHaveBeenCalledWith({ where: { id: 'v1' } });
    expect(prisma.profil.updateMany.mock.calls[0][0].data).toEqual({ scoreReputation: { increment: -1 } });
    expect(r.monVote).toBeNull();
  });

  it('passer de negatif a positif: +1; de positif a negatif: -1', async () => {
    const a = setup();
    a.prisma.message.findUnique.mockResolvedValue(cible);
    a.prisma.voteMessage.findUnique.mockResolvedValue({ id: 'v1', valeur: -1 });
    await a.svc.voteMessage(student, 'm1', 'up');
    expect(a.prisma.voteMessage.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { valeur: 1 } });
    expect(a.prisma.message.update.mock.calls[0][0].data).toEqual({ votesPositifs: { increment: 1 } });

    const b = setup();
    b.prisma.message.findUnique.mockResolvedValue(cible);
    b.prisma.voteMessage.findUnique.mockResolvedValue({ id: 'v1', valeur: 1 });
    await b.svc.voteMessage(student, 'm1', 'down');
    expect(b.prisma.message.update.mock.calls[0][0].data).toEqual({ votesPositifs: { increment: -1 } });
  });

  it('annuler un vote negatif: aucun effet sur la reputation', async () => {
    const { svc, prisma } = setup();
    prisma.message.findUnique.mockResolvedValue(cible);
    prisma.voteMessage.findUnique.mockResolvedValue({ id: 'v1', valeur: -1 });
    await svc.voteMessage(student, 'm1', 'down');
    expect(prisma.voteMessage.delete).toHaveBeenCalled();
    expect(prisma.profil.updateMany).not.toHaveBeenCalled();
  });
});