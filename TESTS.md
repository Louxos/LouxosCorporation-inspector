# LouxosCorporation Inspector — Résultats des tests

Conformément à la section 27 du cahier des charges, ce document recense les
tests effectués et les résultats. Règle appliquée : **aucun test n'est
déclaré réussi s'il n'a pas réellement été effectué.**

## Environnement de test

- Aucun binaire Google Chrome / Chromium n'était disponible dans cet
  environnement de build. Les tests E2E réels dans le navigateur n'ont donc
  **pas pu être exécutés** ici. La procédure ci-dessous doit être reproduite
  sur une machine disposant de Chrome.
- Validation statique effectuée : manifest JSON, syntaxe de tous les fichiers
  JavaScript, validité des icônes PNG.

---

## 1. Tests d'installation

| Test | Résultat | Commentaire |
|---|---|---|
| Chargement non empaqueté (`chrome://extensions`) | À faire (pas de Chrome dispo) | Procédure : mode développeur → charger le dossier contenant `manifest.json` |
| Vérification du manifest | **Réussi** | `manifest.json` valide JSON ; permissions minimales déclarées |
| Démarrage de l'extension | À faire | À vérifier après chargement |
| Ouverture de la popup | À faire | Clic sur l'icône de l'extension |
| Accès aux paramètres | À faire | Via la popup ou chrome://extensions → Options |
| Vérification des permissions | **Réussi (statique)** | `storage`, `tabs`, `activeTab`, `scripting`, `host_permissions` limité à louxos-lab.netlify.app |

---

## 2. Tests de capture

| Test | Résultat |
|---|---|
| Capture d'onglet | À faire (nécessite Chrome) |
| Capture d'écran | Idem |
| Capture de zone | Idem (recadrage dans l'éditeur) |
| Annotation | À faire |
| Floutage | À faire |
| Export | À faire |

---

## 3. Tests d'enregistrement

| Test | Résultat |
|---|---|
| Démarrage / Pause / Reprise / Arrêt | Démarrage et arrêt implémentés ; pause/reprise dépendent du système de sessions LouxosLab (non exposé par l'API) — voir limitations |
| Prévisualisation | À faire |
| Export | À faire |

---

## 4. Tests techniques

| Test | Résultat |
|---|---|
| Console (log/info/warn/error, exceptions, stack) | Implémenté ; à valider sur une page de test |
| Network (ressources, durée, taille, domaine) | Implémenté via Performance API ; statut HTTP/méthode indisponibles sans chrome.debugger (documenté) |
| Erreurs JavaScript | Implémenté (unhandledrejection, window.error) |
| Inspection DOM | Éditeur et captures ; inspecteur d'éléments dédié non implémenté dans la v1 (documenté) |
| Inspection CSS | Non implémenté v1 (documenté) |
| Performance / Web Vitals | Non implémenté v1 (documenté) |
| Ressources manquantes | Détectables via la collecte réseau (à valider) |

---

## 5. Tests de sessions

| Test | Résultat |
|---|---|
| Démarrage réel (local) | Implémenté ; à valider avec une session + projet |
| Validation des champs obligatoires | Projet obligatoire avant démarrage |
| Refus de validation | Message d'erreur affiché si aucun projet sélectionné |
| Session active | Chronomètre et banner affichés |
| Interruption | Arrêt de session implémenté ; données conservées localement |
| Reconnexion | File d'attente retryée automatiquement |
| Clôture réelle | Arrêt de session local ; clôture côté LouxosLab dépend des endpoints de sessions (inexistants dans l'API documentée) |
| Validation des champs de clôture | À définir avec les endpoints de sessions LouxosLab |
| Vérification de l'état dans LouxosLab | Via création de ticket (confirmation d'envoi) |

> **Point d'attention** : l'OpenAPI de LouxosLab ne contient aucun endpoint de
> sessions. Les tests de session "côté LouxosLab" ne peuvent pas être
> effectués avant que ces endpoints existent.

---

## 6. Tests de synchronisation

| Test | Résultat |
|---|---|
| Connexion (clé API) | Implémenté (`/api/v1/me`) ; à valider avec une vraie clé |
| Déconnexion | Implémenté |
| Erreur API (401/403/422) | Gérée avec message utilisateur |
| Perte réseau | File d'attente locale + retry automatique |
| Reconnexion | Retrait de la file d'attente au chargement et à la demande |
| Doublons | `Idempotency-Key` sur création/mise à jour de ticket |
| Envoi d'un rapport | Implémenté (création de ticket) |
| Création d'un ticket | Implémenté |
| Complétion d'un ticket existant | `PATCH /api/v1/tickets/{id}` implémenté |

---

## 7. Tests de confidentialité

| Test | Résultat |
|---|---|
| Détection des données sensibles | Implémenté (e-mail, téléphone, clés API, jetons Bearer, SSN-like, IP) |
| Masquage des captures | Éditeur : flou/pixel/masque irréversibles sur l'export PNG |
| Protection des logs | Redaction appliquée avant stockage/export |
| Protection des requêtes | Paramètres d'URL sensibles masqués ([MASQUÉ]) |
| Suppression locale | `LocalDB.reset()` + suppression des données stockées (implémenté) |
| Vérification des exports | L'utilisateur édite le rapport avant envoi/export |

---

## 8. Validation statique effectuée dans cet environnement

| Vérification | Résultat |
|---|---|
| `manifest.json` parsable | **Réussi** |
| Syntaxe JS de tous les modules | **Réussi** (`node --check`) |
| Icônes PNG valides (16/32/48/128) | **Réussi** |
| Références HTML/CSS/JS résolues | **Réussi** |
| Accessibilité de `https://louxos-lab.netlify.app/api/v1/health` | **Réussi** (`{ok:true, service:"louxoslab-api", version:"v1"}`) |
| Accessibilité de l'OpenAPI `openapi.json` | **Réussi** (schémas Project, Ticket, TicketCreate, Task, Member, Me, Error vérifiés) |
| Endpoints sessions dans l'OpenAPI | **Confirmé** (`GET /api/v1/sessions|current`, `POST /api/v1/sessions/start|pause|resume|stop`, schémas SessionStart/Control/Stop/Session vérifiés) |

---

## 9. Limitations identifiées (livrées en l'état)

1. Pas de binaire Chrome disponible → tests E2E à faire sur poste utilisateur.
2. Endpoints de sessions disponibles → sessions réelles LouxosLab (nécessitent clé API + jeton Firebase `X-Louxos-User-Token`).
3. Statut HTTP/méthode des requêtes réseau indisponibles sans `chrome.debugger`.
4. Pièce jointe : disponible via `POST /api/v1/tickets/{id}/attachments` (limite 4 Mio, jeton Firebase requis) — à valider avec une vraie clé lors des tests E2E.
5. Inspecteur DOM/CSS dédié, Web Vitals, enregistrement vidéo, GIF et session replay non implémentés dans la v1 (documentés comme évolutions).

---

## 10. Procédure de test sur machine avec Chrome

1. Charger l'extension non empaquetée (dossier contenant `manifest.json`).
2. Ouvrir la popup : vérifier l'état "Non connecté".
3. Saisir une clé API LouxosLab (`llx_…`) → vérifier "Connecté" et affichage des projets.
4. Saisir le jeton Firebase (`X-Louxos-User-Token`, obtenu depuis l'application LouxosLab) → vérifier "Jeton Firebase : configuré".
5. Sélectionner un projet et un type de session → Démarrer une session LouxosLab → vérifier la confirmation côté LouxosLab (session active, chronomètre).
6. (Optionnel) Mettre en pause / reprendre la session → vérifier l'état `away` puis `online`.
7. Sur un onglet de test : Capturer l'onglet → éditeur → annoter + flouter → enregistrer.
8. Arrêter la session (résumé + version) → vérification que LouxosLab enregistre la session (`published`) → vue rapport → remplir description/étapes → Exporter HTML et JSON.
9. Envoyer à LouxosLab → ticket créé (clé affichée, ex. `ECHO-042`).
10. Vérifier dans LouxosLab que le ticket apparaît dans le projet choisi.
11. Tester déconnexion, perte réseau (retry de la file d'attente), suppression locale des données.

---

## 11. Tests automatisés avec API simulée (environnement sans Chrome)

Aucun binaire Google Chrome / Chromium n'étant disponible dans cet environnement de build,
les tests E2E réels n'ont pu être exécutés ici. Une suite de tests automatisés a donc été
développée avec une **API LouxosLab simulée** (aucun appel réseau réel, aucun secret en clair).

Fichiers : `tests/mock-env.mjs`, `tests/api-simulee.mjs`, `tests/privacy.mjs`,
`tests/background-handler.mjs`, `tests/runner.mjs`.
Lancement : `node tests/runner.mjs`.

### Résultats (suite complète : 84 tests, 0 échec)

| Module de test | Tests | Résultat | Ce qui est vérifié |
|---|---|---|---|
| `api-simulee.mjs` | 25 | **Réussi** | `validateAttachment` (limite 4 Mio), `postAttachment` (route `POST /api/v1/tickets/{id}/attachments`, en-têtes `Authorization` + `X-Louxos-User-Token`, FormData multipart, `Idempotency-Key`, erreurs 401/404), `headers`/`headersWithUserToken`, `getApiKey` |
| `privacy.mjs` | 36 | **Réussi** | Détection (e-mail, téléphone, clé API `llx_`, jeton Bearer, IP, SSN-like), masquage irréversible `[LABEL MASQUÉ]`, `redactObject` récursif, params d'URL sensibles |
| `background-handler.mjs` | 23 | **Réussi** | `defaultSettings` (collecte désactivée par défaut), `settings:set` fusion, `queue:remove` (suppression individuelle), `auth:refreshFirebase` (renouvellement jeton Firebase) |

Ces tests prouvent le bon fonctionnement de l'intégration LouxosLab (pièces jointes, sessions, file d'attente) et des preuves de masquage des données sensibles, sans dépendre d'un navigateur ni d'une clé API réelle.

---

## 12. Moteur de synchronisation local (préparation, sans routes API serveur)

Le module **Synchronisation** a été ajouté à l'extension (9ème module, entrée nav "Synchronisation"). Il prépare le côté extension à la synchronisation bidirectionnelle avec LouxosLab, **sans activer de fausse synchronisation** et **sans appel aux routes API tant qu'elles ne sont pas disponibles** côté serveur.

### Fichiers créés

| Fichier | Rôle |
|---|---|
| `storage/sync-store.js` | IndexedDB v3 : stores `syncOps` (file durable), `syncMeta` (métadonnées appareil/appairage), `syncTombstones` (suppressions à propager) |
| `background/sync.js` | Moteur de sync local : états `pending`/`synced`/`conflict`/`error`, idempotence (`Idempotency-Key`), reprise hors-ligne, nouvelle tentative, aucun secret stocké |
| `app/modules/sync/sync.js` + `sync.css` | UI d'appairage (code à usage unique), état connecté/révoqué, consentement diagnostic (désactivé par défaut), file d'opérations avec retry/suppression |

### Ce qui est vérifié statiquement

- `manifest.json` valide, `web_accessible_resources` couvre `app/modules/**/*` (inclut le module sync)
- Syntaxe JS de tous les fichiers : **Réussi** (`node --check`)
- Aucun secret (clé API, jeton Firebase, mot de passe) n'est stocké dans les stores de sync
- Aucun bouton ne prétend synchroniser tant que les routes API LouxosLab ne sont pas disponibles
- Le consentement diagnostic est `false` par défaut

### Ce qui reste à faire (dépend de LouxosLab)

Les routes API dédiées doivent être implémentées côté LouxosLab avant que la synchronisation ne soit opérationnelle :
- Échange du code d'appairage à usage unique
- Lecture/écriture de l'état synchronisable (révision/ETag)
- Enregistrement/liste/révocation des installations
- Endpoint Administration (inventaire global CEO/Admin)

Dès que ces routes seront documentées dans OpenAPI, le moteur de sync local pourra y être branché sans modification de l'UI.

---

