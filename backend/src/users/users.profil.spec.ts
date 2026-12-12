import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { UsersService } from './users.service';

function setup() {
  const prisma: any = {
    profil: {
      findUnique: jest.fn(),
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'p1', ...data })),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'p1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    universite: { findUnique: jest.fn() },
    filiere: { findFirst: jest.fn() },
    verification: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'v1', statut: 'pending', soumisLe: new Date() }),
      update: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'v1', statut: 'pending', soumisLe: new Date(), ...data }),
      ),
      count: jest.fn().mockResolvedValue(0),
    },
    utilisateur: {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    listeEtudiant: { findUnique: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const notifications = { notifySafe: jest.fn() };
  const uploads = {
    ownsCarte: jest.fn().mockReturnValue(true),
    deleteQuietly: jest.fn().mockResolvedValue(undefined),
  };
  const svc = new UsersService(prisma, notifications as any, uploads as any);
  return { svc, prisma, notifications, uploads };
}

const profilOk = { universiteId: 'un1', nom: 'Diop', prenom: 'Awa' };
const dto: any = { numeroCarte: 'ab-12', photoCarteUrl: 'private:cartes/x.jpg' };

describe('UsersService.createProfile', () => {
  const p: any = { prenom: 'Awa', nom: 'Diop', niveau: 'L2', universiteId: 'un1', filiereId: 'f1' };

  it('profil deja existant: 409', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue({ id: 'p0' });
    await expect(svc.createProfile('u1', p)).rejects.toThrow(ConflictException);
    expect(prisma.profil.create).not.toHaveBeenCalled();
  });

  it('universite inconnue: 404', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    prisma.universite.findUnique.mockResolvedValue(null);
    await expect(svc.createProfile('u1', p)).rejects.toThrow(NotFoundException);
  });

  it('filiere d une autre universite: 404', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    prisma.universite.findUnique.mockResolvedValue({ id: 'un1' });
    prisma.filiere.findFirst.mockResolvedValue(null);
    await expect(svc.createProfile('u1', p)).rejects.toThrow(NotFoundException);
    expect(prisma.filiere.findFirst.mock.calls[0][0].where).toEqual({ id: 'f1', universiteId: 'un1' });
  });

  it('cree le profil', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    prisma.universite.findUnique.mockResolvedValue({ id: 'un1' });
    prisma.filiere.findFirst.mockResolvedValue({ id: 'f1' });
    await svc.createProfile('u1', p);
    expect(prisma.profil.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ utilisateurId: 'u1', prenom: 'Awa', niveau: 'L2' }),
    );
  });
});

describe('UsersService - lecture et mise a jour du profil', () => {
  it('getProfile: introuvable: 404', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    await expect(svc.getProfile('u1')).rejects.toThrow(NotFoundException);
  });

  it('profil public: ni telephone, ni email, ni utilisateur', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue({ prenom: 'Awa' });
    await svc.getPublicProfile('u1');
    const sel = prisma.profil.findUnique.mock.calls[0][0].select;
    expect(sel.utilisateur).toBeUndefined();
    expect(sel.photoCarteUrl).toBeUndefined();
    expect(sel.cvUrl).toBeUndefined();
    expect(sel.prenom).toBe(true);
  });

  it('getPublicProfile: introuvable: 404', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    await expect(svc.getPublicProfile('u1')).rejects.toThrow(NotFoundException);
  });

  it('updateProfile: filiere incompatible avec l universite: 400', async () => {
    const { svc, prisma } = setup();
    prisma.filiere.findFirst.mockResolvedValue(null);
    await expect(
      svc.updateProfile('u1', { universiteId: 'un1', filiereId: 'f9' } as any),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.profil.update).not.toHaveBeenCalled();
  });

  it('updateProfile: ne modifie que les champs fournis', async () => {
    const { svc, prisma } = setup();
    await svc.updateProfile('u1', { prenom: 'Fatou' } as any);
    expect(prisma.profil.update.mock.calls[0][0].data).toEqual({ prenom: 'Fatou' });
  });
});

describe('UsersService.submitVerification', () => {
  it('numero de carte trop court: 400', async () => {
    const { svc } = setup();
    await expect(
      svc.submitVerification('u1', { ...dto, numeroCarte: 'a-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('sans profil: 400', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(null);
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(BadRequestException);
  });

  it('deja verifie ou en attente: 409', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.verification.findUnique.mockResolvedValue({ statut: 'verified' });
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(ConflictException);
    prisma.verification.findUnique.mockResolvedValue({ statut: 'pending' });
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(ConflictException);
  });

  it('photo non televersee par cet utilisateur: 400', async () => {
    const { svc, prisma, uploads } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    uploads.ownsCarte.mockReturnValue(false);
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.verification.create).not.toHaveBeenCalled();
  });

  it('carte deja inscrite sur un autre compte: 409', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.utilisateur.findFirst.mockResolvedValue({ id: 'autre' });
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(ConflictException);
    expect(prisma.utilisateur.findFirst.mock.calls[0][0].where).toEqual({
      numeroCarte: 'AB12',
      id: { not: 'u1' },
    });
  });

  it('carte deja en attente chez un autre compte: 409', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.verification.findFirst.mockResolvedValue({ id: 'v9' });
    await expect(svc.submitVerification('u1', dto)).rejects.toThrow(ConflictException);
  });

  it('cree la demande et ne renvoie pas la correspondance avec la liste', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.listeEtudiant.findUnique.mockResolvedValue({ nom: 'DIOP', prenom: 'awa' });
    const r: any = await svc.submitVerification('u1', dto);
    const data = prisma.verification.create.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        utilisateurId: 'u1',
        numeroCarte: 'AB12',
        correspondanceListe: true,
        statut: 'pending',
      }),
    );
    expect(Object.keys(r).sort()).toEqual(['id', 'soumisLe', 'statut']);
  });

  it('nom different de la liste officielle: correspondance false', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.listeEtudiant.findUnique.mockResolvedValue({ nom: 'Ndiaye', prenom: 'Awa' });
    await svc.submitVerification('u1', dto);
    expect(prisma.verification.create.mock.calls[0][0].data.correspondanceListe).toBe(false);
  });

  it('apres un rejet, la meme demande est mise a jour (pas de doublon)', async () => {
    const { svc, prisma } = setup();
    prisma.profil.findUnique.mockResolvedValue(profilOk);
    prisma.verification.findUnique.mockResolvedValue({ statut: 'rejected' });
    await svc.submitVerification('u1', dto);
    expect(prisma.verification.create).not.toHaveBeenCalled();
    expect(prisma.verification.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ statut: 'pending', motifRejet: null, adminId: null }),
    );
  });
});

describe('UsersService.getVerificationStatus', () => {
  it('aucune demande: non_soumis', async () => {
    const { svc } = setup();
    expect(await svc.getVerificationStatus('u1')).toEqual({ statut: 'non_soumis' });
  });
});

describe('UsersService.approveVerification', () => {
  const verif = (extra: any = {}) => ({
    id: 'v1',
    utilisateurId: 'u1',
    statut: 'pending',
    numeroCarte: 'AB12',
    photoCarteUrl: 'private:cartes/x.jpg',
    correspondanceListe: true,
    ...extra,
  });

  it('introuvable: 404; deja traitee: 409', async () => {
    const { svc, prisma } = setup();
    prisma.verification.findUnique.mockResolvedValue(null);
    await expect(svc.approveVerification('v1', 'a1')).rejects.toThrow(NotFoundException);
    prisma.verification.findUnique.mockResolvedValue(verif({ statut: 'verified' }));
    await expect(svc.approveVerification('v1', 'a1')).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('approuve: profil verifie, carte inscrite sur le compte, trace, photo supprimee, etudiant notifie', async () => {
    const { svc, prisma, uploads, notifications } = setup();
    prisma.verification.findUnique.mockResolvedValue(verif());
    await svc.approveVerification('v1', 'a1');
    expect(prisma.profil.updateMany.mock.calls[0][0].data.statutVerification).toBe('verified');
    expect(prisma.utilisateur.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { numeroCarte: 'AB12' },
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe('APPROVE_VERIFICATION');
    expect(uploads.deleteQuietly).toHaveBeenCalledWith('private:cartes/x.jpg');
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u1', 'systeme', 'Compte vérifié', expect.any(String), { verificationId: 'v1' },
    );
  });

  it('sans numero de carte: aucune ecriture sur l utilisateur', async () => {
    const { svc, prisma } = setup();
    prisma.verification.findUnique.mockResolvedValue(verif({ numeroCarte: null }));
    await svc.approveVerification('v1', 'a1');
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });
});

describe('UsersService.rejectVerification', () => {
  it('deja traitee: 409', async () => {
    const { svc, prisma } = setup();
    prisma.verification.findUnique.mockResolvedValue({ id: 'v1', statut: 'rejected' });
    await expect(svc.rejectVerification('v1', 'a1', 'flou')).rejects.toThrow(ConflictException);
  });

  it('rejette: motif enregistre, photo supprimee, motif communique', async () => {
    const { svc, prisma, uploads, notifications } = setup();
    prisma.verification.findUnique.mockResolvedValue({
      id: 'v1', utilisateurId: 'u1', statut: 'pending', photoCarteUrl: 'private:cartes/x.jpg',
    });
    await svc.rejectVerification('v1', 'a1', 'Photo floue');
    expect(prisma.verification.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ statut: 'rejected', motifRejet: 'Photo floue', adminId: 'a1' }),
    );
    expect(prisma.profil.updateMany.mock.calls[0][0].data.statutVerification).toBe('rejected');
    expect(uploads.deleteQuietly).toHaveBeenCalledWith('private:cartes/x.jpg');
    expect(notifications.notifySafe.mock.calls[0][3]).toContain('Photo floue');
  });
});