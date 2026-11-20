# Fonctionnement du backend CampusLink/Kamplink

Document de synthèse : comment le backend est organisé, comment les requêtes
circulent, et comment les différentes briques techniques s'articulent.

---

## 1. Vue d'ensemble (partie non technique)

Le backend est l'**API centrale** de l'application Kamplink (réseau social
étudiant). Il expose des endpoints HTTP (`/api/v1/...`) consommés par le
frontend web/mobile, et un canal temps réel (chat) via WebSocket.

Il s'appuie sur **5 briques externes** :

| Brique | Rôle | Alternative si indisponible |
|--------|------|----------------------------|
| **PostgreSQL** (via Prisma) | Base de données principale (comptes, messages, opportunités, votes...) | Bloquant — l'app a besoin de la DB |
| **Firebase Auth** | Authentification des utilisateurs (téléphone + OTP) | Bloquant — pas de token = pas d'accès |
| **Redis Upstash** | Rate-limit fin (compteurs, blocages temporaires) | **Fail-open** : si Redis tombe, les requêtes passent (disponibilité > sécurité temporaire) |
| **Stockage local** (`UPLOAD_DIR`) | Fichiers uploadés (images, PDF, documents) | — |
| **Sentry** | Monitoring des erreurs 5xx | Silencieux si non configuré |

### Le parcours d'une requête, en 30 secondes

1. Le client appelle `https://api.../api/v1/xxx` avec un header
   `Authorization: Bearer <token Firebase>`.
2. Le backend vérifie dans l'ordre : **rate-limit** → **IP bloquée ?** →
   **token valide + compte actif ?** → **rôle suffisant ?** (si la route
   l'exige) → **règles métier** dans le service.
3. La réponse est enveloppée automatiquement dans `{ success, data }`.

### Les 4 "verrous" de sécurité (dans l'ordre d'exécution)

| # | Verrou | Ce qu'il fait |
|---|--------|---------------|
| 1 | `HttpThrottlerGuard` | Limite globale : ~100 req/min par IP |
| 2 | `IpBlockerGuard` | Rejette les IPs bloquées en base (`ips_bloquées`) — alimentée automatiquement après 10 dépassements de rate-limit |
| 3 | `AuthGuard` (global) | Vérifie le token Firebase + que le compte existe, n'est ni banni, désactivé, ni supprimé. Sauf routes `@Public()` |
| 4 | `RolesGuard` / `VerifiedGuard` | Par route : rôle requis (`admin`, `superadmin`...) ou compte vérifié |

---

## 2. Architecture technique

### Stack

- **NestJS 11** (TypeScript) — framework backend modulaire
- **Prisma 6** — ORM vers **PostgreSQL**
- **Firebase Admin SDK** — vérification des tokens JWT
- **Upstash Redis** (API REST) — rate-limit et compteurs
- **Socket.IO** — chat temps réel (namespace `/chat`)
- **Helmet + CORS + class-validator + DOMPurify** — durcissement HTTP
- **Sentry** — reporting d'erreurs
- **Swagger** — doc interactive sur `/api/docs`

### Structure des modules (`src/`)

```
src/
├── app.module.ts          # Colle tous les modules + guards globaux
├── app-setup.ts           # Config HTTP partagée (prod + tests e2e)
├── main.ts                # Point d'entrée : listen sur PORT
│
├── auth/                  # Login OTP Firebase, guards, décorateurs @Roles/@Public
├── users/                 # Profils, vérification étudiants, ban/unban admin
├── espaces/               # Espaces/communautés
├── canaux/                # Canaux de discussion dans les espaces
├── messages/              # Messages, votes, réputation
├── chat/                  # Gateway WebSocket temps réel
├── documents/             # Documents partagés
├── document-dossiers/     # Dossiers de documents
├── document-categories/   # Catégories
├── opportunites/          # Offres de stage/emploi, tags, vues
├── candidatures/          # Candidatures aux opportunités
├── entreprises/           # Entreprises partenaires
├── favoris/               # favoris
├── notifications/         # Notifications in-app
├── signalements/          # Signalements / modération
├── liste-etudiants/       # Listes étudiantes
├── reactions/             # Réactions
├── uploads/               # Upload/download sécurisé de fichiers
├── security/              # Blocage IP, tentatives de connexion, tokens reset
├── redis/                 # RedisService + RedisThrottlerGuard (rate-limit fin)
├── firebase/              # FirebaseService (verifyToken, auth admin)
├── prisma/                # PrismaService (client DB global)
├── health/                # GET /health (public, monitoring)
└── common/                # Guards, filtres, intercepteurs, décorateurs, services partagés
```

### Architecture globale

```mermaid
flowchart LR
    subgraph Clients
        WEB[Frontend Web]
        MOB[Mobile]
    end

    subgraph Backend["Backend NestJS (/api/v1)"]
        GW[Helmet + CORS]
        VP[ValidationPipe + DTOs]
        G1[HttpThrottlerGuard]
        G2[IpBlockerGuard]
        G3[AuthGuard @Public]
        G4[RolesGuard / VerifiedGuard]
        CTRL[Controllers]
        SVC[Services metier]
        INT[Intercepteurs + Filtres]
        WS[ChatGateway /chat Socket.IO]
    end

    subgraph Data
        PG[(PostgreSQL<br/>Prisma)]
        RD[(Redis Upstash<br/>rate-limit)]
        FS[(Uploads locaux<br/>UPLOAD_DIR)]
        FB[Firebase Auth<br/>JWT]
        SE[Sentry]
    end

    WEB --> GW
    MOB --> GW
    GW --> VP --> G1 --> G2 --> G3 --> G4 --> CTRL --> SVC
    SVC --> PG
    G1 -.-> RD
    G2 --> PG
    G3 --> FB
    G3 --> PG
    WS --> FB
    WS --> PG
    CTRL --> FS
    INT --> SE
```

### Cycle de vie d'une requête HTTP

```
Client ──HTTP──> [helmet/CORS] ──> [ValidationPipe] ──> Guards ──> Controller ──> Service ──> Prisma ──> PostgreSQL
                     │                  │                │            │            │
                     └─ entêtes sécu    └─ DTO validés  └─ 4 verrous └─ routage   └─ métier  └─ SQL
                                                                                │
                                              [AllExceptionsFilter] <───────────┘
                                              [LoggingInterceptor]   (logs + Sentry si 5xx)
                                              [ResponseTransform]   ({ success, data })
```

Points clés :

- **`app-setup.ts`** centralise toute la config HTTP — la production
  (`main.ts`) et les tests e2e (`test/app.e2e-spec.ts`) utilisent
  **exactement la même configuration**. Plus de divergence test/prod.
- **Versioning URI** : `defaultVersion: '1'` explicite + préfixe `api`
  → routes `/api/v1/...`. Sans ça, Nest n'ajoute aucune version.
- **Swagger** sur `/api/docs` (ignore le préfixe global).

### Guards globaux (ordre d'exécution)

Enregistrés dans `app.module.ts` via `APP_GUARD` — ils s'exécutent
**avant** les guards de route (`RolesGuard`, `VerifiedGuard`) :

```ts
providers: [
  { provide: APP_GUARD, useClass: HttpThrottlerGuard },   // 1. rate-limit global
  { provide: APP_GUARD, useExisting: IpBlockerGuard },    // 2. IP bloquée ?
  { provide: APP_GUARD, useExisting: AuthGuard },         // 3. token + compte actif
]
```

- **`AuthGuard`** (`auth/auth.guard.ts`) : `@Public()` (metadata via
  `Reflector`) → skip. Sinon : `Authorization: Bearer` →
  `FirebaseService.verifyToken` → `prisma.utilisateur.findUnique`
  (par `firebaseUid`, avec `profil`) → vérifie `estBanni`, `estActif`,
  `deletedAt`. Pose `req.user`.
- **`@Public()`** : opt-out explicite. Routes publiques actuelles :
  `POST /auth/login`, `GET /health`, `GET /users/universites`,
  `GET /users/universites/:id/filieres`.
- **`@Throttle({ ttl, limit, blockDuration })`** : décorateur par route
  qui applique `RedisThrottlerGuard` — rate-limit fin par user (si
  authentifié) ou par IP, avec blocage temporaire + enregistrement de
  l'IP suspecte en base.

### WebSocket (`/chat`)

- Namespace Socket.IO `/chat`, auth Firebase au **handshake**
  (pas de guard HTTP — logique propre dans `chat.gateway.ts`).
- Vérification d'accès au canal avant `join`, rate-limit par socket,
  validation des payloads, anonymat des messages respecté.

### Uploads (`uploads/`)

- Stockage **privé** hors du statique, servi via `UploadsService`.
- Validation du contenu réel (magic bytes images/PDF/Office), taille
  limitée, références signées par regex strict.
- `UPLOAD_DIR` configurable — migrable vers S3 sans toucher les
  controllers (service isolé).

---

## 3. Sécurité — ce qui est en place

| Couche | Détail |
|--------|--------|
| Transport | Helmet (headers HTTP), CORS restreint à `FRONTEND_URL` |
| Entrée | `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` — les DTO rejettent les champs inconnus |
| Auth | Firebase JWT vérifié à chaque requête + état du compte en base |
| Autorisation | `RolesGuard` + `VerifiedGuard` par route ; contrôles d'accès **aussi** dans les services (`assertCanAccess`, ownership) — pas seulement aux guards |
| Anti-abus | 3 niveaux : throttler global (100/min), throttler Redis par route, blocage IP en base après seuil |
| IP trust | `X-Forwarded-For`/`X-Real-IP` honorés **uniquement** si `TRUST_PROXY` défini — sinon IP socket (anti-spoofing) |
| XSS | `SanitizationService` (DOMPurify) sur les contenus utilisateur |
| Fichiers | Uploads validés par magic bytes, stockage privé, pas de path traversal |
| Audit | `AuditLog` + logs structurés (`LoggingInterceptor`) + Sentry sur 5xx |
| Données | Soft deletes (`deletedAt`), transactions Prisma sur votes/tags |

### Variables d'environnement

| Variable | Rôle |
|----------|------|
| `PORT` | Port d'écoute (défaut 3000) |
| `DATABASE_URL` | Connexion PostgreSQL (Prisma) |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Firebase Admin |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Redis rate-limit |
| `FRONTEND_URL` | Origine CORS autorisée |
| `TRUST_PROXY` | `1` si derrière reverse proxy (vraie IP client) |
| `UPLOAD_DIR` | Dossier de stockage des fichiers |
| `ENFORCE_VERIFICATION` | Exiger profil vérifié pour actions sensibles |
| `SENTRY_DSN` | Monitoring erreurs |
| `NODE_ENV` | `production` / dev |

---

## 4. Base de données (Prisma)

`prisma/schema.prisma` — modèles principaux :

- **Identité** : `Utilisateur`, `Profil`, `TokenResetPassword`,
  `TentativeConnexion`
- **Social** : `Espace`, `EspaceMembre`, `Canal`, `CanalMembre`,
  `Message`, `VoteMessage`, `Reaction`, `Notification`, `Favori`
- **Contenu** : `Document`, `DocumentDossier`, `DocumentCategory`,
  `Opportunite`, `OpportuniteTag`, `Candidature`, `Entreprise`,
  `ArticleMarche`, `ListeEtudiant`
- **Modération** : `Signalement`, `Verification`, `AuditLog`,
  `IpBloquee`

Bonnes pratiques appliquées : enums métier, `@@unique`, index sur les
clés de recherche, soft deletes, cascades cohérentes, transactions sur
les opérations composées (votes + réputation, opportunité + tags).

Commandes : `npm run prisma:migrate:dev`, `prisma:generate`,
`prisma:studio`, `seed`.

---

## 5. Tests

| Niveau | Outil | Couverture |
|--------|-------|-----------|
| Unitaires | Jest + ts-jest (`npm test`) | 84 tests — guards, votes, anonymat, opportunités, throttler, blocage IP |
| E2E | Jest + Supertest (`npm run test:e2e`) | 20 tests — pile HTTP réelle, providers mockés : routing `/api/v1`, guards, `@Public`, ordre Auth→Roles, endpoints admin IP |
| Typecheck | `tsc --noEmit` (`npm run typecheck`) | ✓ |
| Build | `nest build` (`npm run build`) | ✓ |

Les e2e mockent Prisma/Firebase/Redis mais utilisent **la même config
HTTP que la production** (`app-setup.ts`) — elles valident le routing,
les guards et les codes HTTP, pas le SQL.

---

## 6. Points d'attention / dette connue

- **E2E sans vraie DB** : les tests mockent Prisma — une suite e2e sur
  base de test dédiée reste à faire pour valider les requêtes SQL.
- **`any` répandu** dans les services (`where: any`, `request: any`) —
  refactor de typage possible mais cosmétique.
- **Stockage fichiers local** : non scalable horizontalement ;
  `UploadsService` est isolé pour une migration S3.
- **Lint** : ~1000 warnings préexistants repo-wide (CRLF, `any`) —
  non bloquant, à traiter dans un commit de format dédié.
- **`SecurityService`** contient du code non exposé (hash bcrypt,
  tokens reset password) — feature probablement prévue.
- **`nbVues`** des opportunités reste incrémenté par requête (dédup
  par user non implémentée — métrique gonflable).

---

## 7. Démarrage rapide

```bash
cd backend
npm install
cp .env.example .env   # remplir DATABASE_URL, Firebase, Upstash...
npm run prisma:migrate:dev
npm run prisma:generate
npm run start:dev      # http://localhost:PORT/api/docs (Swagger)
```

- API : `http://localhost:3000/api/v1/...`
- Swagger : `http://localhost:3000/api/docs`
- WebSocket chat : namespace `/chat`
