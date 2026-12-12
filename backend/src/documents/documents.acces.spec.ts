import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MODERATOR_ROLES } from '../common/services/canal-access.service';
import { DocumentsService } from './documents.service';

function setup() {
  const prisma: any = {
    document: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve({ id: 'd1', ...data })),
      update: jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve({ id: 'd1', ...data })),
    },
    profil: {
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    filiere: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const canalAccess = {
    assertCanAccess: jest.fn().mockResolvedValue(undefined),
    assertCanModerate: jest.fn().mockResolvedValue(undefined),
    canModerate: jest.fn().mockResolvedValue(false),
  };
  const notifications = { notifySafe: jest.fn() };
  const uploads = {
    ownsDocument: jest.fn().mockReturnValue(true),
    info: jest
      .fn()
      .mockResolvedValue({ mimeType: 'application/pdf', tailleOctets: 1234 }),
    readDocument: jest
      .fn()
      .mockResolvedValue({ buffer: Buffer.from('x'), mime: 'application/pdf', ext: 'pdf' }),
  };
  const svc = new DocumentsService(
    prisma,
    canalAccess as any,
    notifications as any,
    uploads as any,
    {} as any,
  );
  return { svc, prisma, canalAccess, notifications, uploads };
}

const student = { id: 'u1', role: 'student' };
const mod = { id: 'm1', role: MODERATOR_ROLES[0] };

function doc(extra: any = {}) {
  return {
    id: 'd1',
    titre: 'Cours/Maths',
    deletedAt: null,
    uploaderId: 'u2',
    estMasque: false,
    estPublic: true,
    canalId: null,
    accessScope: 'public',
    allowedNiveaux: [],
    allowedFiliereIds: [],
    urlFichier: 'private:x',
    ...extra,
  };
}

describe('DocumentsService.getDocumentById (acces)', () => {
  it('supprime ou inconnu: 404', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ deletedAt: new Date() }));
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(NotFoundException);
  });

  it('masque ou prive: introuvable pour un tiers, visible pour l auteur et un moderateur', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ estMasque: true }));
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(NotFoundException);
    expect((await svc.getDocumentById({ id: 'u2', role: 'student' }, 'd1')).id).toBe('d1');
    expect((await svc.getDocumentById(mod, 'd1')).id).toBe('d1');

    prisma.document.findUnique.mockResolvedValue(doc({ estPublic: false }));
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(NotFoundException);
  });

  it('un document de canal exige l acces au canal', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ canalId: 'c1' }));
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(ForbiddenException);
  });

  it('acces restreint par niveau: L2 oui, L3 non', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(
      doc({ accessScope: 'restricted', allowedNiveaux: ['L2'] }),
    );
    prisma.profil.findUnique.mockResolvedValue({ niveau: 'L3', filiereId: null });
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(NotFoundException);
    prisma.profil.findUnique.mockResolvedValue({ niveau: 'L2', filiereId: null });
    expect((await svc.getDocumentById(student, 'd1')).id).toBe('d1');
  });

  it('acces restreint par filiere: il faut la bonne filiere', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(
      doc({ accessScope: 'restricted', allowedFiliereIds: ['f1'] }),
    );
    prisma.profil.findUnique.mockResolvedValue({ niveau: 'L2', filiereId: 'f2' });
    await expect(svc.getDocumentById(student, 'd1')).rejects.toThrow(NotFoundException);
    prisma.profil.findUnique.mockResolvedValue({ niveau: 'L2', filiereId: 'f1' });
    expect((await svc.getDocumentById(student, 'd1')).id).toBe('d1');
  });

  it('un moderateur voit un document restreint sans profil', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(
      doc({ accessScope: 'restricted', allowedNiveaux: ['M2'] }),
    );
    expect((await svc.getDocumentById(mod, 'd1')).id).toBe('d1');
    expect(prisma.profil.findUnique).not.toHaveBeenCalled();
  });
});

describe('DocumentsService.telecharger', () => {
  it('un tiers compte un telechargement, pas l auteur', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc());
    const r = await svc.telecharger(student, 'd1');
    expect(prisma.document.update).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: { nbTelechargements: { increment: 1 } },
    });
    expect(r.nom).toBe('Cours_Maths.pdf');

    prisma.document.update.mockClear();
    await svc.telecharger({ id: 'u2', role: 'student' }, 'd1');
    expect(prisma.document.update).not.toHaveBeenCalled();
  });

  it('un document masque n est pas telechargeable par un tiers', async () => {
    const { svc, prisma, uploads } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ estMasque: true }));
    await expect(svc.telecharger(student, 'd1')).rejects.toThrow(NotFoundException);
    expect(uploads.readDocument).not.toHaveBeenCalled();
  });
});

describe('DocumentsService.createDocument', () => {
  const dto: any = { titre: 'Cours', fichier: 'private:x' };

  it('fichier non televerse par cet utilisateur: 400', async () => {
    const { svc, uploads } = setup();
    uploads.ownsDocument.mockReturnValue(false);
    await expect(svc.createDocument(student, dto)).rejects.toThrow(BadRequestException);
  });

  it('fichier deja rattache a un document: 409', async () => {
    const { svc, prisma } = setup();
    prisma.document.findFirst.mockResolvedValue({ id: 'autre' });
    await expect(svc.createDocument(student, dto)).rejects.toThrow(ConflictException);
    expect(prisma.document.create).not.toHaveBeenCalled();
  });

  it('un document de canal exige l acces au canal', async () => {
    const { svc, canalAccess } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(
      svc.createDocument(student, { ...dto, canalId: 'c1' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('acces restreint sans niveau ni filiere: 400', async () => {
    const { svc } = setup();
    await expect(
      svc.createDocument(student, { ...dto, accessScope: 'restricted' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('niveaux fournis sans accessScope restricted: 400', async () => {
    const { svc } = setup();
    await expect(
      svc.createDocument(student, { ...dto, allowedNiveaux: ['L2'] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('filiere inconnue: 400', async () => {
    const { svc, prisma } = setup();
    prisma.filiere.count.mockResolvedValue(0);
    await expect(
      svc.createDocument(student, {
        ...dto,
        accessScope: 'restricted',
        allowedFiliereIds: ['f1'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('cree le document public et ajoute un point de reputation', async () => {
    const { svc, prisma } = setup();
    await svc.createDocument(student, dto);
    const data = prisma.document.create.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        uploaderId: 'u1',
        urlFichier: 'private:x',
        accessScope: 'public',
        mimeType: 'application/pdf',
        tailleOctets: 1234,
      }),
    );
    expect(prisma.profil.updateMany).toHaveBeenCalledWith({
      where: { utilisateurId: 'u1' },
      data: { scoreReputation: { increment: 1 } },
    });
  });
});

describe('DocumentsService - modification et moderation', () => {
  it('seul l auteur modifie ou supprime son document', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc());
    await expect(svc.updateDocument('u1', 'd1', { titre: 'X' } as any)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.deleteDocument('u1', 'd1')).rejects.toThrow(ForbiddenException);
    expect(prisma.document.update).not.toHaveBeenCalled();
  });

  it('suppression par l auteur: suppression logique', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc());
    await svc.deleteDocument('u2', 'd1');
    expect(prisma.document.update.mock.calls[0][0].data.deletedAt).toBeInstanceOf(Date);
  });

  it('masquer: controle le droit de moderer, masque et previent l auteur', async () => {
    const { svc, prisma, canalAccess, notifications } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ canalId: 'c1' }));
    await svc.hideDocument(mod, 'd1');
    expect(canalAccess.assertCanModerate).toHaveBeenCalledWith(mod, 'c1');
    expect(prisma.document.update).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: { estMasque: true },
    });
    expect(notifications.notifySafe).toHaveBeenCalledWith(
      'u2',
      'moderation',
      'Document masqué',
      expect.any(String),
      { documentId: 'd1' },
    );
  });

  it('masquer sans droit: rien n est ecrit', async () => {
    const { svc, prisma, canalAccess } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ canalId: 'c1' }));
    canalAccess.assertCanModerate.mockRejectedValue(new ForbiddenException());
    await expect(svc.hideDocument(student, 'd1')).rejects.toThrow(ForbiddenException);
    expect(prisma.document.update).not.toHaveBeenCalled();
  });

  it('demasquer: estMasque repasse a false', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc({ estMasque: true }));
    await svc.unhideDocument(mod, 'd1');
    expect(prisma.document.update.mock.calls[0][0].data).toEqual({ estMasque: false });
  });

  it('deplacer: ni auteur ni moderateur de canal: refuse', async () => {
    const { svc, prisma } = setup();
    prisma.document.findUnique.mockResolvedValue(doc());
    await expect(svc.deplacerDocument(student, 'd1', null)).rejects.toThrow(
      ForbiddenException,
    );
  });
});