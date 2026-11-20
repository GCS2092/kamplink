// Stub pour les tests e2e : isomorphic-dompurify tire jsdom (ESM) non transformable par jest.
// La sanitization reelle est testee ailleurs ; ici on laisse passer le contenu.
const sanitize = (dirty) => (typeof dirty === 'string' ? dirty : '');
module.exports = { sanitize };
module.exports.default = { sanitize };
