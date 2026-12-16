# LouxosLab — Intégration avec LouxosCorporation Inspector

**Destinataire** : agent LouxosLab (intégration côté application LouxosLab).
**Objet** : connecter l'extension Chrome *LouxosCorporation Inspector* à
LouxosLab (`https://louxos-lab.netlify.app`).

Ce document a été préparé côté extension uniquement. Aucun dépôt LouxosLab
n'a été modifié, aucune route n'a été créée, aucune donnée Firestore n'a été
touchée pendant cette mission.

---

## 1. Fonctionnement de l'extension

LouxosCorporation Inspector est une extension Chrome (Manifest V3) qui permet
à un utilisateur de diagnostiquer un problème sur un site web :

1. Il se connecte à LouxosLab avec sa clé API (`llx_…`).
2. Il sélectionne un projet et démarre une **session** (gérée localement par
   l'extension, associée au projet LouxosLab choisi).
3. Il navigue sur le site cible. L'extension collecte, en arrière-plan et en
   local : erreurs console JavaScript, ressources réseau (Performance API),
   interactions (clics, changements d'URL, défilement), environnement technique
   (navigateur, résolution, langue, fuseau horaire, URL, titre).
4. Il peut réaliser des **captures d'onglet** pendant la session, les annoter
   (dessin, flèches, rectangles, texte…) et y appliquer des protections
   irréversibles (flou, pixelisation, masque opaque) via l'éditeur intégré.
5. À l'arrêt de la session, il prépare un **rapport** (résumé, captures,
   erreurs, ressources, étapes de reproduction, commentaires), peut l'exporter
   en HTML autonome ou JSON, et peut l'envoyer à LouxosLab sous forme de
   **ticket** rattaché au projet.

Philosophie : **local-first**. Rien n'est transmis à LouxosLab sans action
explicite de l'utilisateur. Les données restent sur le poste jusqu'à l'envoi.

---

## 2. Architecture de l'extension

Fichiers clés (dossier à charger en "extension non empaquetée") :

```
manifest.json                  Déclaration Manifest V3 (permissions minimales)
background/api.js              Client API LouxosLab (fetch, bearer auth)
background/background.js       Service worker : auth, proxy API, file d'attente
popup/                         Interface principale (popup Chrome)
options/                       Page de paramètres complète
content/content.js             Script de collecte dans les pages visitées
editor/                        Éditeur de captures (canvas)
storage/db.js                  Couche IndexedDB (sessions, captures, rapports,
                                console, réseau, événements)
privacy/privacy.js             Détection et masquage des données sensibles
assets/icons                   Icônes de l'extension
```

Communication :

- Popup → service worker via `chrome.runtime.sendMessage` (types :
  `auth:getState`, `auth:setKey`, `auth:logout`, `api:me`, `api:projects`,
  `api:createTicket`, `api:updateTicket`, `queue:list`, `queue:process`,
  `settings:get`, `settings:set`, `session:current:set/get`, `data:batch`,
  `env:update`).
- Content script → service worker via `chrome.runtime.sendMessage`
  (`data:batch`, `env:update`).
- Stockage local : `chrome.storage.local` (clé API, préférences, session
  courante, environnement) + IndexedDB (rapports, sessions, captures,
  événements, console, réseau).

Permissions déclarées : `storage`, `tabs`, `activeTab`, `scripting` et
`host_permissions` limité à `https://louxos-lab.netlify.app/*`.

---

## 3. Fonctionnalités à connecter (côté LouxosLab)

| Fonction | État dans l'extension | Ce qui est attendu côté LouxosLab |
|---|---|---|
| Authentification | Clé API saisie par l'utilisateur, vérifiée sur `/api/v1/me` | Rien de nouveau (déjà exposé) |
| Projets | Liste affichée via `/api/v1/projects` | Rien de nouveau |
| Tickets | Création via `POST /api/v1/tickets` | Rien de nouveau |
| Sessions | **Supportées via l'API LouxosLab** | `POST /api/v1/sessions/start|pause|resume|stop`, `GET /api/v1/sessions/current`, `GET /api/v1/sessions` (voir § 8) |
| Pièces jointes | Non envoyées (pas de champ dans TicketCreate) | Endpoint d'attachement de fichiers à un ticket — voir § 10 |
| Assistant IA | Non appelé (préparé) | Réutilisation de l'assistant existant — voir § 10 |

---

## 4. API LouxosLab utilisées (vérifiées sur openapi.json)

Base : `https://louxos-lab.netlify.app` (OpenAPI 3.1.0, version 1.0.0).
Authentification : `Authorization: Bearer llx_…` (clé API).
Format d'erreur : `{ requestId, error: { code, message } }`.
Limites : restituées par `/api/v1.me` (`requestsPerMinute`, `maxPageSize`).

### Endpoints appelés par l'extension

| Méthode | Route | Permission | Usage |
|---|---|---|---|
| GET | `/api/v1/health` | aucune | Vérification de disponibilité de l'API |
| GET | `/api/v1/me` | — | Identité, permissions, limites (après connexion) |
| GET | `/api/v1/projects` | `projects.read` | Liste des projets proposés pour une session |
| GET | `/api/v1/projects/{id}` | `projects.read` | Détail d'un projet |
| POST | `/api/v1/tickets` | `tickets.create` | Création d'un ticket depuis un rapport |
| PATCH | `/api/v1/tickets/{id}` | `tickets.update` (+ `tickets.transition` pour le statut) | Mise à jour d'un ticket |
| GET | `/api/v1/tickets/{id}` | `tickets.read` | Consultation d'un ticket |
| GET | `/api/v1/tickets` | `tickets.read` | Listage (filtres `siteId`, `status`) |
| GET | `/api/v1/tasks` | `tasks.read` | Suivi des tâches asynchrones (ex. mise à jour en attente d'approbation) |
| GET | `/api/v1/members` | `users.read` | Liste des membres (sans e-mails) |
| GET | `/api/v1/search` | selon les blocs | Recherche projets/tickets/membres |

### Schémas clés (extraits d'openapi.json)

**TicketCreate** (corps de la création) :

```json
{
  "title": "string (requis, max 200)",
  "description": "string (max 8000)",
  "siteId": "string (id du projet, « company » pour l'Entreprise)",
  "type": "bug | feature | improvement | maintenance | optimization | design | security | docs | integration | automation | idea | release | incident | prompt",
  "priority": "critical | high | normal | low",
  "assignedTo": "string",
  "tags": ["string"] (max 12)
}
```

**Ticket** :

```json
{
  "id": "string",
  "key": "string, ex. ECHO-042",
  "title": "string",
  "description": "string",
  "type": "string",
  "priority": "string",
  "status": "new | planned | inprogress | waiting | review | blocked | done | cancelled",
  "siteId": "string",
  "assignedTo": "string",
  "tags": ["string"],
  "links": ["string"],
  "createdAt": "date-time | null",
  "updatedAt": "date-time | null"
}
```

**Project** :

```json
{
  "id": "string",
  "name": "string",
  "category": "string",
  "url": "string",
  "prefix": "string",
  "status": "string",
  "createdAt": "date-time | null"
}
```

**Me** :

```json
{
  "client": { "id": "string", "name": "string", "type": "string" },
  "permissions": ["string"],
  "limits": { "requestsPerMinute": 0, "maxPageSize": 0 }
}
```

**Task** :

```json
{
  "id": "string",
  "type": "string, ex. webhook.deliver / ticket.patch",
  "status": "pending | running | done | failed | retry | cancelled | awaiting_approval | expired",
  "attempts": 0,
  "summary": "string",
  "error": "string"
}
```

---

## 5. Données transmises à LouxosLab

Lors de l'envoi d'un rapport (bouton "Envoyer à LouxosLab") l'extension crée
un ticket avec :

- `title` : titre du rapport (ex. "Inspection — https://exemple.com/page").
- `description` : texte structuré contenant :
  - description utilisateur et étapes de reproduction,
  - session (id, projet, URL, page, durée),
  - environnement (navigateur, écran, langue, fuseau horaire),
  - nombre d'erreurs console, ressources collectées, captures,
  - détail des 20 premières erreurs console et 30 premières ressources.
- `siteId` : identifiant du projet choisi.
- `type` : `bug`.
- `priority` : `high` si sévérité critique/haute, sinon `normal`.
- `tags` : `["louxoscorporation-inspector", "diagnostic"]`.
- En-tête `Idempotency-Key` : `inspector-<sessionId>` pour éviter les doublons.

**Ne sont jamais transmis automatiquement** : corps des requêtes/réponses,
cookies, tokens, en-têtes d'authentification, contenu des champs de saisie.
Les captures et le rapport complet restent disponibles via export local
(HTML/JSON) — l'utilisateur choisit de les joindre manuellement si besoin.

---

## 6. Données reçues de LouxosLab

- `/api/v1/me` : identité, permissions, limites de taux.
- `/api/v1/projects` : liste des projets (id, nom, préfixe, catégorie, URL,
  statut) utilisée pour la sélection de projet en début de session.
- `POST /api/v1/tickets` → `{ ticket: { id, key, … } }` : le ticket créé,
  dont la clé (ex. `ECHO-042`) est affichée à l'utilisateur comme preuve
  d'envoi.
- `PATCH /api/v1/tickets/{id}` → `{ ticket, approvalId, taskId, status }` :
  si une mise à jour de statut passe par approbation humaine, `taskId` permet
  de suivre la tâche asynchrone via `/api/v1/tasks/{id}`.

---

## 7. Système d'authentification

- L'utilisateur saisit sa clé API LouxosLab (`llx_…`) dans l'extension
  (popup ou options).
- L'extension appelle `GET /api/v1/me` pour vérifier la clé. En cas de succès,
  la clé est stockée dans `chrome.storage.local` (local uniquement, jamais
  dans le code source).
- Pour les opérations de sessions, l'utilisateur configure également son
  jeton Firebase Auth (`X-Louxos-User-Token`, obtenu depuis l'application
  LouxosLab). Il est stocké localement aux côtés de la clé API.
- En cas d'erreur 401/403, la clé est rejetée et l'utilisateur en est
  informé (message avec `requestId`/`code` le cas échéant).
- Déconnexion disponible à tout moment (suppression de la clé et du jeton
  locaux).

---

## 8. Système de sessions LouxosLab (API disponible)

L'extension utilise désormais les **vrais endpoints de sessions LouxosLab**.
L'authentification repose sur deux facteurs :

- `Authorization: Bearer llx_…` (clé API, permission `sessions.read` ou
  `sessions.write` selon l'opération).
- `X-Louxos-User-Token` : ID token Firebase Auth de l'utilisateur LouxosLab
  connecté (header requis sur toutes les routes de sessions). Cet identifiant
  désigne l'acteur réel ; aucun uid arbitraire n'est accepté depuis le corps
  de la requête.

### Routes utilisées

| Méthode | Route | Permission | Usage |
|---|---|---|---|
| GET | `/api/v1/sessions` | `sessions.read` | Lister l'historique personnel des sessions |
| GET | `/api/v1/sessions/current` | `sessions.read` | Lire la session active (ou null) |
| POST | `/api/v1/sessions/start` | `sessions.write` | Démarrer une session (body : `SessionStart`) |
| POST | `/api/v1/sessions/pause` | `sessions.write` | Mettre en pause (body : `SessionControl`) |
| POST | `/api/v1/sessions/resume` | `sessions.write` | Reprendre (body : `SessionControl`) |
| POST | `/api/v1/sessions/stop` | `sessions.write` | Terminer et enregistrer (body : `SessionStop`) |

### Schémas

**SessionStart** (`POST /api/v1/sessions/start`) :

```json
{
  "projectId": "string (requis, projet LouxosLab autorisé ou general)",
  "type": "dev | qa | maintenance | fix | test | other (défaut dev)",
  "testedVersion": "string (max 100, obligatoire si type === qa)"
}
```

**SessionControl** (`POST /api/v1/sessions/pause|resume`) :

```json
{
  "sessionId": "string (identifiant renvoyé au démarrage)",
  "reason": "string (max 120, motif de pause uniquement)"
}
```

**SessionStop** (`POST /api/v1/sessions/stop`) :

```json
{
  "sessionId": "string",
  "summary": "string (max 8000)",
  "version": "string (obligatoire hors QA, format 1.2.3 ou 1.2.3-beta.1; facultatif si QA avec testedVersion déjà renseignée)"
}
```

**Réponse `ActiveSession`** :

```json
{
  "id": "string",
  "projectId": "string",
  "status": "online | away",
  "type": "dev | qa | maintenance | fix | test | other",
  "testedVersion": "string",
  "startedAtMs": "integer",
  "pauseStartedAt": "integer",
  "awayReason": "string"
}
```

**Réponse `Session`** (après arrêt) :

```json
{
  "id": "string",
  "projectId": "string",
  "summary": "string",
  "type": "string",
  "typeLabel": "string",
  "version": "string",
  "testedVersion": "string",
  "startedAt": "date-time | null",
  "endedAt": "date-time | null",
  "startedAtMs": "integer",
  "endedAtMs": "integer",
  "durationMinutes": "integer",
  "effectiveMinutes": "integer",
  "pauseCount": "integer",
  "pauseMinutes": "integer",
  "pauses": [],
  "published": "boolean",
  "publishedAt": "date-time | null",
  "publishedBy": "string"
}
```

### Comportement de l'extension

- L'utilisateur configure d'abord sa clé API et son jeton Firebase
  (`X-Louxos-User-Token`) dans l'extension.
- Au démarrage d'une session, l'extension appelle `POST
  /api/v1/sessions/start` avec le projet choisi. Seule la réponse de LouxosLab
  fait foi : la session est considérée comme active uniquement après
  confirmation (HTTP 201 / 200 idempotent).
- Pendant la session, l'utilisateur peut mettre en pause ou reprendre via
  `POST /api/v1/sessions/pause` et `/api/v1/sessions/resume`.
- À l'arrêt, l'extension appelle `POST /api/v1/sessions/stop` avec un résumé
  et une version. LouxosLab enregistre la session (champ `published`) et
  retourne l'état final.
- L'extension garde un miroir local de la session (IndexedDB) pour construire
  le rapport d'inspection, mais l'état de référence reste celui de LouxosLab.

**Erreurs possibles** : 401 (clé/jeton invalide), 403 (permission ou accès
projet refusé), 409 (session déjà active ou conflit d'état), 422 (paramètres
invalides, ex. `testedVersion` manquant en QA).

---

## 9. Système de tickets

Opérations supportées par l'extension :

- Créer un ticket (`POST /api/v1/tickets`, permission `tickets.create`).
- Consulter un ticket (`GET /api/v1/tickets/{id}`).
- Mettre à jour un ticket (`PATCH`, `tickets.update`) ; le changement de
  statut nécessite `tickets.transition` ; le passage en `done`/`cancelled`
  passe par approbation humaine (champ `approvalId`/`taskId` retourné).
- Idempotence : l'extension envoie `Idempotency-Key` pour les créations et
  mises à jour ; les échecs sont placés dans une file d'attente locale et
  retryés automatiquement à la reconnexion.

---

## 10. Système de projets

- `GET /api/v1/projects` (permission `projects.read`) : liste des projets
  accessibles à l'utilisateur.
- Lors de l'envoi d'un rapport, l'utilisateur choisit le projet parmi ceux
  retournés ; son `id` est transmis comme `siteId` du ticket.

---

## 11. Pièces jointes

Le schéma `TicketCreate` vérifié ne comporte **aucun champ de pièce jointe** et
aucune route d'upload (`/api/v1/tickets/{id}/attachments` par exemple) n'est
documentée. L'extension ne peut donc pas joindre automatiquement captures ou
rapports au ticket.

**Développement nécessaire côté LouxosLab** si l'on souhaite que l'extension
puisse transmettre les captures : ajouter une route d'upload de pièce jointe
liée à un ticket (multipart), puis l'appeler depuis l'extension après la
création du ticket.

---

## 12. Notifications

Aucune notification LouxosLab n'est consommée par l'extension dans cette
version. Les retours se font via les réponses API (création de ticket,
tâches asynchrones).

---

## 13. Erreurs possibles

| Situation | Cause probable | Comportement de l'extension |
|---|---|---|
| 401 | Clé API invalide ou expirée | Rejet de la clé, invitation à en saisir une nouvelle |
| 403 | Permission insuffisante | Message "Permission insuffisante", opération bloquée |
| 422 | Paramètres invalides | Détail du champ invalide affiché |
| Échec réseau | Pas de connexion | Opération mise en file d'attente locale, retry à la reconnexion |
| `awaiting_approval` | Fermeture de ticket (`done`/`cancelled`) | `taskId` retourné ; suivi via `/api/v1/tasks/{id}` |
| Taux de requêtes | Limite `requestsPerMinute` dépassée | Erreur API retournée à l'utilisateur |

---

## 14. Tests à effectuer (entre les deux systèmes)

1. Connexion : saisir une clé API valide → `/api/v1/me` retourne l'identité et
   les permissions.
2. Projets : `/api/v1/projects` retourne au moins un projet ; il s'affiche dans
   le sélecteur de session.
3. Création de ticket : démarrer une session, faire une capture, préparer un
   rapport, cliquer "Envoyer à LouxosLab" → ticket créé (`key` visible ex.
   `ECHO-042`), rattaché au projet choisi.
4. Idempotence : relancer l'envoi avec la même clé `Idempotency-Key` → pas de
   doublon.
5. Mise à jour de statut : `PATCH` vers `done`/`cancelled` → retourne
   `approvalId`/`taskId` (approbation humaine attendue).
6. Déconnexion : la clé est supprimée ; l'envoi redevient indisponible.
7. Perte réseau pendant un envoi : l'opération reste en file d'attente et est
   retryée à la reconnexion.

---

## 15. Éventuels développements nécessaires côté LouxosLab

1. **Pièces jointes** : route d'upload de captures/rapports liée à un ticket
   (multipart). L'extension ne peut pas joindre automatiquement les captures
   au ticket tant que cette route n'existe pas.
2. (Optionnel) **Assistant IA** : exposer une capacité d'analyse de rapport
   (résumé, causes possibles, étapes de reproduction) réutilisable par
   l'extension sans créer de nouvelle API IA payante.

Aucun secret ne doit être écrit en clair côté LouxosLab (la clé API est déjà
stockée en empreinte SHA-256 selon la documentation OpenAPI).
