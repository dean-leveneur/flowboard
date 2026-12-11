// Tests de la logique pure de Flowboard (node:test, sans dépendance).
// On ne teste pas l'interface graphique, seulement la logique.
import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysStr,
  applicationsByStatus,
  completeTask,
  daysUntil,
  deserializeState,
  diffDays,
  emptyState,
  eventsOnDay,
  filterTasks,
  followUpsDue,
  habitCountInRange,
  habitStreak,
  isTaskDueThisWeek,
  isTaskDueToday,
  isTaskOverdue,
  isValidDay,
  monthGrid,
  nextRecurrenceDate,
  normalizeState,
  serializeState,
  sortEvents,
  sortTasks,
  startOfWeekStr,
  todayStr,
  upcomingDeadlines,
  validateState,
  weekDays,
} from "../js/logic.js";

const TODAY = "2026-12-12";

function task(over = {}) {
  return {
    id: "t1",
    title: "Réviser le chapitre 4",
    notes: "",
    list: "Perso",
    project: "",
    priority: "moyenne",
    due: null,
    done: false,
    doneAt: null,
    recurring: null,
    subtasks: [],
    createdAt: "2026-12-10",
    ...over,
  };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

test("isValidDay accepte les jours réels et refuse les autres", () => {
  assert.equal(isValidDay("2026-12-12"), true);
  assert.equal(isValidDay("2026-02-29"), false);
  assert.equal(isValidDay("2024-02-29"), true);
  assert.equal(isValidDay("2026-13-01"), false);
  assert.equal(isValidDay("12/12/2026"), false);
  assert.equal(isValidDay(""), false);
  assert.equal(isValidDay(null), false);
});

test("addDaysStr et diffDays sont cohérents", () => {
  assert.equal(addDaysStr("2026-12-12", 1), "2026-12-13");
  assert.equal(addDaysStr("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysStr("2026-12-12", -5), "2026-12-07");
  assert.equal(diffDays("2026-12-12", "2026-12-19"), 7);
  assert.equal(diffDays("2026-12-19", "2026-12-12"), -7);
  assert.equal(diffDays("2026-12-12", "2026-12-12"), 0);
});

test("startOfWeekStr renvoie le lundi", () => {
  // 2026-12-12 est un samedi, le lundi est le 7 décembre.
  assert.equal(startOfWeekStr("2026-12-12"), "2026-12-07");
  assert.equal(startOfWeekStr("2026-12-07"), "2026-12-07");
  assert.equal(startOfWeekStr("2026-12-13"), "2026-12-07");
});

test("weekDays renvoie 7 jours du lundi au dimanche", () => {
  const days = weekDays("2026-12-09");
  assert.equal(days.length, 7);
  assert.deepEqual(days, [
    "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
    "2026-12-11", "2026-12-12", "2026-12-13",
  ]);
});

test("monthGrid couvre tout le mois en semaines de lundi", () => {
  const grid = monthGrid(2026, 12);
  assert.ok(grid.length >= 4 && grid.length <= 6);
  for (const week of grid) assert.equal(week.length, 7);
  const flat = grid.flat();
  assert.ok(flat.includes("2026-12-01"));
  assert.ok(flat.includes("2026-12-31"));
  // Chaque semaine commence un lundi.
  for (const week of grid) assert.equal(startOfWeekStr(week[0]), week[0]);
});

test("todayStr renvoie le jour courant au format AAAA-MM-JJ", () => {
  assert.match(todayStr(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(todayStr(new Date(2026, 11, 12)), "2026-12-12");
});

test("daysUntil compte les jours restants", () => {
  assert.equal(daysUntil("2026-12-17", TODAY), 5);
  assert.equal(daysUntil("2026-12-12", TODAY), 0);
  assert.equal(daysUntil("2026-12-10", TODAY), -2);
});

// ---------------------------------------------------------------------------
// Tâches : retard, échéances, filtres, tri
// ---------------------------------------------------------------------------

test("isTaskOverdue, isTaskDueToday, isTaskDueThisWeek", () => {
  assert.equal(isTaskOverdue(task({ due: "2026-12-11" }), TODAY), true);
  assert.equal(isTaskOverdue(task({ due: "2026-12-12" }), TODAY), false);
  assert.equal(isTaskOverdue(task({ due: "2026-12-11", done: true }), TODAY), false);
  assert.equal(isTaskOverdue(task({ due: null }), TODAY), false);
  assert.equal(isTaskDueToday(task({ due: "2026-12-12" }), TODAY), true);
  assert.equal(isTaskDueToday(task({ due: "2026-12-13" }), TODAY), false);
  assert.equal(isTaskDueThisWeek(task({ due: "2026-12-19" }), TODAY), true);
  assert.equal(isTaskDueThisWeek(task({ due: "2026-12-20" }), TODAY), false);
});

test("filterTasks filtre par recherche, statut, priorité, projet et liste", () => {
  const tasks = [
    task({ id: "1", title: "Réviser QCM", priority: "haute", project: "Cours", list: "Études" }),
    task({ id: "2", title: "Acheter des chaussures", priority: "basse", project: "", list: "Perso" }),
    task({ id: "3", title: "Relire le cours", done: true, list: "Études" }),
    task({ id: "4", title: "Courir 5 km", due: "2026-12-11", list: "Sport" }),
  ];
  assert.equal(filterTasks(tasks, { query: "qcm" }).length, 1);
  assert.equal(filterTasks(tasks, { status: "à faire" }).length, 3);
  assert.equal(filterTasks(tasks, { status: "terminées" }).length, 1);
  assert.equal(filterTasks(tasks, { status: "en retard", today: TODAY }).length, 1);
  assert.equal(filterTasks(tasks, { priority: "haute" }).length, 1);
  assert.equal(filterTasks(tasks, { project: "Cours" }).length, 1);
  assert.equal(filterTasks(tasks, { list: "Études" }).length, 2);
  assert.equal(filterTasks(tasks, { status: "aujourd'hui", today: TODAY }).length, 0);
});

test("sortTasks met les tâches en retard puis les échéances en premier", () => {
  const tasks = [
    task({ id: "1", due: "2026-12-20", priority: "haute" }),
    task({ id: "2", due: "2026-12-11" }),
    task({ id: "3", done: true, due: "2026-12-10" }),
    task({ id: "4", due: null }),
  ];
  const sorted = sortTasks(tasks, TODAY).map((t) => t.id);
  assert.deepEqual(sorted, ["2", "1", "4", "3"]);
});

test("upcomingDeadlines renvoie les échéances des 7 prochains jours", () => {
  const tasks = [
    task({ id: "1", due: "2026-12-14" }),
    task({ id: "2", due: "2026-12-25" }),
    task({ id: "3", due: "2026-12-11" }),
    task({ id: "4", due: "2026-12-19", done: true }),
  ];
  assert.deepEqual(upcomingDeadlines(tasks, TODAY, 7).map((t) => t.id), ["1"]);
});

// ---------------------------------------------------------------------------
// Récurrence
// ---------------------------------------------------------------------------

test("nextRecurrenceDate avance selon la fréquence", () => {
  const daily = task({ due: "2026-12-10", recurring: { freq: "daily", interval: 1 } });
  assert.equal(nextRecurrenceDate(daily, "2026-12-12"), "2026-12-13");
  const weekly = task({ due: "2026-12-07", recurring: { freq: "weekly", interval: 1 } });
  assert.equal(nextRecurrenceDate(weekly, "2026-12-12"), "2026-12-14");
  const biweekly = task({ due: "2026-12-01", recurring: { freq: "weekly", interval: 2 } });
  assert.equal(nextRecurrenceDate(biweekly, "2026-12-12"), "2026-12-15");
  const monthly = task({ due: "2026-11-12", recurring: { freq: "monthly", interval: 1 } });
  assert.equal(nextRecurrenceDate(monthly, "2026-12-12"), "2027-01-12");
  assert.equal(nextRecurrenceDate(task({ due: "2026-12-12" }), "2026-12-12"), null);
});

test("completeTask termine une tâche simple et reporte une tâche récurrente", () => {
  const done = completeTask(task({ due: "2026-12-12" }), TODAY);
  assert.equal(done.done, true);
  assert.equal(done.doneAt, TODAY);
  const rec = completeTask(
    task({ due: "2026-12-12", recurring: { freq: "daily", interval: 1 } }),
    TODAY
  );
  assert.equal(rec.done, false);
  assert.equal(rec.due, "2026-12-13");
});

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

test("eventsOnDay filtre par jour et trie par heure", () => {
  const events = [
    { id: "1", title: "TD", start: "2026-12-12", startTime: "14:00", allDay: false },
    { id: "2", title: "Anniversaire", start: "2026-12-12", allDay: true },
    { id: "3", title: "Cours", start: "2026-12-12", startTime: "10:00", allDay: false },
    { id: "4", title: "Autre jour", start: "2026-12-13", startTime: "09:00", allDay: false },
    { id: "5", title: "Stage 3 jours", start: "2026-12-11", end: "2026-12-13", allDay: true },
  ];
  const day = eventsOnDay(events, "2026-12-12").map((e) => e.id);
  assert.deepEqual(day, ["2", "5", "3", "1"]);
});

test("sortEvents trie par jour puis par heure", () => {
  const events = [
    { id: "1", title: "B", start: "2026-12-13", startTime: "09:00" },
    { id: "2", title: "A", start: "2026-12-12", startTime: "14:00" },
    { id: "3", title: "C", start: "2026-12-12", startTime: "08:00" },
  ];
  assert.deepEqual(sortEvents(events).map((e) => e.id), ["3", "2", "1"]);
});

// ---------------------------------------------------------------------------
// Suivi de stage
// ---------------------------------------------------------------------------

test("followUpsDue détecte les relances dues", () => {
  const apps = [
    { id: "1", company: "A", status: "envoyée", followUpDate: "2026-12-12" },
    { id: "2", company: "B", status: "envoyée", followUpDate: "2026-12-20" },
    { id: "3", company: "C", status: "relance", followUpDate: null },
    { id: "4", company: "D", status: "refusée", followUpDate: "2026-12-01" },
    { id: "5", company: "E", status: "entretien", followUpDate: "2026-12-12" },
  ];
  assert.deepEqual(followUpsDue(apps, TODAY).map((a) => a.id), ["1", "3"]);
});

test("applicationsByStatus regroupe par statut", () => {
  const apps = [
    { id: "1", status: "envoyée" },
    { id: "2", status: "envoyée" },
    { id: "3", status: "entretien" },
    { id: "4", status: "inconnu" },
  ];
  const by = applicationsByStatus(apps);
  assert.equal(by["envoyée"].length, 2);
  assert.equal(by["entretien"].length, 1);
  assert.equal(by["en attente"].length, 1);
  assert.equal(by["refusée"].length, 0);
});

// ---------------------------------------------------------------------------
// Habitudes
// ---------------------------------------------------------------------------

test("habitStreak compte la série de jours consécutifs", () => {
  const habit = { days: { "2026-12-10": true, "2026-12-11": true, "2026-12-12": true } };
  assert.equal(habitStreak(habit, TODAY), 3);
  // Série en cours même si aujourd'hui n'est pas encore coché.
  const habit2 = { days: { "2026-12-10": true, "2026-12-11": true } };
  assert.equal(habitStreak(habit2, TODAY), 2);
  // Série cassée.
  const habit3 = { days: { "2026-12-08": true, "2026-12-10": true, "2026-12-12": true } };
  assert.equal(habitStreak(habit3, TODAY), 1);
  assert.equal(habitStreak({ days: {} }, TODAY), 0);
});

test("habitCountInRange compte les jours cochés sur une période", () => {
  const habit = { days: { "2026-12-07": true, "2026-12-09": true, "2026-12-12": true } };
  assert.equal(habitCountInRange(habit, "2026-12-07", "2026-12-13"), 3);
  assert.equal(habitCountInRange(habit, "2026-12-10", "2026-12-13"), 1);
});

// ---------------------------------------------------------------------------
// Données : validation, export et import
// ---------------------------------------------------------------------------

test("emptyState renvoie un état vide et valide", () => {
  const state = emptyState();
  assert.deepEqual(validateState(state), []);
  assert.equal(state.version, 1);
  assert.equal(state.settings.darkMode, false);
});

test("validateState refuse les données invalides", () => {
  assert.ok(validateState(null).length > 0);
  assert.ok(validateState("texte").length > 0);
  assert.ok(validateState({ tasks: "pas une liste" }).length > 0);
  assert.ok(validateState({ tasks: [{ title: "" }] }).length > 0);
  assert.ok(validateState({ tasks: [task({ due: "2026-13-40" })] }).length > 0);
  assert.ok(validateState({ tasks: [task({ priority: "urgente" })] }).length > 0);
  assert.ok(validateState({ events: [{ title: "X", start: "demain" }] }).length > 0);
  assert.ok(validateState({ applications: [{ company: "X", status: "gagné" }] }).length > 0);
  assert.ok(validateState({ exams: [{ title: "X", date: "2026-02-30" }] }).length > 0);
});

test("export puis import JSON restitue l'état (aller-retour)", () => {
  const state = emptyState();
  state.tasks.push(task({ id: "1", title: "Faire les courses", due: "2026-12-13" }));
  state.events.push({ id: "e1", title: "TD", start: "2026-12-14", startTime: "10:00", allDay: false });
  state.settings.darkMode = true;
  const json = serializeState(state);
  const res = deserializeState(json);
  assert.equal(res.ok, true);
  assert.equal(res.state.tasks[0].title, "Faire les courses");
  assert.equal(res.state.events[0].title, "TD");
  assert.equal(res.state.settings.darkMode, true);
});

test("deserializeState refuse le JSON cassé et les données invalides", () => {
  assert.equal(deserializeState("{pas du json").ok, false);
  assert.equal(deserializeState(JSON.stringify({ tasks: [{ title: "" }] })).ok, false);
  assert.equal(deserializeState(JSON.stringify({ tasks: "x" })).ok, false);
});

test("normalizeState complète les champs manquants", () => {
  const state = normalizeState({ tasks: [task({ id: "1" })] });
  assert.deepEqual(state.events, []);
  assert.deepEqual(state.applications, []);
  assert.deepEqual(state.exams, []);
  assert.deepEqual(state.habits, []);
  assert.equal(state.settings.darkMode, false);
  assert.equal(state.tasks.length, 1);
});
