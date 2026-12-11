// Flowboard - configuration de la synchro Google (js/config.js)
// L'identifiant client OAuth n'est pas dans le code : il est saisi dans
// l'écran Réglages et stocké dans le navigateur (localStorage).
// Ce fichier ne contient que les constantes publiques de la synchro.
// Ne jamais mettre de secret ici.

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/tasks",
].join(" ");

// Origines JavaScript autorisées à déclarer dans Google Cloud Console :
// - https://dean-leveneur.github.io (site GitHub Pages)
// - http://localhost:8000 (développement local)
export const GOOGLE_ORIGINS = [
  "https://dean-leveneur.github.io",
  "http://localhost:8000",
];
