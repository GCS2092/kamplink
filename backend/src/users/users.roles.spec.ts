import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UsersService } from './users.service';

function setup(targetRole: string | null) {
  const prisma: any = {
    utilisateur: {
      findUnique: jest
        .fn()
        .mockResolvedValue(targetRole ? { id: 't1', role: targetRole } : null),
      update: jest.fn().mockResolvedValue({ id: 't1' }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const svc = new UsersService(prisma, {} as any, {} as any);
  return { svc, prisma };
}

const student = { id: 's1', role: 'student' };
const admin = { id: 'a1', role: 'admin' };
const superadmin = { id: 'sa1', role: 'superadmin' };

describe('UsersService.banUser (hierarchie)', () => {
  it('un admin bannit un etudiant et la trace est ecrite', async () => {
    const { svc, prisma } = setup('student');
    await svc.banUser('t1', admin, 'spam');
    expect(prisma.utilisateur.update).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('un admin ne peut pas bannir un autre admin', async () => {
    const { svc, prisma } = setup('admin');
    await expect(svc.banUser('t1', admin, 'x')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('un admin ne peut pas bannir un superadmin', async () => {
    const { svc } = setup('superadmin');
    await expect(svc.banUser('t1', admin, 'x')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un superadmin peut bannir un admin', async () => {
    const { svc, prisma } = setup('admin');
    await svc.banUser('t1', superadmin, 'abus');
    expect(prisma.utilisateur.update).toHaveBeenCalled();
  });

  it('on ne se bannit pas soi-meme', async () => {
    const { svc } = setup('student');
    await expect(svc.banUser('a1', admin, 'x')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('utilisateur inconnu: introuvable', async () => {
    const { svc } = setup(null);
    await expect(svc.banUser('t1', admin, 'x')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('un etudiant ne peut pas bannir un admin', async () => {
    const { svc } = setup('admin');
    await expect(svc.banUser('t1', student, 'x')).rejects.toThrow(
      ForbiddenException,
    );
  });
});

describe('UsersService.unbanUser (hierarchie)', () => {
  it('un admin ne peut pas debannir un admin', async () => {
    const { svc } = setup('admin');
    await expect(svc.unbanUser('t1', admin)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un admin debannit un etudiant', async () => {
    const { svc, prisma } = setup('student');
    await svc.unbanUser('t1', admin);
    expect(prisma.utilisateur.update).toHaveBeenCalled();
  });
});

describe('UsersService.setRole', () => {
  it('refuse de modifier son propre role', async () => {
    const { svc } = setup('student');
    await expect(svc.setRole('sa1', 'admin', superadmin)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('utilisateur inconnu: introuvable', async () => {
    const { svc } = setup(null);
    await expect(svc.setRole('t1', 'admin', superadmin)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('attribue le role et ecrit la trace SET_ROLE', async () => {
    const { svc, prisma } = setup('student');
    await svc.setRole('t1', 'delegate', superadmin);
    expect(prisma.utilisateur.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { role: 'delegate' } }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SET_ROLE' }),
      }),
    );
  });
});

describe('UsersService - protection des superadmins', () => {
  it('un superadmin ne peut pas bannir un autre superadmin', async () => {
    const { svc, prisma } = setup('superadmin');
    await expect(svc.banUser('t1', superadmin, 'x')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('un superadmin ne peut pas debannir un autre superadmin', async () => {
    const { svc, prisma } = setup('superadmin');
    await expect(svc.unbanUser('t1', superadmin)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('setRole refuse de modifier le role d un superadmin', async () => {
    const { svc, prisma } = setup('superadmin');
    await expect(svc.setRole('t1', 'student', superadmin)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });
});

describe('UsersService.getPendingVerifications (pagination)', () => {
  it('pagine et n expose ni telephone, ni email, ni firebaseUid', async () => {
    const prisma: any = {
      verification: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(25),
      },
    };
    const svc = new UsersService(prisma, {} as any, {} as any);
    const r = await svc.getPendingVerifications(2, 10);
    const args = prisma.verification.findMany.mock.calls[0][0];
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    const sel = args.include.utilisateur.select;
    expect(sel.telephone).toBeUndefined();
    expect(sel.email).toBeUndefined();
    expect(sel.firebaseUid).toBeUndefined();
    expect(r.meta).toEqual({ total: 25, page: 2, limit: 10, totalPages: 3 });
  });
});
