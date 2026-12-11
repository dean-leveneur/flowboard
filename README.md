# Flowboard

Tableau de bord de productivité personnel : tâches, agenda, suivi de stage, révisions et habitudes. Application web statique, en français, style Notion.

Site : https://dean-leveneur.github.io/flowboard/

## Fonctionnalités

- **Aujourd'hui** : agenda du jour, tâches du jour, prochaines échéances et candidatures à relancer. Au premier lancement, un message d'accueil explique par où commencer.
- **Tâches** : listes, projets, priorités, échéances, tâches récurrentes, sous-tâches, filtres et recherche.
- **Agenda** : vues semaine et mois, événements avec lieu, création rapide.
- **Stage** : pipeline des candidatures (envoyée, en attente, relance, entretien, refusée) avec dates de relance et notes.
- **Examens** : comptes à rebours et checklists de révision.
- **Habitudes** : suivi simple avec série de jours (course, muay-thaï...).
- **Synchronisation Google bidirectionnelle** (Agenda et Tasks) : créer, modifier ou supprimer dans Flowboard ou dans Google, la synchro aligne les deux.
- **Raccourcis clavier** : `N` nouvelle tâche, `E` nouvel événement, `/` recherche, `1` à `7` pour changer de vue, `D` mode sombre, `Échap` pour fermer.
- **Mode sombre** en option, interface responsive.
- **Export et import JSON** des données.

## Données

Aucune donnée d'exemple : au premier lancement, Flowboard démarre vide. Toutes les données sont stockées dans le navigateur (localStorage, clé versionnée `flowboard.v2`) et retrouvées à chaque visite. L'appli fonctionne hors-ligne et sans compte.

La persistance est durcie : validation au chargement, migration automatique depuis l'ancien format, sauvegarde de la valeur précédente avant chaque écriture, et si les données stockées sont illisibles, elles sont mises de côté (téléchargeables depuis les réglages) au lieu d'être perdues en silence. Le bouton « Tout effacer (réinitialiser) » des réglages supprime toutes les données locales.

## Lancer en local

Aucune étape de build, aucun serveur obligatoire : ouvrez simplement `index.html` dans un navigateur, ou servez le dossier en local :

```bash
npm start
# puis ouvrir http://localhost:8000
```

## Synchro Google (optionnelle)

La synchro est bidirectionnelle : les tâches et événements créés, modifiés ou supprimés dans Flowboard sont reportés dans Google Agenda et Google Tasks, et inversement. Sans identifiant client, l'appli fonctionne entièrement en local et le dit dans les réglages.

L'identifiant client OAuth se saisit dans l'écran **Réglages** de Flowboard, section « Synchronisation Google ». Il est stocké uniquement dans votre navigateur, jamais dans le code.

Pour créer cet identifiant :

1. Dans [Google Cloud Console](https://console.cloud.google.com/), créez un projet (par exemple « Flowboard »).
2. Dans « API et services » puis « Bibliothèque », activez **Google Calendar API** et **Google Tasks API**.
3. Dans « API et services » puis « Écran de consentement OAuth », choisissez le type « Externe », renseignez le nom de l'application et votre e-mail, puis ajoutez votre compte Google comme utilisateur test.
4. Dans « API et services » puis « Identifiants », créez un identifiant OAuth 2.0 de type **Application Web**.
5. Dans « Origines JavaScript autorisées », ajoutez :
   - `https://dean-leveneur.github.io`
   - `http://localhost:8000` (si vous lancez Flowboard en local)
6. Copiez l'identifiant client, collez-le dans Flowboard (Réglages, section Synchronisation Google), enregistrez, puis cliquez sur « Connecter Google » et « Synchroniser maintenant ».

L'identifiant client n'est pas un secret. Flowboard demande l'accès en lecture à vos agendas, en écriture aux événements et aux tâches.

### Comment la synchro tranche les conflits

- Chaque tâche et événement synchronisé porte un identifiant Google et une date de dernière modification.
- Si un seul côté a changé depuis la dernière synchro, ce côté gagne.
- Si les deux côtés ont changé, la modification la plus récente gagne.
- Un élément supprimé côté Google est supprimé en local, sauf s'il a été modifié en local depuis la dernière synchro : il est alors recréé côté Google pour ne rien perdre.
- Un élément supprimé en local est supprimé côté Google à la prochaine synchro.
- Si la synchro échoue (réseau, session expirée, refus Google), les données locales sont conservées, l'erreur est affichée dans les réglages, et relancer la synchro ne crée pas de doublons.
- Les agendas partagés en lecture seule sont affichés mais non modifiables dans Flowboard.
- Les événements sont synchronisés sur une fenêtre de 30 jours en arrière à 1 an en avant.
- Priorités, projets, récurrences et sous-tâches n'existent pas dans Google Tasks : ils restent locaux et ne sont jamais écrasés par la synchro. Les sous-tâches Google ne sont pas importées.

## Tests

La logique (tâches, agenda, pipeline de stage, habitudes, export et import, fusion de la synchro, migration et persistance) est testée avec le test runner intégré de Node (`node:test`, sans dépendance). L'interface graphique n'est pas testée unitairement, seulement la logique.

```bash
npm test
```

Un workflow GitHub Actions (`.github/workflows/test.yml`) lance les tests à chaque push et à chaque pull request.

## Structure du projet

```text
index.html              Page principale
css/style.css           Styles (clair et sombre)
js/app.js               Interface, vues et orchestration de la synchro
js/logic.js             Logique pure (testée)
js/sync.js              Fusion et conversions Google (testées)
js/store.js             Persistance durcie (localStorage, migration, sauvegarde)
js/config.js            Constantes de la synchro Google (aucun secret)
js/google.js            Appels aux API Google Agenda et Google Tasks
tests/logic.test.js     Tests de la logique
tests/sync.test.js      Tests de la fusion et des conversions
tests/store.test.js     Tests de la persistance et de la migration
```

## Déployer sur GitHub Pages

Réglages du dépôt > Pages > Source : déployer depuis la branche `main`, dossier racine (`/`). Le site est ensuite disponible à l'adresse indiquée en haut de ce README.

## Pour une v3

- Notifications de rappel pour les échéances et les relances.
- Statistiques hebdomadaires (tâches terminées, séries d'habitudes).
- Glisser-déposer pour déplacer une candidature dans le pipeline.
- Mode focus (minuteur Pomodoro) lié aux tâches.

## Licence

MIT.
