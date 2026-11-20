# Backend CampusLink / Kamplink

API NestJS 11 + Prisma/PostgreSQL + Firebase Auth + Redis Upstash + Socket.IO.

- **API REST** : `/api/v1/...` — doc Swagger sur `/api/docs`
- **Chat temps réel** : WebSocket namespace `/chat`
- **Doc complète** : voir [`FONCTIONNEMENT.md`](./FONCTIONNEMENT.md)

## Démarrage

```bash
npm install
cp .env.example .env   # DATABASE_URL, Firebase, Upstash, FRONTEND_URL...
npm run prisma:migrate:dev && npm run prisma:generate
npm run start:dev
```

## Commandes utiles

| Commande | Rôle |
|----------|------|
| `npm run start:dev` | Serveur en watch |
| `npm test` | Tests unitaires (Jest) |
| `npm run test:e2e` | Tests e2e HTTP (providers mockés) |
| `npm run typecheck` | Vérification TypeScript |
| `npm run build` | Build production (`dist/`) |
| `npm run prisma:studio` | GUI base de données |
| `npm run lint` | ESLint |

## Variables d'environnement clés

`DATABASE_URL` · `FIREBASE_*` · `UPSTASH_REDIS_REST_*` · `FRONTEND_URL` ·
`TRUST_PROXY` (à `1` derrière un reverse proxy) · `UPLOAD_DIR` ·
`ENFORCE_VERIFICATION` · `SENTRY_DSN` · `PORT`

## Sécurité — résumé

4 guards en cascade sur chaque requête : rate-limit global → blocage IP →
auth Firebase + compte actif → rôle/vérification par route. Routes
publiques explicites via `@Public()` (`/auth/login`, `/health`,
catalogues universités). Détails dans `FONCTIONNEMENT.md`.
