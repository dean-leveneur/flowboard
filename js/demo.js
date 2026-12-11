// Flowboard - données de démo (js/demo.js)
// Données fictives, affichées au premier lancement pour montrer l'appli.
// Le bouton "Réinitialiser la démo" dans les réglages les restaure,
// "Tout effacer" repart d'un état vide.

import { uid } from "./logic.js";

export function demoState() {
  const today = new Date();
  const iso = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  };

  return {
    version: 1,
    tasks: [
      {
        id: uid(), title: "Réviser le chapitre 4 (boucles et récursivité)", notes: "Faire les exercices 4.1 à 4.5.",
        list: "Études", project: "Cours", priority: "haute", due: iso(0), done: false, doneAt: null,
        recurring: null, subtasks: [
          { id: uid(), title: "Relire le cours", done: true },
          { id: uid(), title: "Faire les exercices", done: false },
        ], createdAt: iso(-2),
      },
      {
        id: uid(), title: "Courir 5 km", notes: "",
        list: "Sport", project: "", priority: "moyenne", due: iso(0), done: false, doneAt: null,
        recurring: { freq: "weekly", interval: 1 }, subtasks: [], createdAt: iso(-3),
      },
      {
        id: uid(), title: "Préparer la présentation du projet", notes: "10 minutes, 8 diapositives maximum.",
        list: "Études", project: "Projet", priority: "haute", due: iso(2), done: false, doneAt: null,
        recurring: null, subtasks: [], createdAt: iso(-1),
      },
      {
        id: uid(), title: "Relire les notes de la réunion d'équipe", notes: "",
        list: "Perso", project: "", priority: "basse", due: iso(-1), done: false, doneAt: null,
        recurring: null, subtasks: [], createdAt: iso(-4),
      },
      {
        id: uid(), title: "Acheter des piles pour la souris", notes: "",
        list: "Perso", project: "", priority: "basse", due: null, done: true, doneAt: iso(-1),
        recurring: null, subtasks: [], createdAt: iso(-5),
      },
    ],
    events: [
      {
        id: uid(), title: "Cours de mathématiques", start: iso(0), end: iso(0),
        startTime: "10:00", endTime: "12:00", allDay: false, location: "Salle 204",
        notes: "Chapitre 5 : intégrales.", googleId: null, calendarId: null,
      },
      {
        id: uid(), title: "Entraînement de course", start: iso(0), end: iso(0),
        startTime: "18:30", endTime: "19:30", allDay: false, location: "Parc de la Tête d'Or",
        notes: "", googleId: null, calendarId: null,
      },
      {
        id: uid(), title: "Partiel de mathématiques", start: iso(5), end: iso(5),
        startTime: "08:30", endTime: "10:30", allDay: false, location: "Amphi A",
        notes: "Réviser les chapitres 1 à 5.", googleId: null, calendarId: null,
      },
      {
        id: uid(), title: "Week-end en famille", start: iso(6), end: iso(7),
        startTime: "", endTime: "", allDay: true, location: "",
        notes: "", googleId: null, calendarId: null,
      },
    ],
    applications: [
      {
        id: uid(), company: "Entreprise Exemple", role: "Stage Développeur Web",
        status: "en attente", sentDate: iso(-9), followUpDate: iso(0),
        notes: "Offre vue sur le site carrières. Contact : Mme Exemple (RH).",
        link: "https://example.com/offre-stage",
      },
      {
        id: uid(), company: "Société Démo", role: "Stage Data Analyst",
        status: "envoyée", sentDate: iso(-2), followUpDate: iso(12),
        notes: "", link: "",
      },
    ],
    exams: [
      {
        id: uid(), title: "Partiel de mathématiques", date: iso(5), time: "08:30",
        location: "Amphi A",
        checklist: [
          { id: uid(), title: "Relire le chapitre 3", done: true },
          { id: uid(), title: "Refaire les exercices types", done: false },
          { id: uid(), title: "Faire un sujet d'annale en temps limité", done: false },
        ],
      },
      {
        id: uid(), title: "QCM de programmation", date: iso(9), time: "14:00",
        location: "Salle info 12",
        checklist: [
          { id: uid(), title: "Revoir les boucles et la récursivité", done: false },
          { id: uid(), title: "Tester le simulateur en ligne", done: false },
        ],
      },
    ],
    habits: [
      { id: uid(), name: "Course à pied", color: "#2f80ed", days: { [iso(0)]: true, [iso(-1)]: true, [iso(-2)]: true } },
      { id: uid(), name: "Muay-thaï", color: "#e67e22", days: { [iso(-2)]: true, [iso(-5)]: true } },
      { id: uid(), name: "Lire 20 minutes", color: "#27ae60", days: { [iso(0)]: true, [iso(-1)]: true } },
    ],
    settings: { darkMode: false, googleClientId: "" },
  };
}
