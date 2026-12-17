# LouxosCorporation Inspector

Extension Google Chrome (Manifest V3) de diagnostic, d'inspection, d'enregistrement
et d'analyse technique des applications et sites web. Conçue pour l'écosystème
LouxosCorporation et prête à s'intégrer à LouxosLab.

## Statut

Version 1.0.0 — socle fonctionnel livré : connexion LouxosLab, sessions locales,
capture d'onglet avec éditeur (annotations + floutages irréversibles), collecte
console/réseau/interactions, rapports (export HTML autonome et JSON), historique
local, envoi de rapports vers LouxosLab sous forme de tickets.

## Philosophie

- **Gratuit** : aucun abonnement, aucune API payante, aucun hébergement payant.
- **Local-first** : collecte et stockage locaux par défaut ; rien n'est envoyé
  silencieusement ; l'utilisateur choisit ce qui est transmis.
- **Confidentialité** : détection automatique des données sensibles
  (e-mails, téléphones, clés API, jetons Bearer, numéros de sécurité sociale,
  adresses IP) ; masquages irréversibles sur les fichiers exportés.
- **Aucune fausse fonctionnalité** : ce qui est présenté fonctionne réellement.

## Installation (chargement non empaqueté)

1. Télécharger le dossier de l'extension (ce dépôt).
2. Ouvrir Google Chrome, aller sur `chrome://extensions`.
3. Activer le **Mode développeur** (toggle en haut à droite).
4. Cliquer sur **Charger l'extension non empaquetée**.
5. Sélectionner le dossier contenant `manifest.json`.
6. L'extension apparaît dans Chrome ; l'icône s'ajoute à la barre d'outils.

Mise à jour : remplacer les fichiers, puis **Recharger** l'extension depuis
`chrome://extensions`.

## Fonctionnalités (v1.0.0)

| Domaine | Ce qui est implémenté |
|---|---|
| Connexion LouxosLab | Clé API `llx_…`, vérification via `/api/v1/me`, liste des projets |
| Sessions | Démarrage/arrêt de session locale associée à un projet, chronomètre |
| Capture rapide | Capture d'onglet sans session, éditeur, rapport autonome |
| Éditeur de captures | Dessin, flèches, rectangles, cercles, texte, surlignage, recadrage, redimensionnement, floutage libre/rect/cercle, pixelisation, masque opaque, annuler/rétablir |
| Console JS | Interception log/info/warn/error, erreurs non interceptées, promesses rejetées, stack traces |
| Réseau | Ressources (Performance API) : URL, type, durée, taille, domaine |
| Interactions | Clics, changements d'URL, défilement (horodatés, aucun contenu de saisie) |
| Environnement | Navigateur, OS, résolution, langue, fuseau horaire, URL, titre |
| Rapports | Résumé, captures, console, réseau, étapes de reproduction, commentaires |
| Exports | HTML autonome et JSON, téléchargeables |
| Historique local | Liste des rapports, réexport JSON, suppression irréversible |
| Intégration LouxosLab | Création de ticket (`POST /api/v1/tickets`) avec le rapport dans la description, file d'attente de synchronisation avec idempotence |

## Limitations connues (documentées)

- **Sessions LouxosLab** : l'API publique documentée de LouxosLab
  (`openapi.json`) ne contient **aucun endpoint de sessions**. L'extension gère
  donc des sessions *locales* et les envoie à LouxosLab sous forme de tickets.
  Une intégration réelle du système de sessions LouxosLab nécessite des
  endpoints côté LouxosLab (à prévoir par l'agent LouxosLab — voir
  `LOUXOSLAB_INTEGRATION.md`).
- **Statut HTTP / méthode des requêtes** : non accessibles via l'API Performance
  publique ; auraient nécessité `chrome.debugger` (permission sensible, non
  demandée par défaut).
- **Pièces jointes** : l'API TicketCreate documentée ne comporte pas de champ de
  pièce jointe ; les captures restent disponibles via export local.
- **Tests en direct** : aucun binaire Chrome/Chromium n'était disponible dans
  cet environnement de build ; les tests E2E réels sont à effectuer sur une
  machine avec Chrome (voir `TESTS.md`).

## Documentation associée

- `LOUXOSLAB_INTEGRATION.md` — documentation d'intégration destinée à l'agent LouxosLab (archi, API, schémas JSON, étapes d'intégration, tests, points de vigilance).
- `TESTS.md` — plan de tests et résultats.

## Dossier livrable

Le dossier à charger dans Chrome contient : `manifest.json`, tous les fichiers
JavaScript/HTML/CSS, les icônes et ce README. Aucune compilation requise.
