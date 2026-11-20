// Stub @sentry/node pour les tests e2e (dependance optionnelle @opentelemetry/core absente)
module.exports = {
  init: () => {},
  captureException: () => {},
  captureMessage: () => {},
};
