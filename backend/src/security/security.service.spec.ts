import { ForbiddenException } from '@nestjs/common';
import { SecurityService } from './security.service';

function setup(previous: number | null) {
  const prisma: any = {
    tentativeConnexion: {
      findFirst: jest.fn().mockResolvedValue(previous === null ? null : { nbEchecs: previous }),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn(),
    },
  };
  return { svc: new SecurityService(prisma), prisma };
}

describe('SecurityService.recordLoginAttempt (echecs)', () => {
  it('3 echecs ne bloquent plus (IP partagee par plusieurs etudiants)', async () => {
    const { svc, prisma } = setup(2);
    await svc.recordLoginAttempt('ip:1.1.1.1', '1.1.1.1', 'ua', false);
    expect(prisma.tentativeConnexion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ statut: 'echoue', nbEchecs: 3 }),
    });
  });

  it('bloque au 20e echec', async () => {
    const { svc, prisma } = setup(19);
    await expect(
      svc.recordLoginAttempt('ip:1.1.1.1', '1.1.1.1', 'ua', false),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.tentativeConnexion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ statut: 'bloque' }),
    });
  });

  it('ne compte que les echecs recents (fenetre = duree du blocage)', async () => {
    const { svc, prisma } = setup(null);
    await svc.recordLoginAttempt('ip:1.1.1.1', '1.1.1.1', 'ua', false);
    const gte: Date = prisma.tentativeConnexion.findFirst.mock.calls[0][0].where.updatedAt.gte;
    expect(Date.now() - gte.getTime()).toBeLessThan(16 * 60 * 1000);
  });
});