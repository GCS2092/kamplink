import { DocumentsService } from './documents.service';

describe('DocumentsService.getDocumentById', () => {
  it('ne compte pas de telechargement en consultant la fiche', async () => {
    const prisma: any = {
      document: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'd1',
          deletedAt: null,
          uploaderId: 'u2',
          estMasque: false,
          estPublic: true,
          canalId: null,
          accessScope: 'public',
        }),
        update: jest.fn(),
      },
      profil: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new DocumentsService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const doc = await svc.getDocumentById({ id: 'u1', role: 'student' } as any, 'd1');

    expect(doc.id).toBe('d1');
    expect(prisma.document.update).not.toHaveBeenCalled();
  });
});