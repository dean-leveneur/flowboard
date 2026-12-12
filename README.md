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
- **Mobile** : navigation basse fixe à 5 entrées (Aujourd'hui, Tâches, Agenda, Stage, Plus), les vues Examens, Habitudes et Réglages dans la feuille « Plus ». La barre est ancrée au bas de l'écran dans un shell 100dvh à défilement interne : elle ne bouge ni au défilement ni à l'ouverture du clavier (masquée pendant la saisie). Ajout dans le contexte de chaque vue (champ d'ajout rapide pour les tâches, tap sur un créneau de l'agenda pour un événement, bouton propre à chaque vue, sans bouton d'ajout persistant sur toutes les pages), agenda en fenêtre de 3 jours lisible sans défilement horizontal, appui long puis glisser pour déplacer un événement au tactile, modales en feuille basse.
- **Mode sombre** en option, interface responsive.
- **Export et import JSON** des données, pour changer d'appareil ou faire une sauvegarde.

## Comment ce projet a été construit

Flowboard est mon tableau de bord de productivité personnel : to-do list, agenda, suivi de mes candidatures de stage, examens, habitudes, raccourcis clavier et mode sombre. Je voulais un outil à moi, simple, qui regroupe ce que je consulte tous les jours sans compte ni serveur.

Le projet a été construit avec l'aide d'une IA, sous ma direction. Je définis le besoin et les choix, l'IA produit une première version, puis je relis, je teste et je corrige. Ce qui est en ligne, je sais l'expliquer.

Choix d'architecture :

- Appli web sans serveur, sans framework et sans étape de build : HTML, CSS et JavaScript vanilla, déployée sur GitHub Pages. Démo : https://dean-leveneur.github.io/flowboard/
- Trois fichiers JavaScript : `js/logic.js` pour la logique pure (dates, filtres, récurrence, disposition de l'agenda), testable par Node sans navigateur ; `js/store.js` pour la persistance ; `js/app.js` pour l'interface.
- État unique (tâches, événements, candidatures, examens, habitudes, réglages) sérialisé en JSON dans le localStorage, sous une clé versionnée. Migration automatique quand le format change, copie de sauvegarde avant chaque écriture, données corrompues mises de côté au lieu d'être perdues. Export et import JSON pour déplacer les données entre appareils.
- Agenda en grille horaire, vues semaine, jour et mois : les événements sont des blocs positionnés selon leurs heures, ceux qui se chevauchent sont répartis en colonnes côte à côte, clic sur un créneau pour créer, glisser-déposer pour déplacer.

Ce que la relecture et les tests ont attrapé ou fait changer :

- Un bug trouvé en test : changer la date de début d'un événement sans toucher sa date de fin pouvait rendre la fin antérieure au début et masquer l'événement. La fin est maintenant alignée à l'enregistrement, et le cas est couvert par un test.
- La première version démarrait avec des données d'exemple. Je les ai fait retirer : l'appli démarre vide, et les anciennes données fictives sont purgées automatiquement à la migration, sans toucher aux données réelles.
- L'agenda initial ne me convenait pas. Il a été refondu à ma demande en grille horaire façon Google Calendar, avec la disposition des chevauchements en logique pure testée.

51 tests unitaires couvrent la logique, la persistance et la disposition de l'agenda. Ils tournent en intégration continue à chaque poussée.

## Données : 100 % locales

Aucune donnée d'exemple : au premier lancement, Flowboard démarre vide. Toutes les données sont stockées dans le navigateur (localStorage, clé versionnée `flowboard.v3`) et retrouvées à chaque visite. Il n'y a ni compte, ni synchronisation, ni envoi vers un serveur : l'appli fonctionne hors-ligne et les données restent dans le navigateur.

La persistance est durcie : validation au chargement, migration automatique depuis les anciens formats (les données sont conservées), sauvegarde de la valeur précédente avant chaque écriture, et si les données stockées sont illisibles, elles sont mises de côté (téléchargeables depuis les réglages) au lieu d'être perdues en silence. Le bouton « Tout effacer (réinitialiser) » des réglages supprime toutes les données locales.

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
