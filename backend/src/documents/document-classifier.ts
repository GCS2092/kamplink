export type TypeFichier = 'cours' | 'exam' | 'resume' | 'exercice' | 'autre';

export const LIBELLES_TYPE: Record<string, string> = {
  cours: 'Cours',
  exam: 'Examens',
  resume: 'Résumés',
  exercice: 'Exercices',
  autre: 'Divers',
};

// minuscules, sans accents, mots separes par un espace
export function normaliser(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Regles sur le nom: la premiere qui correspond l'emporte
const REGLES: [TypeFichier, RegExp][] = [
  [
    'exam',
    /\b(exam|examen|examens|partiel|rattrapage|ds|devoir surveille|controle|epreuve|annale|annales)\b/,
  ],
  [
    'exercice',
    /\b(td|tp|exercice|exercices|exo|exos|serie|series|correction|corrige|corriges)\b/,
  ],
  ['resume', /\b(resume|resumes|fiche|fiches|synthese|memo|formulaire)\b/],
  [
    'cours',
    /\b(cours|chapitre|chap|cm|polycopie|poly|support|slides|presentation)\b/,
  ],
];

export function classerType(nom: string): TypeFichier {
  const n = normaliser(nom);
  for (const [type, rx] of REGLES) if (rx.test(n)) return type;
  return 'autre';
}

export function suggererTitre(nomOriginal: string): string {
  const base = (nomOriginal || '')
    .replace(/\.[A-Za-z0-9]{2,5}$/, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Document';
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 150);
}

type Cat = {
  id: string;
  nom: string;
  subcategories: { id: string; nom: string }[];
};

// Retrouve une categorie ou sous-categorie dont le nom apparait dans le nom du fichier
export function suggererCategorie(
  nom: string,
  categories: Cat[],
): { categoryId?: string; subcategoryId?: string } {
  const n = ` ${normaliser(nom)} `;
  const contient = (x: string) => {
    const c = normaliser(x);
    return c.length >= 3 && n.includes(` ${c} `);
  };
  for (const cat of categories) {
    for (const sub of cat.subcategories) {
      if (contient(sub.nom))
        return { categoryId: cat.id, subcategoryId: sub.id };
    }
  }
  for (const cat of categories) {
    if (contient(cat.nom)) return { categoryId: cat.id };
  }
  return {};
}
