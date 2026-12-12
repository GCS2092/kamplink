import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LIBELLES_TYPE } from '../documents/document-classifier';
import { DocumentDossiersService } from './document-dossiers.service';

function setup(folders: Record<string, any> = {}) {
  const prisma: any = {
    documentDossier: {
      findUnique: jest
        .fn()
        .mockImplementation(({ where }: any) => Promise.resolve(folders[where.id] ?? null)),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve({ id: 'new', ...data })),
      update: jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve({ id: 'x', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    document: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
  };
  const canalAccess = {
    assertCanAccess: jest.fn().mockResolvedValue(undefined),
    assertCanModerate: jest.fn().mockResolvedValue(undefined),
  };
  const svc = new DocumentDossiersService(prisma, canalAccess as any);
  return { svc, prisma, canalAccess };
}

const user = { id: 'u1', role: 'student' };
const f = (id: string, parentId: string | null, extra: any = {}) => ({
  id,
  nom: id,
  parentId,
  canalId: null,
  proprietaireId: 'u1',
  ...extra,
});

describe('DocumentDossiersService.list', () => {
  it('dossiers personnels: ceux du proprietaire seulement', async () => {
    const { svc, prisma } = setup();
    await svc.list(user);
    expect(prisma.documentDossier.findMany.mock.calls[0][0].where).toEqual({
      canalId: null,
      proprietaireId: 'u1',
    });
  });

  it('dossiers de canal: acces au canal exige', async () => {
    const { svc, prisma, canalAccess } = setup();
    canalAccess.assertCanAccess.mockRejectedValue(new ForbiddenException());
    await expect(svc.list(user, 'c1')).rejects.toThrow(ForbiddenException);
    expect(prisma.documentDossier.findMany).not.toHaveBeenCalled();
  });
});

describe('DocumentDossiersService.create', () => {
  it('nom vide: 400', async () => {
    const { svc } = setup();
    await expect(svc.create(user, { nom: '   ' } as any)).rejects.toThrow(BadRequestException);
  });

  it('cree un dossier personnel a la racine', async () => {
    const { svc, prisma } = setup();
    await svc.create(user, { nom: ' Cours ' } as any);
    expect(prisma.documentDossier.create).toHaveBeenCalledWith({
      data: { nom: 'Cours', parentId: null, canalId: null, proprietaireId: 'u1' },
    });
  });

  it('doublon de nom au meme endroit: 409', async () => {
    const { svc, prisma } = setup();
    prisma.documentDossier.findFirst.mockResolvedValue({ id: 'autre' });
    await expect(svc.create(user, { nom: 'Cours' } as any)).rejects.toThrow(ConflictException);
    expect(prisma.documentDossier.create).not.toHaveBeenCalled();
  });

  it('dossier de canal: droit de moderer exige', async () => {
    const { svc, canalAccess } = setup();
    canalAccess.assertCanModerate.mockRejectedValue(new ForbiddenException());
    await expect(svc.create(user, { nom: 'A', canalId: 'c1' } as any)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('parent inconnu: 404', async () => {
    const { svc } = setup();
    await expect(svc.create(user, { nom: 'A', parentId: 'nope' } as any)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('parent d un autre utilisateur: introuvable', async () => {
    const { svc } = setup({ p: f('p', null, { proprietaireId: 'autre' }) });
    await expect(svc.create(user, { nom: 'A', parentId: 'p' } as any)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('canal different de celui du parent: 400', async () => {
    const { svc } = setup({ p: f('p', null, { canalId: 'c1' }) });
    await expect(
      svc.create(user, { nom: 'A', parentId: 'p', canalId: 'c2' } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('profondeur maximale (5 niveaux): 400', async () => {
    const { svc, prisma } = setup({
      d1: f('d1', null),
      d2: f('d2', 'd1'),
      d3: f('d3', 'd2'),
      d4: f('d4', 'd3'),
      d5: f('d5', 'd4'),
    });
    await expect(svc.create(user, { nom: 'A', parentId: 'd5' } as any)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.documentDossier.create).not.toHaveBeenCalled();
  });

  it('sous un parent peu profond: cree', async () => {
    const { svc, prisma } = setup({ d1: f('d1', null), d2: f('d2', 'd1') });
    await svc.create(user, { nom: 'A', parentId: 'd2' } as any);
    expect(prisma.documentDossier.create.mock.calls[0][0].data.parentId).toBe('d2');
  });
});

describe('DocumentDossiersService.update', () => {
  it('dossier inconnu: 404', async () => {
    const { svc } = setup();
    await expect(svc.update(user, 'x', { nom: 'A' } as any)).rejects.toThrow(NotFoundException);
  });

  it('dossier d un autre utilisateur: 404', async () => {
    const { svc } = setup({ a: f('a', null, { proprietaireId: 'autre' }) });
    await expect(svc.update(user, 'a', { nom: 'A' } as any)).rejects.toThrow(NotFoundException);
  });

  it('renomme', async () => {
    const { svc, prisma } = setup({ a: f('a', null) });
    await svc.update(user, 'a', { nom: ' Neuf ' } as any);
    expect(prisma.documentDossier.update).toHaveBeenCalledWith({
      where: { id: 'a' },
      data: { nom: 'Neuf' },
    });
  });

  it('nom vide: 400', async () => {
    const { svc } = setup({ a: f('a', null) });
    await expect(svc.update(user, 'a', { nom: '  ' } as any)).rejects.toThrow(BadRequestException);
  });

  it('un dossier ne devient pas son propre parent', async () => {
    const { svc } = setup({ a: f('a', null) });
    await expect(svc.update(user, 'a', { parentId: 'a' } as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('anti-cycle: pas de deplacement dans un descendant', async () => {
    const { svc, prisma } = setup({
      a: f('a', null),
      b: f('b', 'a'),
      c: f('c', 'b'),
    });
    await expect(svc.update(user, 'a', { parentId: 'c' } as any)).rejects.toThrow(
      /cycle/,
    );
    expect(prisma.documentDossier.update).not.toHaveBeenCalled();
  });

  it('retour a la racine: parentId null', async () => {
    const { svc, prisma } = setup({ a: f('a', 'p'), p: f('p', null) });
    await svc.update(user, 'a', { parentId: null } as any);
    expect(prisma.documentDossier.update.mock.calls[0][0].data.parentId).toBeNull();
  });

  it('doublon apres renommage: 409', async () => {
    const { svc, prisma } = setup({ a: f('a', null) });
    prisma.documentDossier.findFirst.mockResolvedValue({ id: 'autre' });
    await expect(svc.update(user, 'a', { nom: 'Pris' } as any)).rejects.toThrow(ConflictException);
  });
});

describe('DocumentDossiersService.remove', () => {
  it('le contenu remonte d un niveau puis le dossier est supprime', async () => {
    const { svc, prisma } = setup({ a: f('a', 'p'), p: f('p', null) });
    const r = await svc.remove(user, 'a');
    expect(prisma.document.updateMany).toHaveBeenCalledWith({
      where: { dossierId: 'a' },
      data: { dossierId: 'p' },
    });
    expect(prisma.documentDossier.updateMany).toHaveBeenCalledWith({
      where: { parentId: 'a' },
      data: { parentId: 'p' },
    });
    expect(prisma.documentDossier.delete).toHaveBeenCalledWith({ where: { id: 'a' } });
    expect(r.message).toMatch(/conserv/);
  });

  it('dossier d un autre: 404, rien supprime', async () => {
    const { svc, prisma } = setup({ a: f('a', null, { proprietaireId: 'autre' }) });
    await expect(svc.remove(user, 'a')).rejects.toThrow(NotFoundException);
    expect(prisma.documentDossier.delete).not.toHaveBeenCalled();
  });
});

describe('DocumentDossiersService - dossiers par type et tri automatique', () => {
  it('ensureTypeFolder: reutilise le dossier existant', async () => {
    const { svc, prisma } = setup();
    prisma.documentDossier.findFirst.mockResolvedValue({ id: 'existant' });
    expect(await svc.ensureTypeFolder({ canalId: null, userId: 'u1' }, 'autre')).toBe('existant');
    expect(prisma.documentDossier.create).not.toHaveBeenCalled();
  });

  it('ensureTypeFolder: cree le dossier nomme d apres le type', async () => {
    const { svc, prisma } = setup();
    await svc.ensureTypeFolder({ canalId: null, userId: 'u1' }, 'autre');
    expect(prisma.documentDossier.create).toHaveBeenCalledWith({
      data: { nom: LIBELLES_TYPE.autre, canalId: null, proprietaireId: 'u1' },
    });
  });

  it('autoClasser (personnel): ne prend que ses propres documents sans dossier', async () => {
    const { svc, prisma } = setup();
    await svc.autoClasser(user);
    expect(prisma.document.findMany.mock.calls[0][0].where).toEqual({
      deletedAt: null,
      dossierId: null,
      canalId: null,
      uploaderId: 'u1',
    });
  });

  it('autoClasser (canal): droit de moderer exige', async () => {
    const { svc, prisma, canalAccess } = setup();
    canalAccess.assertCanModerate.mockRejectedValue(new ForbiddenException());
    await expect(svc.autoClasser(user, 'c1')).rejects.toThrow(ForbiddenException);
    expect(prisma.document.findMany).not.toHaveBeenCalled();
  });

  it('autoClasser: range les documents par type et compte les deplacements', async () => {
    const { svc, prisma } = setup();
    prisma.document.findMany.mockResolvedValue([
      { id: '1', titre: 'a', typeFichier: 'cours' },
      { id: '2', titre: 'b', typeFichier: 'cours' },
    ]);
    prisma.documentDossier.findFirst.mockResolvedValue({ id: 'f1' });
    prisma.document.updateMany.mockResolvedValue({ count: 2 });
    const r = await svc.autoClasser(user);
    expect(prisma.document.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['1', '2'] } },
      data: { dossierId: 'f1', typeFichier: 'cours' },
    });
    expect(r).toEqual({ deplaces: 2, dossiers: 1 });
  });
});