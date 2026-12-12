jest.mock('isomorphic-dompurify', () => ({
  __esModule: true,
  default: {
    sanitize: jest.fn((s: string, cfg: any) => (cfg.ALLOWED_TAGS.length > 0 ? 'H:' : 'P:') + s),
  },
}));

import DOMPurify from 'isomorphic-dompurify';
import { SanitizationService } from './sanitization.service';

const svc = () => new SanitizationService();

beforeEach(() => (DOMPurify.sanitize as unknown as jest.Mock).mockClear());

describe('SanitizationService', () => {
  it('chaine vide: renvoie vide sans appeler DOMPurify', () => {
    expect(svc().sanitizeHtml('')).toBe('');
    expect(svc().sanitizePlainText('')).toBe('');
    expect(DOMPurify.sanitize).not.toHaveBeenCalled();
  });

  it('sanitizeHtml: seules quelques balises et les attributs href et title sont autorises', () => {
    svc().sanitizeHtml('<b>x</b>');
    const cfg = (DOMPurify.sanitize as unknown as jest.Mock).mock.calls[0][1];
    expect(cfg.ALLOWED_TAGS).toEqual(expect.arrayContaining(['b', 'i', 'a', 'p', 'ul']));
    expect(cfg.ALLOWED_TAGS).not.toContain('script');
    expect(cfg.ALLOWED_TAGS).not.toContain('img');
    expect(cfg.ALLOWED_ATTR).toEqual(['href', 'title']);
  });

  it('sanitizePlainText: aucune balise, aucun attribut', () => {
    svc().sanitizePlainText('<b>x</b>');
    const cfg = (DOMPurify.sanitize as unknown as jest.Mock).mock.calls[0][1];
    expect(cfg).toEqual({ ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
  });

  it('sanitizeObject: champs de contenu en HTML limite, les autres en texte brut', () => {
    const r = svc().sanitizeObject({
      contenu: 'a',
      description: 'b',
      titre: 'c',
      nomMessage: 'd',
    });
    expect(r).toEqual({ contenu: 'H:a', description: 'H:b', titre: 'P:c', nomMessage: 'H:d' });
  });

  it('sanitizeObject: objets imbriques, tableaux, valeurs non textuelles', () => {
    const r = svc().sanitizeObject({
      n: 5,
      ok: true,
      vide: null,
      liste: ['x', { titre: 'y' }, 3],
      sous: { titre: 'z', contenu: 'w' },
    });
    expect(r).toEqual({
      n: 5,
      ok: true,
      vide: null,
      liste: ['P:x', { titre: 'P:y' }, 3],
      sous: { titre: 'P:z', contenu: 'H:w' },
    });
  });
});