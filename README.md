# Flowboard

Tableau de bord de productivité personnel : tâches, agenda, suivi de stage, révisions et habitudes. Application web statique, en français, style Notion.

Démo : https://dean-leveneur.github.io/flowboard/

## Fonctionnalités

- **Aujourd'hui** : agenda du jour, tâches du jour, prochaines échéances et candidatures à relancer.
- **Tâches** : listes, projets, priorités, échéances, tâches récurrentes, sous-tâches, filtres et recherche.
- **Agenda** : vues semaine et mois, événements avec lieu, création rapide, import depuis Google Agenda.
- **Stage** : pipeline des candidatures (envoyée, en attente, relance, entretien, refusée) avec dates de relance et notes.
- **Examens** : comptes à rebours et checklists de révision.
- **Habitudes** : suivi simple avec série de jours (course, muay-thaï...).
- **Raccourcis clavier** : `N` nouvelle tâche, `E` nouvel événement, `/` recherche, `1` à `7` pour changer de vue, `D` mode sombre, `Échap` pour fermer.
- **Mode sombre** en option, interface responsive.
- **Export et import JSON** des données.

## Données

Toutes les données sont stockées dans le navigateur (localStorage). Rien n'est envoyé ailleurs, sauf la synchro Google si vous l'activez. L'appli fonctionne hors-ligne.

Au premier lancement, des données de démo fictives sont affichées pour montrer l'appli. Les réglages permettent de les réinitialiser ou de tout effacer pour repartir de zéro.

## Lancer en local

Aucune étape de build, aucun serveur obligatoire : ouvrez simplement `index.html` dans un navigateur, ou servez le dossier en local :

```bash
npm start
# puis ouvrir http://localhost:8000
```

## Synchro Google (optionnelle)

La synchro lit vos agendas et vos listes de tâches Google (lecture seule, rien n'est écrit dans votre compte). Sans identifiant client, l'appli fonctionne entièrement en local.

1. Dans Google Cloud Console, créez un projet puis activez les API **Google Calendar** et **Google Tasks**.
2. Créez un identifiant OAuth 2.0 de type **Application Web**.
3. Dans les origines JavaScript autorisées, ajoutez :
   - `http://localhost:8000`
   - `https://dean-leveneur.github.io`
4. Copiez l'identifiant client dans `js/config.js` (constante `GOOGLE_CLIENT_ID`). Ne mettez jamais de secret dans le code.
5. Dans Flowboard, ouvrez Réglages, connectez-vous à Google, puis importez les événements ou les tâches.

## Tests

La logique (tâches, agenda, pipeline de stage, habitudes, export et import) est testée avec le test runner intégré de Node (`node:test`, sans dépendance). L'interface graphique n'est pas testée, seulement la logique.

```bash
npm test
```

Un workflow GitHub Actions (`.github/workflows/test.yml`) lance les tests à chaque push et à chaque pull request.

## Structure du projet

```text
index.html              Page principale
css/style.css           Styles (clair et sombre)
js/app.js               Interface et vues
js/logic.js             Logique pure (testée)
js/store.js             Persistance (localStorage, export et import)
js/demo.js              Données de démo
js/config.js            Identifiant client Google (vide par défaut)
js/google.js            Synchro Google Agenda et Google Tasks
tests/logic.test.js     Tests unitaires
```

## Déployer sur GitHub Pages

Réglages du dépôt > Pages > Source : déployer depuis la branche `main`, dossier racine (`/`). La démo est ensuite disponible à l'adresse indiquée en haut de ce README.

## Pour une v2

- Synchronisation bidirectionnelle avec Google Agenda et Google Tasks (création et modification depuis Flowboard).
- Notifications de rappel pour les échéances et les relances.
- Statistiques hebdomadaires (tâches terminées, séries d'habitudes).
- Glisser-déposer pour déplacer une candidature dans le pipeline.
- Mode focus (minuteur Pomodoro) lié aux tâches.

## Licence

MIT.
