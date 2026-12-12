# Flowboard

Tableau de bord de productivité personnel : tâches, agenda, suivi de stage, révisions et habitudes. Application web statique, en français, style Notion, **100 % locale** : aucune synchronisation, aucun compte, rien ne sort du navigateur.

Site : https://dean-leveneur.github.io/flowboard/

## Fonctionnalités

- **Aujourd'hui** : agenda du jour, tâches du jour, prochaines échéances et candidatures à relancer. Au premier lancement, un message d'accueil explique par où commencer.
- **Tâches** : listes, projets, priorités, échéances, tâches récurrentes, sous-tâches, filtres et recherche.
- **Agenda** : grille horaire façon Notion Calendar / Google Calendar. Vues jour et semaine avec les événements en blocs positionnés selon leurs heures, ligne « journée entière », indicateur de l'heure actuelle, événements qui se chevauchent côte à côte. Clic sur un créneau vide pour créer un événement à cette heure, clic sur un événement pour l'éditer ou le supprimer, glisser-déposer pour le déplacer. Vue mois avec création au clic sur un jour.
- **Stage** : pipeline des candidatures (envoyée, en attente, relance, entretien, refusée) avec dates de relance et notes.
- **Examens** : comptes à rebours et checklists de révision.
- **Habitudes** : suivi simple avec série de jours (course, muay-thaï...).
- **Raccourcis clavier** : `N` nouvelle tâche, `E` nouvel événement, `/` recherche, `1` à `7` pour changer de vue, `D` mode sombre, `Échap` pour fermer.
- **Mode sombre** en option, interface responsive.
- **Export et import JSON** des données, pour changer d'appareil ou faire une sauvegarde.

## Données : 100 % locales

Aucune donnée d'exemple : au premier lancement, Flowboard démarre vide. Toutes les données sont stockées dans le navigateur (localStorage, clé versionnée `flowboard.v3`) et retrouvées à chaque visite. Il n'y a ni compte, ni synchronisation, ni envoi vers un serveur : l'appli fonctionne hors-ligne et les données restent dans le navigateur.

La persistance est durcie : validation au chargement, migration automatique depuis les anciens formats (les champs de l'ancienne synchro Google sont retirés au passage, les données sont conservées), sauvegarde de la valeur précédente avant chaque écriture, et si les données stockées sont illisibles, elles sont mises de côté (téléchargeables depuis les réglages) au lieu d'être perdues en silence. Le bouton « Tout effacer (réinitialiser) » des réglages supprime toutes les données locales.

Pour déplacer les données vers un autre appareil ou navigateur : exportez le JSON depuis les réglages, puis importez le fichier sur l'autre appareil. Pensez aussi à exporter de temps en temps, comme sauvegarde, car effacer les données du navigateur efface aussi Flowboard.

## Lancer en local

Aucune étape de build, aucun serveur obligatoire : ouvrez simplement `index.html` dans un navigateur, ou servez le dossier en local :

```bash
npm start
# puis ouvrir http://localhost:8000
```

## Tests

La logique (tâches, disposition de l'agenda dans la grille horaire, pipeline de stage, habitudes, export et import, migration et persistance) est testée avec le test runner intégré de Node (`node:test`, sans dépendance). L'interface graphique n'est pas testée unitairement, seulement la logique.

```bash
npm test
```

Un workflow GitHub Actions (`.github/workflows/test.yml`) lance les tests à chaque push et à chaque pull request.

## Structure du projet

```text
index.html              Page principale
css/style.css           Styles (clair et sombre, grille agenda)
js/app.js               Interface et vues (dont la grille horaire et le glisser-déposer)
js/logic.js             Logique pure (testée), dont la disposition des événements
js/store.js             Persistance durcie (localStorage, migration, sauvegarde)
tests/logic.test.js     Tests de la logique
tests/agenda.test.js    Tests de la disposition de l'agenda
tests/store.test.js     Tests de la persistance et de la migration
```

## Déployer sur GitHub Pages

Réglages du dépôt > Pages > Source : déployer depuis la branche `main`, dossier racine (`/`). Le site est ensuite disponible à l'adresse indiquée en haut de ce README.

## Pour la suite

- Notifications de rappel pour les échéances et les relances.
- Statistiques hebdomadaires (tâches terminées, séries d'habitudes).
- Redimensionner un événement dans la grille pour changer sa durée.
- Mode focus (minuteur Pomodoro) lié aux tâches.

## Licence

MIT.
