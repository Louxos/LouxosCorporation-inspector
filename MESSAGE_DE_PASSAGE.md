MESSAGE À TRANSMETTRE À L'AGENT LOUXOSLAB
==========================================

Objet : Intégration de LouxosCorporation Inspector avec LouxosLab

Ce message est prêt à être copié-collé dans le chat de l'agent LouxosLab. Il
résume tout ce qui a été développé côté extension, ce qui est déjà disponible
côté LouxosLab, ce qui reste à développer côté LouxosLab, et ce qui doit être
testé entre les deux systèmes. Aucune information n'est à deviner.

------------------------------------------------------------------------
1. PRÉSENTATION DE LOUXOSCORPORATION INSPECTOR
------------------------------------------------------------------------

LouxosCorporation Inspector est une extension Google Chrome (Manifest V3)
gratuite, locale-first et professionnelle de diagnostic, d'inspection,
d'enregistrement et d'analyse technique des applications et sites web.
Elle reprend le workflow de Jam.dev et s'intègre à l'écosystème LouxosCorporation,
notamment à LouxosLab (https://louxos-lab.netlify.app).

L'extension permet à un utilisateur de :
- Se connecter à LouxosLab (clé API llx_… + jeton Firebase X-Louxos-User-Token).
- Démarrer une véritable session LouxosLab associée à un projet.
- Naviguer sur le site cible pendant que l'extension collecte en local :
  erreurs console JavaScript, ressources réseau, interactions (clics,
  changements d'URL, défilement), environnement technique.
- Réaliser des captures d'onglet, les annoter et y appliquer des protections
  irréversibles (flou, pixelisation, masque opaque) via l'éditeur intégré.
- Préparer un rapport de session (résumé, captures, erreurs, ressources,
  étapes de reproduction, commentaires) et l'exporter en HTML autonome ou JSON.
- Envoyer le rapport à LouxosLab sous forme de ticket rattaché au projet.

Philosophie : local-first. Rien n'est transmis à LouxosLab sans action
explicite de l'utilisateur. Les données restent sur le poste jusqu'à l'envoi.

------------------------------------------------------------------------
2. FONCTIONNEMENT GÉNÉRAL
------------------------------------------------------------------------

Mode session :
1. L'utilisateur ouvre la popup de l'extension.
2. Il configure sa clé API LouxosLab et son jeton Firebase (X-Louxos-User-Token).
3. Il sélectionne un projet et démarre une session via POST /api/v1/sessions/start.
   Seule la confirmation de LouxosLab fait foi (état de référence).
4. Il navigue normalement. L'extension collecte les infos techniques en arrière-plan.
5. Il peut capturer l'onglet, annoter, flouter des données sensibles.
6. Il peut mettre en pause (POST /api/v1/sessions/pause) ou reprendre
   (POST /api/v1/sessions/resume) si le système LouxosLab le permet.
7. Il arrête la session (POST /api/v1/sessions/stop) avec un résumé et une version.
   LouxosLab enregistre la session (champ published).
8. L'extension prépare un rapport complet ; l'utilisateur vérifie et choisit ce
   qu'il transmet.
9. Le rapport est envoyé à LouxosLab sous forme de ticket (POST /api/v1/tickets).

Mode capture rapide :
- Capture d'onglet sans session, éditeur, rapport autonome, envoi optionnel à
  LouxosLab (ticket). Ne crée jamais automatiquement une session LouxosLab.

------------------------------------------------------------------------
3. ARCHITECTURE TECHNIQUE
------------------------------------------------------------------------

Manifest V3, dossier directement chargeable dans Chrome ("Charger l'extension
non empaquetée"). Aucune compilation requise.

Fichiers clés :
- manifest.json — déclaration (permissions : storage, tabs, activeTab, scripting,
  host_permissions limité à https://louxos-lab.netlify.app/*)
- background/api.js — client API LouxosLab (fetch, bearer auth, header
  X-Louxos-User-Token pour les sessions, idempotence)
- background/background.js — service worker : auth, proxy API, file d'attente de
  synchronisation locale avec idempotence, routage des messages
- popup/ — interface principale (popup Chrome)
- options/ — page de paramètres complète (connexion, collecte, confidentialité,
  stockage, avancé)
- content/content.js — script de collecte dans les pages visitées (console,
  réseau, interactions, environnement) ; aucun contenu de champ de saisie
- editor/ — éditeur de captures (canvas : dessin, flèches, rectangles, cercles,
  texte, surlignage, recadrage, redimensionnement, floutage libre/rect/cercle,
  pixelisation, masque opaque, annuler/rétablir)
- storage/db.js — couche IndexedDB (sessions, captures, rapports, console,
  réseau, événements)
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
- Déconnexion disponible à tout moment (suppression de la clé et du jeton).
- En cas d'erreur 401/403, la clé est rejetée et l'utilisateur en est informé.

------------------------------------------------------------------------
5. API UTILISÉES (vérifiées sur openapi.json, https://louxos-lab.netlify.app/openapi.json)
------------------------------------------------------------------------

Base : https://louxos-lab.netlify.app (OpenAPI 3.1.0, version 1.0.0).
Authentification : Authorization: Bearer llx_… (+ X-Louxos-User-Token pour les
sessions). Format d'erreur : { requestId, error: { code, message } }.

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
- Ne sont JAMAIS transmis automatiquement : corps requêtes/réponses, cookies,
  tokens, en-têtes d'authentification, contenu des champs de saisie.

Reçues de LouxosLab :
- GET /api/v1/me : identité, permissions, limites de taux.
- GET /api/v1/projects : liste des projets (id, nom, préfixe, catégorie, URL,
  statut).
- POST /api/v1/tickets → { ticket: { id, key, … } } : preuve d'envoi affichée
  à l'utilisateur.
- PATCH /api/v1/tickets/{id} → { ticket, approvalId, taskId, status } :
  suivi des mises à jour en attente d'approbation via /api/v1/tasks/{id}.
- Routes de sessions → ActiveSession / Session (état de référence faisant
  autorité).

Données protégées : détection automatique des données sensibles dans la console,
le réseau, le DOM et les rapports ; masquages irréversibles sur les exports
(PNG, HTML, JSON).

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
11. PIÈCES JOINTEES
------------------------------------------------------------------------

Le schéma TicketCreate vérifié ne comporte aucun champ de pièce jointe et
aucune route d'upload n'est documentée. L'extension ne peut donc pas joindre
automatiquement captures ou rapports au ticket. Les captures et le rapport
complet restent disponibles via export local (HTML/JSON) ; l'utilisateur peut
les joindre manuellement si besoin.
Développement nécessaire côté LouxosLab : route d'upload de pièce jointe liée
à un ticket (multipart).

------------------------------------------------------------------------
12. MODIFICATIONS NÉCESSAIRES CÔTÉ LOUXOSLAB
------------------------------------------------------------------------

Aucune modification n'a été apportée à LouxosLab pendant cette mission.
Éventuels développements côté LouxosLab :
1. Pièces jointes : route d'upload de captures/rapports liée à un ticket.
2. (Optionnel) Assistant IA : capacité d'analyse de rapport réutilisable.

------------------------------------------------------------------------
13. FICHIERS DE DOCUMENTATION À CONSULTER
------------------------------------------------------------------------

- README.md — présentation, installation, fonctionnalités, limitations.
- LOUXOSLAB_INTEGRATION.md — documentation d'intégration complète (archi, API,
  schémas JSON, authentification, sessions, tickets, erreurs, tests, points de
  vigilance).
- TESTS.md — plan et résultats des tests.
- Le dossier de l'extension contient manifest.json et tous les fichiers JS/HTML/CSS.

------------------------------------------------------------------------
14. ÉTAPES D'INTÉGRATION (pour l'agent LouxosLab)
------------------------------------------------------------------------

1. Vérifier que la clé API et le jeton Firebase fonctionnent depuis
   l'extension (GET /api/v1/me, puis opération de session).
2. Vérifier les endpoints de sessions : start (avec projectId, type,
   testedVersion si QA), pause, resume, stop (avec summary, version).
3. Vérifier la création de ticket : POST /api/v1/tickets avec le rapport dans
   la description et siteId = projet choisi.
4. Vérifier l'idempotence (même Idempotency-Key → pas de doublon).
5. Vérifier le suivi des tâches asynchrones pour les mises à jour en attente
   d'approbation (GET /api/v1/tasks/{id}).
6. Tester en situation réelle : session complète → rapport → ticket.

------------------------------------------------------------------------
15. TESTS À EFFECTUER ENTRE LES DEUX SYSTÈMES
------------------------------------------------------------------------

1. Connexion : clé API valide → GET /api/v1/me retourne l'identité et les
   permissions.
2. Projets : GET /api/v1/projects retourne au moins un projet ; il s'affiche
   dans le sélecteur de session.
3. Démarrage de session : POST /api/v1/sessions/start → session active,
   confirmation faisant autorité.
4. Pause/reprise : POST /api/v1/sessions/pause et /resume → état away/online.
5. Arrêt de session : POST /api/v1/sessions/stop → session enregistrée
   (published).
6. Envoi de rapport : POST /api/v1/tickets → ticket créé (clé ex. ECHO-042),
   rattaché au projet choisi.
7. Idempotence : relancer l'envoi avec la même clé → pas de doublon.
8. Déconnexion : clé et jeton supprimés ; envoi indisponible.
9. Perte réseau : opération en file d'attente, retry à la reconnexion.

------------------------------------------------------------------------
16. POINTS DE VIGILANCE
------------------------------------------------------------------------

- L'extension exige à la fois la clé API (Authorization: Bearer) et le jeton
  Firebase (X-Louxos-User-Token) pour les opérations de sessions.
- Le jeton Firebase s'obtient depuis l'application LouxosLab (session
  connectée) ; l'utilisateur doit le copier dans l'extension.
- Aucun statut HTTP ni méthode de requête réseau n'est accessible via l'API
  Performance publique (aurait nécessité chrome.debugger, non demandé).
- La publication sur le Chrome Web Store est facultative et n'est pas
  requise pour l'installation (chargement non empaqueté).

------------------------------------------------------------------------
RÉCAPITULATIF DES 4 CATÉGORIES
------------------------------------------------------------------------

1. Déjà développé dans l'extension :
   - Connexion LouxosLab (clé API + jeton Firebase), projets, tickets
     (création, lecture, mise à jour), sessions réelles LouxosLab
     (start/pause/resume/stop/current/list), captures, éditeur, rapports,
     exports HTML/JSON, historique local, détection/masquage des données
     sensibles, file d'attente de synchronisation avec idempotence.

2. Déjà disponible dans LouxosLab :
   - API REST documentée (OpenAPI 3.1.0) avec endpoints projets, tickets,
     tâches, membres, recherche, santé, et désormais sessions
     (start/pause/resume/stop/current/list) avec schémas vérifiés.
   - Authentification par clé API et jeton Firebase X-Louxos-User-Token.

3. Reste à développer côté LouxosLab :
   - Route d'upload de pièce jointe liée à un ticket (pour joindre captures/rapports).
   - (Optionnel) Assistant IA réutilisable pour l'analyse de rapport.

4. À tester entre les deux systèmes :
   - Connexion, projets, démarrage/pause/reprise/arrêt de session, création de
     ticket, idempotence, tâches asynchrones d'approbation, déconnexion, perte
     réseau.

Fin du message. Ce document est également enregistré dans le dépôt de
l'extension sous le nom MESSAGE_DE_PASSAGE.md.
