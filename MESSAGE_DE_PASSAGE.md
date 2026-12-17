MESSAGE À TRANSMETTRE À L'AGENT LOUXOSLAB
==========================================

Objet : Intégration de LouxosCorporation Extensions avec LouxosLab

Ce message est prêt à être copié-collé dans le chat de l'agent LouxosLab. Il
résume tout ce qui a été développé côté extension, ce qui est déjà disponible
côté LouxosLab, ce qui reste à développer côté LouxosLab, et ce qui doit être
testé entre les deux systèmes. Aucune information n'est à deviner.

------------------------------------------------------------------------
1. PRÉSENTATION DE LOUXOSCORPORATION EXTENSIONS
------------------------------------------------------------------------

LouxosCorporation Extensions est une extension Google Chrome (Manifest V3)
gratuite, locale-first et professionnelle de diagnostic, d'inspection,
d'enregistrement et d'analyse technique des applications et sites web.
Elle reprend le workflow de Jam.dev et s'intègre à l'écosystème
LouxosCorporation, notamment à LouxosLab (https://louxos-lab.netlify.app).

C'est une extension UNIQUE regroupant 8 modules réellement fonctionnels,
accessibles depuis une interface commune (navigation latérale, thèmes sombre
initial et clair, toasts, paramètres, intégration LouxosLab) :

1. Snippets & Raccourcis — CRUD de snippets, catégories, dossiers, favoris,
   import/export JSON, variables dynamiques, déclencheur `//` pour insertion
   dans les champs de saisie. Les snippets et dossiers restent LOCAUX.
2. Inspector & Bug Reporter — capture d'onglet, annotation, rapport de bug,
   création/envoi de ticket LouxosLab.
3. Element Inspector — sélection d'élément dans la page, propriétés DOM/CSS,
   surlignage.
4. Network Monitor — ressources réseau via Performance API, filtres, tri.
5. Storage Manager — LocalStorage / SessionStorage de l'onglet actif.
6. Design Extractor — couleurs et polices de la page, copie presse-papiers.
7. Page Ruler — règle de mesure injectée dans la page, coordonnées, largeur/
   hauteur.
8. Responsive Tester — iframe responsive, presets d'appareils, dimensions
   personnalisées.

Installation : dossier directement chargeable sur Chrome via
"Charger l'extension non empaquetée" (manifest.json à la racine, aucune
compilation requise). Thème sombre par défaut. Aucun abonnement, aucune API
payante, aucun hébergement payant ; traitements locaux privilégiés.

L'extension permet à un utilisateur de :
- Se connecter à LouxosLab (clé API llx_… + jeton Firebase
  X-Louxos-User-Token).
- Démarrer une véritable session LouxosLab associée à un projet.
- Naviguer sur le site cible pendant que l'extension collecte en local
  (selon préférences) : erreurs console JavaScript, ressources réseau,
  interactions, environnement technique.
- Réaliser des captures d'onglet, les annoter et y appliquer des protections
  irréversibles (flou, pixelisation, masque opaque) via l'éditeur intégré.
- Préparer un rapport de session (résumé, captures, erreurs, ressources,
  étapes de reproduction, commentaires) et l'exporter en HTML autonome ou
  JSON.
- Envoyer le rapport à LouxosLab sous forme de ticket rattaché au projet,
  avec pièce jointe (jusqu'à 4 Mio).

Philosophie : local-first. Rien n'est transmis à LouxosLab sans action
explicite de l'utilisateur. Les données restent sur le poste jusqu'à l'envoi.
La collecte console/réseau/interactions est DÉSACTIVÉE PAR DÉFAUT.

------------------------------------------------------------------------
2. FONCTIONNEMENT GÉNÉRAL
------------------------------------------------------------------------

Mode session :
1. L'utilisateur ouvre la popup de l'extension.
2. Il configure sa clé API LouxosLab et son jeton Firebase
   (X-Louxos-User-Token) dans la page d'options.
3. Il sélectionne un projet et démarre une session via
   POST /api/v1/sessions/start. Seule la confirmation de LouxosLab fait foi.
4. Il navigue normalement. L'extension collecte les infos techniques en
   arrière-plan (si collecte activée).
5. Il peut capturer l'onglet, annoter, flouter des données sensibles.
6. Il peut mettre en pause (POST /api/v1/sessions/pause) ou reprendre
   (POST /api/v1/sessions/resume) si le système LouxosLab le permet.
7. Le jeton Firebase peut être renouvelé à tout moment
   (auth:refreshFirebase) en cas d'expiration.
8. Il arrête la session (POST /api/v1/sessions/stop) avec un résumé et une
   version. LouxosLab enregistre la session (champ published).
9. L'extension prépare un rapport complet ; l'utilisateur vérifie et choisit
   ce qu'il transmet.
10. Le rapport est envoyé à LouxosLab sous forme de ticket
    (POST /api/v1/tickets), avec possibilité d'ajouter une pièce jointe
    (POST /api/v1/tickets/{id}/attachments, 4 Mio).

Mode capture rapide :
- Capture d'onglet sans session, éditeur, rapport autonome, envoi optionnel
  à LouxosLab (ticket). Ne crée jamais automatiquement une session LouxosLab.

Gestion de la file d'attente :
- Les opérations en attente (création/mise à jour de ticket, pièce jointe)
  sont placées dans une file d'attente locale en cas d'échec/de déconnexion
  et retryées à la reconnexion.
- Chaque opération peut être RÉESSAYÉE ou SUPPRIMÉE INDIVIDUELLEMENT
  (handler queue:remove) depuis la page d'options.

------------------------------------------------------------------------
3. ARCHITECTURE TECHNIQUE
------------------------------------------------------------------------

Manifest V3, dossier directement chargeable dans Chrome
("Charger l'extension non empaquetée"). Aucune compilation requise.

Fichiers clés :
- manifest.json — déclaration (permissions : storage, tabs, activeTab,
  scripting ; host_permissions limité à https://louxos-lab.netlify.app/*)
- background/api.js — client API LouxosLab (fetch, bearer auth, header
  X-Louxos-User-Token pour les sessions, idempotence, LouxosLabError,
  postAttachment(), validateAttachment() 4 Mio)
- background/background.js — service worker : auth, proxy API, file d'attente
  de synchronisation locale avec idempotence, routage des messages,
  defaultSettings (collecte=false), handlers queue:remove et
  auth:refreshFirebase
- popup/ — interface principale (popup Chrome, grille des 8 modules)
- options/ — page de paramètres complète (connexion, collecte,
  confidentialité, stockage, avancé) avec champ jeton Firebase
- app/ — interface complète (8 modules, navigation, thèmes, routage)
- app/modules/* — les 8 modules (snippets, inspector, element-inspector,
  network, storage, design-extractor, page-ruler, responsive-tester)
- content/ — scripts de collecte dans les pages visitées (console, réseau,
  interactions, environnement, sélection d'élément, déclencheur snippets) ;
  aucun contenu de champ de saisie n'est lu
- editor/ — éditeur de captures (canvas : dessin, flèches, rectangles,
  cercles, texte, surlignage, recadrage, redimensionnement, floutage
  libre/rect/cercle, pixelisation, masque opaque, annuler/rétablir)
- storage/db.js — couche IndexedDB v2 (sessions, captures, rapports, console,
  réseau, événements, snippets, dossiers)
- privacy/privacy.js — détection et masquage des données sensibles (e-mails,
  téléphones, clés API, jetons Bearer, numéros SSN-like, adresses IP)
- assets/icons — icônes de l'extension

Communication :
- Popup ↔ service worker via chrome.runtime.sendMessage
- Content script ↔ service worker via chrome.runtime.sendMessage
- Stockage : chrome.storage.local (clé API, jeton Firebase, préférences,
  session courante, environnement) + IndexedDB (données métier)

------------------------------------------------------------------------
4. SYSTÈME D'AUTHENTIFICATION
------------------------------------------------------------------------

- Clé API LouxosLab (format llx_…) saisie par l'utilisateur, vérifiée via
  GET /api/v1/me, stockée dans chrome.storage.local (local seulement, jamais
  dans le code source, pas de secret en clair).
- Jeton Firebase Auth (X-Louxos-User-Token) obtenu depuis l'application
  LouxosLab, requis pour toutes les opérations de sessions. Aucun uid
  arbitraire n'est accepté depuis le corps de la requête.
- Le jeton Firebase peut être renouvélé/réauthentifié à tout moment via
  l'option "Renouveler le jeton Firebase" (auth:refreshFirebase), qui vérifie
  le jeton contre GET /api/v1/sessions/current.
- Déconnexion disponible à tout moment (suppression de la clé et du jeton).
- En cas d'erreur 401/403, la clé est rejetée et l'utilisateur en est informé.

------------------------------------------------------------------------
5. API UTILISÉES (vérifiées sur openapi.json, https://louxos-lab.netlify.app/openapi.json)
------------------------------------------------------------------------

Base : https://louxos-lab.netlify.app (OpenAPI 3.1.0, version 1.0.0).
Authentification : Authorization: Bearer llx_… (+ X-Louxos-User-Token pour les
sessions et les pièces jointes). Format d'erreur : { requestId, error: { code, message } }.

Endpoints appelés par l'extension :
- GET  /api/v1/health                      (disponibilité de l'API)
- GET  /api/v1/me                          (identité, permissions, limites)
- GET  /api/v1/projects                    (projets accessibles, pour sélection)
- GET  /api/v1/projects/{id}               (détail projet)
- GET  /api/v1/sessions                    (historique personnel des sessions)
- GET  /api/v1/sessions/current            (session active ou null)
- POST /api/v1/sessions/start              (démarrer une session, sessions.write)
- POST /api/v1/sessions/pause              (mettre en pause, sessions.write)
- POST /api/v1/sessions/resume             (reprendre, sessions.write)
- POST /api/v1/sessions/stop               (terminer/enregistrer, sessions.write)
- POST /api/v1/tickets                     (créer un ticket depuis un rapport)
- PATCH  /api/v1/tickets/{id}              (mettre à jour un ticket)
- GET  /api/v1/tickets/{id}                (consulter un ticket)
- POST /api/v1/tickets/{id}/attachments    (joindre une pièce jointe, ≤ 4 Mio,
                                           jeton Firebase, Idempotency-Key)
- GET  /api/v1/tasks                       (suivi tâches asynchrones, ex. approbation)
- GET  /api/v1/members                     (membres, sans e-mails)
- GET  /api/v1/search                      (recherche projets/tickets/membres)

------------------------------------------------------------------------
6. DONNÉES ÉCHANGÉES
------------------------------------------------------------------------

Transmises à LouxosLab (lors de l'envoi d'un rapport, POST /api/v1/tickets) :
- title, description (structuré : description utilisateur, étapes de
  reproduction, session, environnement, erreurs console, ressources,
  captures), siteId (projet choisi), type=bug, priority, tags.
- En-tête Idempotency-Key pour éviter les doublons.
- Pièce jointe optionnelle via POST /api/v1/tickets/{id}/attachments
  (fichier ≤ 4 Mio, jeton Firebase requis).
- Ne sont JAMAIS transmis automatiquement : corps requêtes/réponses, cookies,
  tokens, en-têtes d'authentification, contenu des champs de saisie.

Reçues de LouxosLab :
- GET /api/v1/me : identité, permissions, limites de taux.
- GET /api/v1/projects : liste des projets (id, nom, préfixe, catégorie, URL,
  statut).
- POST /api/v1/tickets → { ticket: { id, key, … } } : preuve d'envoi affichée
  à l'utilisateur.
- PATCH /api/v1/tickets/{id} → { ticket, approvalId, taskId, status } : suivi
  des mises à jour en attente d'approbation via /api/v1/tasks/{id}.
- POST /api/v1/tickets/{id}/attachments → métadonnées de la pièce jointe.
- Routes de sessions → ActiveSession / Session (état de référence faisant
  autorité).

Données protégées : détection automatique des données sensibles dans la
console, le réseau, le DOM et les rapports ; masquages irréversibles sur les
exports (PNG, HTML, JSON). Voir "Preuves de masquage" ci-dessous.

------------------------------------------------------------------------
7. FONCTIONNEMENT DES SESSIONS
------------------------------------------------------------------------

- L'extension utilise les vrais endpoints de sessions LouxosLab (start,
  pause, resume, stop, current, list).
- Une session n'est considérée comme active qu'après confirmation de
  LouxosLab (HTTP 201 / 200 idempotent).
- L'extension garde un miroir local (IndexedDB) pour le rapport, mais l'état
  de référence reste celui de LouxosLab.
- Champs obligatoires côté LouxosLab respectés : projectId (requis au démarrage),
  testedVersion (obligatoire si type=qa), summary et version (obligatoires à
  l'arrêt hors QA).

------------------------------------------------------------------------
8. INTÉGRATION DES PROJETS
------------------------------------------------------------------------

- GET /api/v1/projects retourne les projets accessibles à l'utilisateur.
- L'utilisateur choisit le projet en début de session ; son id est transmis
  comme siteId du ticket lors de l'envoi du rapport.

------------------------------------------------------------------------
9. INTÉGRATION DES TICKETS
------------------------------------------------------------------------

- Création : POST /api/v1/tickets (permission tickets.create).
- Consultation : GET /api/v1/tickets/{id}.
- Mise à jour : PATCH /api/v1/tickets/{id} (tickets.update ; le champ status
  exige tickets.transition ; done/cancelled passent par approbation humaine).
- Idempotence : Idempotency-Key sur les créations et mises à jour ; échecs
  placés dans une file d'attente locale et retryés à la reconnexion.
- Pièce jointe : POST /api/v1/tickets/{id}/attachments (≤ 4 Mio, jeton
  Firebase, Idempotency-Key) — route vérifiée sur l'OpenAPI de LouxosLab.

------------------------------------------------------------------------
10. INTÉGRATION DE L'ASSISTANT IA
------------------------------------------------------------------------

Non appelé dans la v1, mais préparé. L'utilisateur doit pouvoir transmettre un
rapport à l'assistant IA existant de LouxosLab pour : résumer le bug, analyser
les erreurs, étudier les requêtes, identifier des causes possibles, proposer des
corrections, générer des étapes de reproduction, préparer un ticket.
Ne crée pas de nouvelle API IA payante ; réutilise les capacités existantes si
accessibles. L'assistant ne doit jamais modifier du code ni effectuer un push
GitHub sans autorisation explicite.

------------------------------------------------------------------------
11. PIÈCES JOINTEES (intégration existante côté LouxosLab)
------------------------------------------------------------------------

La route POST /api/v1/tickets/{id}/attachments EST disponible côté LouxosLab
(limite 4 Mio, authentification : Authorization: Bearer llx_… +
X-Louxos-User-Token, Idempotency-Key). L'extension y joigne les captures ou le
rapport lors de l'envoi d'un ticket. {id} est l'identifiant Firestore du
ticket, pas sa clé lisible. Aucun développement supplémentaire n'est requis
côté LouxosLab pour les pièces jointes.

------------------------------------------------------------------------
12. COLLECTE ET CONFIDENTIALITÉ (local-first)
------------------------------------------------------------------------

- La collecte console / réseau / interactions est DÉSACTIVÉE PAR DÉFAUT
  (defaultSettings : collectConsole=false, collectNetwork=false,
  collectInteractions=false). L'utilisateur doit l'activer explicitement dans
  les options.
- Aucune donnée n'est envoyée silencieusement. L'envoi vers LouxosLab requiert
  une action explicite de l'utilisateur.
- Détection automatique des données sensibles (e-mail, téléphone, clé API,
  jeton Bearer, IP, SSN-like) avec masquage irréversible [LABEL MASQUÉ] sur
  les exports. Voir "Preuves de masquage".
- Suppression locale possible des données (LocalDB.reset() +
  chrome.storage.local.clear). Snippets et dossiers restent locaux (IndexedDB,
  jamais transmis sans envoi explicite).

------------------------------------------------------------------------
13. PREUVES DE MASQUAGE (tests automatisés)
------------------------------------------------------------------------

La détection et le masquage des données sensibles sont couverts par des tests
automatisés (tests/privacy.mjs, 36 tests réussis) qui prouvent :
- Détection : e-mails, téléphones, clés API llx_, jetons Bearer, adresses IP,
  identifiants type SSN.
- Masquage irréversible : remplacement par [LABEL MASQUÉ] (ex.
  [ADRESSE E-MAIL MASQUÉ], [CLÉ API / TOKEN MASQUÉ],
  [JETON D'AUTHENTIFICATION (BEARER) MASQUÉ]).
- Masquage récursif d'objets (redactObject) sans altérer l'objet d'origine.
- Détection de paramètres d'URL sensibles (token, api_key, password, session,
  …) sans enregistrer leur valeur.

------------------------------------------------------------------------
14. MODIFICATIONS NÉCESSAIRES CÔTÉ LOUXOSLAB
------------------------------------------------------------------------

Aucune modification n'a été apportée à LouxosLab pendant cette mission (ni
routes, ni Firestore, ni auth, ni tickets, ni sessions).

La route de pièces jointes POST /api/v1/tickets/{id}/attachments étant déjà
disponible, aucun développement supplémentaire n'est strictement requis.
Éventuel développement optionnel côté LouxosLab :
- Assistant IA réutilisable pour l'analyse de rapport.

------------------------------------------------------------------------
15. FICHIERS DE DOCUMENTATION À CONSULTER
------------------------------------------------------------------------

- README.md — présentation, installation, fonctionnalités, limitations.
- LOUXOSLAB_INTEGRATION.md — documentation d'intégration complète (archi, API,
  schémas JSON, authentification, sessions, tickets, erreurs, tests, points de
  vigilance).
- TESTS.md — plan et résultats des tests, dont la suite automatisée avec API
  simulée (84 tests réussis, 0 échec).
- MESSAGE_DE_PASSAGE.md — ce document.
- Le dossier de l'extension contient manifest.json et tous les fichiers JS/
  HTML/CSS. Les tests automatisés sont dans le dossier tests/.

------------------------------------------------------------------------
16. TESTS AUTOMATISÉS AVEC API SIMULÉE
------------------------------------------------------------------------

Aucun binaire Chrome n'étant disponible dans cet environnement de build, une
suite de tests automatisés avec API LouxosLab simulée (aucun appel réseau
réel, aucun secret en clair) a été développée :

- tests/api-simulee.mjs — 25 tests : validateAttachment (limite 4 Mio),
  postAttachment (route POST /api/v1/tickets/{id}/attachments, en-têtes
  Authorization + X-Louxos-User-Token, FormData multipart, Idempotency-Key),
  headers/headersWithUserToken, getApiKey.
- tests/privacy.mjs — 36 tests : détection et masquage des données sensibles
  (preuves de masquage).
- tests/background-handler.mjs — 23 tests : defaultSettings (collecte
  désactivée par défaut), settings:set, queue:remove (suppression
  individuelle), auth:refreshFirebase (renouvellement jeton Firebase).

Lancement : `node tests/runner.mjs` → Résultat : 84 tests réussis, 0 échec.
Ces tests sont à compléter par des tests E2E réels sur une machine disposant
de Chrome (voir TESTS.md, section 12).

------------------------------------------------------------------------
17. ÉTAPES D'INTÉGRATION (pour l'agent LouxosLab)
------------------------------------------------------------------------

1. Vérifier que la clé API et le jeton Firebase fonctionnent depuis
   l'extension (GET /api/v1/me, puis opération de session).
2. Vérifier les endpoints de sessions : start (avec projectId, type,
   testedVersion si QA), pause, resume, stop (avec summary, version).
3. Vérifier la création de ticket : POST /api/v1/tickets avec le rapport dans
   la description et siteId = projet choisi.
4. Vérifier l'ajout de pièce jointe : POST /api/v1/tickets/{id}/attachments
   (≤ 4 Mio, jeton Firebase, Idempotency-Key).
5. Vérifier l'idempotence (même Idempotency-Key → pas de doublon).
6. Vérifier le suivi des tâches asynchrones pour les mises à jour en attente
   d'approbation (GET /api/v1/tasks/{id}).
7. Vérifier la suppression individuelle d'une opération de file
   (queue:remove) et le renouvellement du jeton Firebase
   (auth:refreshFirebase).
8. Tester en situation réelle : session complète → rapport → ticket.

------------------------------------------------------------------------
18. TESTS À EFFECTUER ENTRE LES DEUX SYSTÈMES
------------------------------------------------------------------------

1. Connexion : clé API valide → GET /api/v1/me retourne l'identité et les
   permissions ; affichage "Jeton Firebase : configuré" après saisie du jeton.
2. Projets : GET /api/v1/projects retourne au moins un projet ; il s'affiche
   dans le sélecteur de session.
3. Démarrage de session : POST /api/v1/sessions/start → session active,
   confirmation faisant autorité.
4. Pause/reprise : POST /api/v1/sessions/pause et /resume → état away/online.
5. Renouvellement jeton Firebase : auth:refreshFirebase → session courante
   accessible.
6. Arrêt de session : POST /api/v1/sessions/stop → session enregistrée
   (published).
7. Envoi de rapport : POST /api/v1/tickets → ticket créé (clé ex. ECHO-042),
   rattaché au projet choisi.
8. Pièce jointe : POST /api/v1/tickets/{id}/attachments (≤ 4 Mio) → pièce
   jointe ajoutée au ticket.
9. Idempotence : relancer l'envoi avec la même clé → pas de doublon.
10. File d'attente : opération en attente en cas de perte réseau, retry à la
    reconnexion, suppression individuelle (queue:remove).
11. Déconnexion : clé et jeton supprimés ; envoi indisponible.
12. Collecte désactivée par défaut : aucune donnée collectée tant que
    l'utilisateur ne l'active pas.

------------------------------------------------------------------------
19. POINTS DE VIGILANCE
------------------------------------------------------------------------

- L'extension exige à la fois la clé API (Authorization: Bearer) et le jeton
  Firebase (X-Louxos-User-Token) pour les opérations de sessions et les
  pièces jointes.
- Le jeton Firebase s'obtient depuis l'application LouxosLab (session
  connectée) ; l'utilisateur doit le copier dans l'extension et peut le
  renouveler en cas d'expiration.
- La publication sur le Chrome Web Store est facultative et n'est pas requise
  pour l'installation (chargement non empaqueté).
- Aucun statut HTTP ni méthode de requête réseau n'est accessible via l'API
  Performance publique (aurait nécessité chrome.debugger, non demandé).
- La collecte est désactivée par défaut ; l'utilisateur doit l'activer
  explicitement.

------------------------------------------------------------------------
RÉCAPITULATIF DES 4 CATÉGORIES
------------------------------------------------------------------------

1. Déjà développé dans l'extension (LouxosCorporation Extensions, 8 modules) :
   - Connexion LouxosLab (clé API + jeton Firebase, renouvellement), projets,
     tickets (création, lecture, mise à jour), sessions réelles LouxosLab
     (start/pause/resume/stop/current/list), pièces jointes (≤ 4 Mio),
     captures, éditeur, rapports, exports HTML/JSON, historique local,
     détection/masquage des données sensibles, file d'attente de synchronisation
     avec idempotence et suppression individuelle, snippets et dossiers locaux,
     interface commune (thèmes sombre/clair), 8 modules fonctionnels.

2. Déjà disponible dans LouxosLab :
   - API REST documentée (OpenAPI 3.1.0) avec endpoints projets, tickets,
     pièces jointes, tâches, membres, recherche, santé, et sessions
     (start/pause/resume/stop/current/list) avec schémas vérifiés.
   - Authentification par clé API et jeton Firebase X-Louxos-User-Token.

3. Reste à développer côté LouxosLab :
   - (Optionnel) Assistant IA réutilisable pour l'analyse de rapport.
   - Aucune modification obligatoire : la route de pièces jointes existe déjà.

4. À tester entre les deux systèmes :
   - Connexion, projets, démarrage/pause/reprise/arrêt de session, renouvellement
     jeton Firebase, création de ticket, pièce jointe, idempotence, tâches
     asynchrones d'approbation, suppression individuelle de file, déconnexion,
     perte réseau, collecte désactivée par défaut.

Fin du message. Ce document est également enregistré dans le dépôt de
l'extension sous le nom MESSAGE_DE_PASSAGE.md.
