# CampusLink Backend API

## 📚 Documentation de l'API

### URL de base
```
http://localhost:3000/api/v1
```

### Documentation Swagger
```
http://localhost:3000/api/docs
```

### Health Check
```
GET /api/v1/health
```

---

## 🔐 Authentification

L'API utilise Firebase Authentication avec OTP SMS.

### Header requis pour les routes protégées
```
Authorization: Bearer <firebase_id_token>
```

### Flow d'authentification
1. Le mobile vérifie l'OTP avec Firebase côté client
2. Le mobile reçoit un `idToken` Firebase
3. Le mobile appelle `POST /auth/login` avec l'`idToken`
4. Le backend crée/récupère l'utilisateur et retourne les infos
5. Le mobile utilise l'`idToken` pour les requêtes suivantes

---

## 📋 Endpoints par Module

### 🔑 Auth
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| POST | `/auth/login` | Login avec Firebase token | ❌ |

### 👤 Users
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/users/universites` | Liste des universités | ❌ |
| GET | `/users/universites/:id/filieres` | Filières d'une université | ❌ |
| GET | `/users/:id/public` | Profil public d'un utilisateur | ❌ |
| GET | `/users/me` | Mon profil complet | ✅ |
| POST | `/users/me/profile` | Créer mon profil | ✅ |
| PATCH | `/users/me/profile` | Modifier mon profil | ✅ |
| POST | `/users/me/verification` | Soumettre vérification | ✅ |
| GET | `/users/me/verification` | Statut de vérification | ✅ |
| GET | `/users/admin/verifications` | Liste vérifications en attente | ✅👮 |
| PATCH | `/users/admin/verifications/:id/approve` | Approuver vérification | ✅👮 |
| PATCH | `/users/admin/verifications/:id/reject` | Rejeter vérification | ✅👮 |
| PATCH | `/users/admin/:id/ban` | Bannir utilisateur | ✅👮 |
| PATCH | `/users/admin/:id/unban` | Débannir utilisateur | ✅👮 |

*👮 = Rôle admin/superadmin requis*

### 🏢 Espaces
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/espaces` | Liste des espaces publics | ❌ |
| GET | `/espaces/:id` | Détails d'un espace | ❌ |
| GET | `/espaces/me/list` | Mes espaces | ✅ |
| POST | `/espaces/:id/join` | Rejoindre un espace | ✅ |
| POST | `/espaces/:id/leave` | Quitter un espace | ✅ |
| POST | `/espaces` | Créer un espace | ✅👮 |
| PATCH | `/espaces/:id` | Modifier un espace | ✅👮 |
| DELETE | `/espaces/:id` | Supprimer un espace | ✅👮 |
| GET | `/espaces/:id/membres` | Liste des membres | ✅👮 |

### 📺 Canaux
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/canaux/espace/:id` | Canaux d'un espace | ❌ |
| GET | `/canaux/:id` | Détails d'un canal | ❌ |
| POST | `/canaux/:id/join` | Rejoindre un canal | ✅ |
| POST | `/canaux/:id/leave` | Quitter un canal | ✅ |
| POST | `/canaux` | Créer un canal | ✅👮 |
| PATCH | `/canaux/:id` | Modifier un canal | ✅👮 |
| DELETE | `/canaux/:id` | Supprimer un canal | ✅👮 |
| GET | `/canaux/:id/membres` | Liste des membres | ✅👮 |

### 💬 Messages
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/messages/canal/:id` | Messages d'un canal (paginés) | ❌ |
| GET | `/messages/:id` | Détails d'un message | ❌ |
| GET | `/messages/:id/reponses` | Réponses à un message | ❌ |
| GET | `/messages/canal/:id/search?q=...` | Recherche dans un canal | ❌ |
| POST | `/messages` | Créer un message | ✅ |
| PATCH | `/messages/:id` | Modifier mon message | ✅ |
| DELETE | `/messages/:id` | Supprimer mon message | ✅ |
| POST | `/messages/:id/vote` | Voter sur un message | ✅ |
| POST | `/messages/:id/epingle` | Épingler/désépingler | ✅👮 |

### 📄 Documents
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/documents/canal/:id` | Documents d'un canal | ❌ |
| GET | `/documents/:id` | Détails d'un document | ❌ |
| GET | `/documents/user/me` | Mes documents | ✅ |
| GET | `/documents/search/global?q=...` | Recherche globale | ❌ |
| POST | `/documents` | Upload un document | ✅ |
| PATCH | `/documents/:id` | Modifier mon document | ✅ |
| DELETE | `/documents/:id` | Supprimer mon document | ✅ |
| POST | `/documents/:id/hide` | Masquer (modération) | ✅👮 |
| POST | `/documents/:id/unhide` | Démasquer | ✅👮 |

### 💼 Opportunités
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/opportunites` | Liste des opportunités | ❌ |
| GET | `/opportunites/:id` | Détails d'une opportunité | ❌ |
| GET | `/opportunites/search/global?q=...` | Recherche | ❌ |
| GET | `/opportunites/me/list` | Mes opportunités | ✅ |
| POST | `/opportunites` | Créer une opportunité | ✅ |
| PATCH | `/opportunites/:id` | Modifier mon opportunité | ✅ |
| DELETE | `/opportunites/:id` | Supprimer mon opportunité | ✅ |
| POST | `/opportunites/:id/approve` | Approuver | ✅👮 |
| POST | `/opportunites/:id/reject` | Rejeter | ✅👮 |
| POST | `/opportunites/:id/expire` | Marquer expirée | ✅👮 |

### 🔔 Notifications
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/notifications` | Mes notifications | ✅ |
| GET | `/notifications/unread-count` | Nombre non lues | ✅ |
| POST | `/notifications/:id/read` | Marquer comme lue | ✅ |
| POST | `/notifications/read-all` | Tout marquer lu | ✅ |
| DELETE | `/notifications/:id` | Supprimer une notification | ✅ |
| DELETE | `/notifications` | Supprimer toutes | ✅ |

### 🚨 Signalements (Modération)
| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| POST | `/signalements` | Créer un signalement | ✅ |
| GET | `/signalements/me` | Mes signalements | ✅ |
| GET | `/signalements` | Liste (admin) | ✅👮 |
| GET | `/signalements/stats` | Statistiques | ✅👮 |
| GET | `/signalements/:id` | Détails | ✅👮 |
| PATCH | `/signalements/:id` | Mise à jour statut | ✅👮 |

---

## 🏷️ Tags Swagger

- **Auth** - Authentification Firebase
- **Users** - Gestion des utilisateurs et profils
- **Espaces** - Espaces communautaires
- **Canaux** - Canaux de discussion
- **Messages** - Messages et discussions
- **Documents** - Partage de documents
- **Opportunites** - Opportunités professionnelles
- **Notifications** - Notifications utilisateur
- **Signalements** - Système de modération

---

## 📦 Structure des DTOs

### Types communs
```typescript
// Niveau d'études
type Niveau = 'L1' | 'L2' | 'L3' | 'M1' | 'M2'

// Rôles
type Role = 'student' | 'delegate' | 'admin' | 'superadmin'

// Statut de vérification
type StatutVerification = 'pending' | 'verified' | 'rejected'

// Types de message
type TypeMessage = 'annonce' | 'question' | 'ressource' | 'discussion'

// Types d'opportunité
type TypeOffre = 'stage' | 'emploi' | 'bourse' | 'concours' | 'evenement'
```

---

## 🔒 Sécurité

- **Helmet** - Headers de sécurité HTTP
- **CORS** - Configuré pour le frontend
- **Rate Limiting** - 100 requêtes/minute par IP
- **Validation** - Class-validator sur tous les DTOs
- **RBAC** - Contrôle d'accès basé sur les rôles
- **Soft Delete** - Suppression logique des données

---

## 📄 Pagination

Les endpoints de liste supportent la pagination via query params:
```
?page=1&limit=20
```

Format de réponse paginée:
```json
{
  "data": [...],
  "meta": {
    "total": 100,
    "page": 1,
    "limit": 20,
    "totalPages": 5
  }
}
```

---

## ⚠️ Gestion des erreurs

Format standard d'erreur:
```json
{
  "statusCode": 400,
  "message": "Description de l'erreur",
  "error": "Bad Request"
}
```

Codes HTTP courants:
- `200` - Succès
- `201` - Créé
- `400` - Requête invalide
- `401` - Non authentifié
- `403` - Non autorisé (permissions)
- `404` - Ressource introuvable
- `409` - Conflit (ex: profil déjà existant)
- `429` - Trop de requêtes (rate limiting)
- `500` - Erreur serveur


---

## MISE A JOUR DECEMBRE 2026

> **Connexion obligatoire** sur toutes les routes, sauf `POST /auth/login`, `GET /health`,
> `GET /users/universites` et `GET /users/universites/:id/filieres`.
> Les colonnes "Auth" des tableaux ci-dessus qui indiquent "non" pour les canaux, messages,
> documents, opportunites, espaces et profils publics sont obsoletes.
> `POST /auth/profile` n'existe plus: utiliser `POST /users/me/profile`.

### Candidatures
| Methode | Endpoint | Description |
|---|---|---|
| POST | `/opportunites/:id/candidatures` | Postuler (CV, lettre) |
| GET | `/opportunites/:id/candidatures` | Candidatures recues (auteur/entreprise) |
| GET | `/candidatures/me` | Mes candidatures |
| PATCH | `/candidatures/:id/statut` | Changer le statut |
| DELETE | `/candidatures/:id` | Retirer ma candidature |

### Entreprises
| Methode | Endpoint | Description |
|---|---|---|
| GET | `/entreprises` | Liste des entreprises actives |
| GET | `/entreprises/me` | Mon entreprise |
| POST | `/entreprises` | Demander la creation |
| PATCH | `/entreprises/me` | Modifier mon entreprise |
| GET | `/entreprises/:id` | Detail |
| GET | `/entreprises/admin/list` | Liste admin |
| PATCH | `/entreprises/admin/:id/approve` | Approuver (donne le role company) |
| PATCH | `/entreprises/admin/:id/reject` | Rejeter (motif) |
| PATCH | `/entreprises/admin/:id/suspend` | Suspendre |

### Favoris et reactions
| Methode | Endpoint | Description |
|---|---|---|
| GET | `/favoris` | Mes favoris |
| POST | `/favoris` | Ajouter (type + ressourceId) |
| DELETE | `/favoris/:type/:ressourceId` | Retirer |
| GET | `/messages/:id/reactions` | Reactions d'un message |
| POST | `/messages/:id/reactions` | Ajouter/retirer une reaction |

### Documents: upload, dossiers, categories
| Methode | Endpoint | Description |
|---|---|---|
| POST | `/documents/upload` | Televerser un fichier prive (25 Mo) |
| GET | `/documents/:id/fichier` | Telecharger le fichier |
| PATCH | `/documents/:id/deplacer` | Deplacer vers un dossier |
| GET/POST | `/document-dossiers` | Lister / creer un dossier |
| POST | `/document-dossiers/auto-classer` | Classement automatique |
| PATCH/DELETE | `/document-dossiers/:id` | Renommer / supprimer |
| GET/POST | `/document-categories` | Lister / creer une categorie |
| PATCH | `/document-categories/:id` | Modifier |
| POST | `/document-categories/:id/subcategories` | Creer une sous-categorie |
| PATCH | `/document-categories/subcategories/:id` | Modifier une sous-categorie |

### Canaux: roles
| Methode | Endpoint | Description |
|---|---|---|
| PATCH | `/canaux/:id/membres/:userId/role` | Role dans le canal (admin, moderateur, membre, invite) |

### Administration
| Methode | Endpoint | Description |
|---|---|---|
| POST | `/admin/liste-etudiants/:universiteId` | Importer la liste officielle (JSON, 5000 lignes max) |
| GET | `/admin/liste-etudiants/:universiteId/count` | Nombre d'etudiants importes |
| PATCH | `/users/admin/:id/role` | Changer le role (superadmin) |
| GET | `/security/ips-bloquees` | IP bloquees |
| DELETE | `/security/ips-bloquees/:ip` | Debloquer une IP |
| POST | `/uploads/carte` | Televerser la photo de carte (5 Mo) |
| GET | `/uploads/admin/verification/:id` | Voir la photo (admin, tracee) |

### ADMINISTRATION: UTILISATEURS ET REFERENTIEL (admin, superadmin)
| Methode | Endpoint | Description |
|---|---|---|
| GET | `/admin/utilisateurs?q=&role=&banni=&page=&limit=` | Rechercher des comptes (telephone masque, sans email ni firebaseUid) |
| GET | `/admin/universites` | Universites, actives ou non, avec compteurs |
| POST | `/admin/universites` | Creer une universite |
| PATCH | `/admin/universites/:id` | Modifier ou desactiver (`estActif`) |
| GET | `/admin/universites/:id/filieres` | Filieres, actives ou non |
| POST | `/admin/universites/:id/filieres` | Creer une filiere |
| PATCH | `/admin/filieres/:id` | Modifier ou desactiver une filiere |

Pas de suppression: une universite ou une filiere se desactive. Reponse de la recherche: `{ data, meta }`.