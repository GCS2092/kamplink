import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminReferentielService } from './admin-referentiel.service';

function setup(univ: any = { id: 'un1' }, fil: any = { id: 'f1' }) {
  const prisma: any = {
    universite: {
      findUnique: jest.fn().mockResolvedValue(univ),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'un1', nom: 'UCAD' }),
      update: jest.fn().mockResolvedValue({ id: 'un1' }),
    },
    filiere: {
      findUnique: jest.fn().mockResolvedValue(fil),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'f1', nom: 'Droit' }),
      update: jest.fn().mockResolvedValue({ id: 'f1' }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return { svc: new AdminReferentielService(prisma), prisma };
}

describe('AdminReferentielService - universites', () => {
  it('cree avec nom nettoye et ecrit la trace', async () => {
    const { svc, prisma } = setup();
    await svc.createUniversite('a1', { nom: '  UCAD ', ville: ' Dakar ' });
    expect(prisma.universite.create).toHaveBeenCalledWith({ data: { nom: 'UCAD', ville: 'Dakar' } });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'CREATE_UNIVERSITE', utilisateurId: 'a1' }),
    });
  });

  it('modifier une universite inconnue: 404, rien ecrit', async () => {
    const { svc, prisma } = setup(null);
    await expect(svc.updateUniversite('a1', 'x', { nom: 'Z' })).rejects.toThrow(NotFoundException);
    expect(prisma.universite.update).not.toHaveBeenCalled();
  });

  it('modifier sans aucun champ: 400', async () => {
    const { svc } = setup();
    await expect(svc.updateUniversite('a1', 'un1', {})).rejects.toThrow(BadRequestException);
  });

  it('desactiver une universite ne supprime rien', async () => {
    const { svc, prisma } = setup();
    await svc.updateUniversite('a1', 'un1', { estActif: false });
    expect(prisma.universite.update).toHaveBeenCalledWith({ where: { id: 'un1' }, data: { estActif: false } });
  });
});

describe('AdminReferentielService - filieres', () => {
  it('creer une filiere dans une universite inconnue: 404', async () => {
    const { svc, prisma } = setup(null);
    await expect(svc.createFiliere('a1', 'x', { nom: 'Droit' })).rejects.toThrow(NotFoundException);
    expect(prisma.filiere.create).not.toHaveBeenCalled();
  });

  it('cree la filiere et ecrit la trace', async () => {
    const { svc, prisma } = setup();
    await svc.createFiliere('a1', 'un1', { nom: ' Droit ', code: 'DRT' });
    expect(prisma.filiere.create).toHaveBeenCalledWith({ data: { universiteId: 'un1', nom: 'Droit', code: 'DRT' } });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('desactiver une filiere inconnue: 404', async () => {
    const { svc } = setup({ id: 'un1' }, null);
    await expect(svc.updateFiliere('a1', 'x', { estActif: false })).rejects.toThrow(NotFoundException);
  });

  it('lister les filieres d une universite inconnue: 404', async () => {
    const { svc } = setup(null);
    await expect(svc.listFilieres('x')).rejects.toThrow(NotFoundException);
  });
});