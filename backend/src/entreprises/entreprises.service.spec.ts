import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EntreprisesService } from './entreprises.service';

function setup() {
  const prisma: any = {
    entreprise: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest
        .fn()
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'e1', ...data }),
        ),
      update: jest
        .fn()
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'e1', ...data }),
        ),
    },
    utilisateur: {
      findMany: jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const notifications = { notifySafe: jest.fn() };
  const svc = new EntreprisesService(prisma, notifications as any);
  return { svc, prisma, notifications };
}

const user = { id: 'r1', role: 'student' };
const admin = { id: 'adm', role: 'admin' };
const dto: any = { nom: ' ACME ', emailContact: ' Contact@ACME.SN ' };

function ent(statut: string, extra: any = {}) {
  return {
    id: 'e1',
    nom: 'ACME',
    statut,
    representantId: 'r1',
    verifiedAt: null,
    verifiedBy: null,
    ...extra,
  };
}

describe('EntreprisesService.create', () => {
  it('refuse une deuxieme entreprise pour le meme representant', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('pending'));
    await expect(svc.create(user, dto)).rejects.toThrow(ConflictException);
    expect(prisma.entreprise.create).not.toHaveBeenCalled();
  });

  it('nettoie le nom et l email, rattache le representant, previent les admins', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(null);
    await svc.create(user, dto);
    expect(prisma.entreprise.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        nom: 'ACME',
        emailContact: 'contact@acme.sn',
        representantId: 'r1',
      }),
    });
    expect(notifications.notifySafe).toHaveBeenCalledTimes(2);
  });
});

describe('EntreprisesService.updateMe', () => {
  it('aucune entreprise: 404', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(null);
    await expect(svc.updateMe(user, { nom: 'X' } as any)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('entreprise suspendue: interdit', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('suspended'));
    await expect(svc.updateMe(user, { nom: 'X' } as any)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.entreprise.update).not.toHaveBeenCalled();
  });

  it('une demande rejetee corrigee repart en validation', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('rejected'));
    await svc.updateMe(user, { nom: 'Nouveau' } as any);
    expect(prisma.entreprise.update).toHaveBeenCalledWith({
      where: { id: 'e1' },
      data: expect.objectContaining({
        nom: 'Nouveau',
        statut: 'pending',
        commentaireAdmin: null,
      }),
    });
  });

  it('une entreprise active garde son statut', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('active'));
    await svc.updateMe(user, { nom: 'Nouveau' } as any);
    expect(prisma.entreprise.update.mock.calls[0][0].data.statut).toBeUndefined();
  });
});

describe('EntreprisesService.decide', () => {
  it('entreprise inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(null);
    await expect(svc.decide('e1', admin, 'approve')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('approuver: statut active, role company donne a un etudiant, trace et notification', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('pending'));
    await svc.decide('e1', admin, 'approve');
    expect(prisma.entreprise.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ statut: 'active', verifiedBy: 'adm' }),
    );
    expect(prisma.utilisateur.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', role: 'student' },
      data: { role: 'company' },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'ENTREPRISE_APPROVE' }),
    });
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'r1',
      'moderation',
      'Entreprise validée',
      expect.any(String),
      { entrepriseId: 'e1' },
    );
  });

  it('approuver une entreprise deja active: 409', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('active'));
    await expect(svc.decide('e1', admin, 'approve')).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejeter exige une demande en attente', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('active'));
    await expect(svc.decide('e1', admin, 'reject', 'non')).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejeter exige un motif', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('pending'));
    await expect(svc.decide('e1', admin, 'reject', '   ')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejeter: statut rejected, motif enregistre, role company retire', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('pending'));
    await svc.decide('e1', admin, 'reject', 'Dossier incomplet');
    expect(prisma.entreprise.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        statut: 'rejected',
        commentaireAdmin: 'Dossier incomplet',
      }),
    );
    expect(prisma.utilisateur.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', role: 'company' },
      data: { role: 'student' },
    });
  });

  it('suspendre exige une entreprise active', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('pending'));
    await expect(svc.decide('e1', admin, 'suspend', 'x')).rejects.toThrow(
      ConflictException,
    );
  });

  it('suspendre: statut suspended et role company retire', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(ent('active'));
    await svc.decide('e1', admin, 'suspend', 'Abus');
    expect(prisma.entreprise.update.mock.calls[0][0].data.statut).toBe(
      'suspended',
    );
    expect(prisma.utilisateur.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', role: 'company' },
      data: { role: 'student' },
    });
  });

  it('sans representant: aucun changement de role ni notification', async () => {
    const { svc, prisma, notifications } = setup();
    prisma.entreprise.findUnique.mockResolvedValue(
      ent('pending', { representantId: null }),
    );
    await svc.decide('e1', admin, 'approve');
    expect(prisma.utilisateur.updateMany).not.toHaveBeenCalled();
    expect(notifications.notifySafe).not.toHaveBeenCalled();
  });
});

describe('EntreprisesService - lecture', () => {
  it('listActives: seulement les actives, recherche par nom, pagination bornee', async () => {
    const { svc, prisma } = setup();
    const r = await svc.listActives(' acme ', 2, 5000);
    const args = prisma.entreprise.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      statut: 'active',
      nom: { contains: 'acme', mode: 'insensitive' },
    });
    expect(args.take).toBe(100);
    expect(args.select.emailContact).toBeUndefined();
    expect(r.meta.page).toBe(2);
  });

  it('getActive: une entreprise non active est introuvable', async () => {
    const { svc, prisma } = setup();
    prisma.entreprise.findFirst.mockResolvedValue(null);
    await expect(svc.getActive('e1')).rejects.toThrow(NotFoundException);
    expect(prisma.entreprise.findFirst.mock.calls[0][0].where).toEqual({
      id: 'e1',
      statut: 'active',
    });
  });

  it('adminList: statut invalide: 400', async () => {
    const { svc } = setup();
    await expect(svc.adminList('inconnu')).rejects.toThrow(BadRequestException);
  });
});