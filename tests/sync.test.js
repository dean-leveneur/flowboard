// Tests de la logique de synchronisation (node:test, sans dépendance).
import test from "node:test";
import assert from "node:assert/strict";
import {
  googleEventToRemote,
  googleTaskToRemote,
  localEventToGoogle,
  localTaskToGoogle,
  mergeEvents,
  mergeTasks,
  syncWindow,
} from "../js/sync.js";

const LAST = "2026-12-12T10:00:00.000Z";
const BEFORE = "2026-12-12T09:00:00.000Z";
const AFTER = "2026-12-12T11:00:00.000Z";
const LATER = "2026-12-12T12:00:00.000Z";

function localTask(over = {}) {
  return {
    id: "l1", title: "Tâche locale", notes: "", list: "Perso", project: "",
    priority: null, due: null, done: false, doneAt: null, recurring: null,
    subtasks: [], createdAt: "2026-12-10",
    googleId: null, googleListId: null, updatedAt: BEFORE,
    ...over,
  };
}

function remoteTask(over = {}) {
  return {
    googleId: "g1", googleListId: "list1", listTitle: "Mes tâches",
    title: "Tâche distante", notes: "", due: null, done: false, doneAt: null,
    updatedAt: BEFORE, deleted: false, parent: null,
    ...over,
  };
}

function localEvent(over = {}) {
  return {
    id: "e1", title: "Événement local", start: "2026-12-14", end: "2026-12-14",
    startTime: "10:00", endTime: "11:00", allDay: false, location: "", notes: "",
    googleId: null, calendarId: null, googleReadOnly: false, updatedAt: BEFORE,
    ...over,
  };
}

function remoteEvent(over = {}) {
  return {
    googleId: "ge1", calendarId: "cal1", googleReadOnly: false,
    title: "Événement distant", start: "2026-12-14", end: "2026-12-14",
    startTime: "10:00", endTime: "11:00", allDay: false, location: "", notes: "",
    updatedAt: BEFORE, deleted: false,
    ...over,
  };
}

// ---------------------------------------------------------------------------
// Conversions
// ---------------------------------------------------------------------------

test("googleEventToRemote convertit la fin exclusive des journées entières", () => {
  const r = googleEventToRemote(
    { id: "x", summary: "Vacances", start: { date: "2026-12-20" }, end: { date: "2026-12-23" } },
    "cal1"
  );
  assert.equal(r.allDay, true);
  assert.equal(r.start, "2026-12-20");
  assert.equal(r.end, "2026-12-22"); // fin inclusive en local
});

test("localEventToGoogle convertit la fin inclusive en fin exclusive", () => {
  const body = localEventToGoogle(localEvent({ allDay: true, start: "2026-12-20", end: "2026-12-22", startTime: "", endTime: "" }));
  assert.deepEqual(body.start, { date: "2026-12-20" });
  assert.deepEqual(body.end, { date: "2026-12-23" });
});

test("aller-retour événement avec heure", () => {
  const body = localEventToGoogle(localEvent({}));
  const back = googleEventToRemote(
    { id: "x", summary: body.summary, start: body.start, end: body.end },
    "cal1"
  );
  assert.equal(back.start, "2026-12-14");
  assert.equal(back.startTime, "10:00");
  assert.equal(back.endTime, "11:00");
});

test("googleEventToRemote signale les événements annulés", () => {
  const r = googleEventToRemote(
    { id: "x", status: "cancelled", start: { date: "2026-12-20" }, end: { date: "2026-12-21" } },
    "cal1"
  );
  assert.equal(r.deleted, true);
});

test("conversions de tâches", () => {
  const r = googleTaskToRemote(
    { id: "g", title: "T", notes: "n", due: "2026-12-15T00:00:00.000Z", status: "completed", completed: "2026-12-14T09:00:00.000Z", updated: AFTER },
    "list1", "Mes tâches"
  );
  assert.equal(r.due, "2026-12-15");
  assert.equal(r.done, true);
  assert.equal(r.doneAt, "2026-12-14");
  const body = localTaskToGoogle(localTask({ due: "2026-12-15", done: true }));
  assert.equal(body.due, "2026-12-15T00:00:00.000Z");
  assert.equal(body.status, "completed");
});

test("syncWindow couvre 30 jours avant et 1 an après", () => {
  const w = syncWindow("2026-12-12");
  assert.equal(w.from, "2026-11-12");
  assert.equal(w.to, "2027-12-12");
});

// ---------------------------------------------------------------------------
// Fusion des tâches
// ---------------------------------------------------------------------------

test("mergeTasks importe les tâches distantes inconnues", () => {
  const res = mergeTasks([], [remoteTask({})], { lastSyncAt: LAST, today: "2026-12-12" });
  assert.equal(res.tasks.length, 1);
  assert.equal(res.tasks[0].title, "Tâche distante");
  assert.equal(res.tasks[0].googleId, "g1");
  assert.equal(res.stats.imported, 1);
  assert.equal(res.pushCreates.length, 0);
});

test("mergeTasks pousse les tâches locales inconnues de Google", () => {
  const res = mergeTasks([localTask({})], [], { lastSyncAt: LAST });
  assert.equal(res.tasks.length, 1);
  assert.equal(res.pushCreates.length, 1);
});

test("mergeTasks ne duplique pas une tâche déjà synchronisée", () => {
  const local = localTask({ googleId: "g1", googleListId: "list1", title: "Même titre" });
  const remote = remoteTask({ title: "Même titre" });
  const res = mergeTasks([local], [remote], { lastSyncAt: LAST });
  assert.equal(res.tasks.length, 1);
  assert.equal(res.pushCreates.length, 0);
  assert.equal(res.pushUpdates.length, 0);
  assert.equal(res.stats.imported, 0);
});

test("mergeTasks : modification distante seule, le distant gagne et les champs locaux sont conservés", () => {
  const local = localTask({
    googleId: "g1", title: "Ancien titre", priority: "haute", project: "Cours",
    subtasks: [{ id: "s1", title: "Sous-tâche", done: false }],
  });
  const remote = remoteTask({ title: "Nouveau titre", updatedAt: AFTER });
  const res = mergeTasks([local], [remote], { lastSyncAt: LAST });
  assert.equal(res.tasks[0].title, "Nouveau titre");
  assert.equal(res.tasks[0].priority, "haute");
  assert.equal(res.tasks[0].project, "Cours");
  assert.equal(res.tasks[0].subtasks.length, 1);
  assert.equal(res.pushUpdates.length, 0);
});

test("mergeTasks : modification locale seule, le local gagne et est poussé", () => {
  const local = localTask({ googleId: "g1", title: "Titre local", updatedAt: AFTER });
  const remote = remoteTask({ title: "Titre distant" });
  const res = mergeTasks([local], [remote], { lastSyncAt: LAST });
  assert.equal(res.tasks[0].title, "Titre local");
  assert.equal(res.pushUpdates.length, 1);
  assert.equal(res.pushUpdates[0].googleId, "g1");
});

test("mergeTasks : conflit des deux côtés, la modification la plus récente gagne", () => {
  const localNewer = mergeTasks(
    [localTask({ googleId: "g1", title: "Local récent", updatedAt: LATER })],
    [remoteTask({ title: "Distant", updatedAt: AFTER })],
    { lastSyncAt: LAST }
  );
  assert.equal(localNewer.tasks[0].title, "Local récent");
  assert.equal(localNewer.pushUpdates.length, 1);
  assert.equal(localNewer.stats.conflicts, 1);

  const remoteNewer = mergeTasks(
    [localTask({ googleId: "g1", title: "Local", updatedAt: AFTER })],
    [remoteTask({ title: "Distant récent", updatedAt: LATER })],
    { lastSyncAt: LAST }
  );
  assert.equal(remoteNewer.tasks[0].title, "Distant récent");
  assert.equal(remoteNewer.pushUpdates.length, 0);
  assert.equal(remoteNewer.stats.conflicts, 1);
});

test("mergeTasks : suppression distante sans modification locale, suppression locale", () => {
  const res = mergeTasks(
    [localTask({ googleId: "g1" })],
    [remoteTask({ deleted: true })],
    { lastSyncAt: LAST }
  );
  assert.equal(res.tasks.length, 0);
  assert.equal(res.stats.deletedLocal, 1);
});

test("mergeTasks : suppression distante mais modification locale, recréation", () => {
  const res = mergeTasks(
    [localTask({ googleId: "g1", title: "Modifiée en local", updatedAt: AFTER })],
    [],
    { lastSyncAt: LAST }
  );
  assert.equal(res.tasks.length, 1);
  assert.equal(res.tasks[0].googleId, null);
  assert.equal(res.pushCreates.length, 1);
  assert.equal(res.stats.recreated, 1);
});

test("mergeTasks : un tombstone empêche la réimportation", () => {
  const res = mergeTasks([], [remoteTask({})], {
    lastSyncAt: LAST,
    tombstoneIds: new Set(["g1"]),
  });
  assert.equal(res.tasks.length, 0);
  assert.equal(res.stats.imported, 0);
});

test("mergeTasks ignore les sous-tâches Google (parent)", () => {
  const res = mergeTasks([], [remoteTask({ parent: "g-parent" })], { lastSyncAt: LAST });
  assert.equal(res.tasks.length, 0);
});

// ---------------------------------------------------------------------------
// Fusion des événements
// ---------------------------------------------------------------------------

test("mergeEvents importe et pousse sans doublon", () => {
  const imported = mergeEvents([], [remoteEvent({})], { lastSyncAt: LAST });
  assert.equal(imported.events.length, 1);
  assert.equal(imported.stats.imported, 1);

  const local = localEvent({ googleId: "ge1", calendarId: "cal1", title: "Même" });
  const remote = remoteEvent({ title: "Même" });
  const res = mergeEvents([local], [remote], { lastSyncAt: LAST });
  assert.equal(res.events.length, 1);
  assert.equal(res.pushCreates.length, 0);
  assert.equal(res.pushUpdates.length, 0);
});

test("mergeEvents : conflit, la modification la plus récente gagne", () => {
  const res = mergeEvents(
    [localEvent({ googleId: "ge1", title: "Local récent", updatedAt: LATER })],
    [remoteEvent({ title: "Distant", updatedAt: AFTER })],
    { lastSyncAt: LAST }
  );
  assert.equal(res.events[0].title, "Local récent");
  assert.equal(res.pushUpdates.length, 1);
  assert.equal(res.stats.conflicts, 1);
});

test("mergeEvents : agenda en lecture seule, le distant gagne toujours", () => {
  const res = mergeEvents(
    [localEvent({ googleId: "ge1", title: "Local modifié", updatedAt: LATER, googleReadOnly: true })],
    [remoteEvent({ title: "Distant", updatedAt: AFTER, googleReadOnly: true })],
    { lastSyncAt: LAST }
  );
  assert.equal(res.events[0].title, "Distant");
  assert.equal(res.pushUpdates.length, 0);
});

test("mergeEvents : événement absent hors fenêtre conservé, dans la fenêtre supprimé", () => {
  const window = { from: "2026-11-12", to: "2027-12-12" };
  const old = localEvent({ id: "old", googleId: "ge-old", start: "2025-01-10", end: "2025-01-10" });
  const inside = localEvent({ id: "in", googleId: "ge-in", start: "2026-12-14" });
  const res = mergeEvents([old, inside], [], { lastSyncAt: LAST, window });
  assert.deepEqual(res.events.map((e) => e.id), ["old"]);
  assert.equal(res.stats.deletedLocal, 1);
});

test("mergeEvents : suppression distante mais modification locale, recréation", () => {
  const window = { from: "2026-11-12", to: "2027-12-12" };
  const res = mergeEvents(
    [localEvent({ googleId: "ge1", updatedAt: AFTER })],
    [remoteEvent({ deleted: true })],
    { lastSyncAt: LAST, window }
  );
  assert.equal(res.events.length, 1);
  assert.equal(res.events[0].googleId, null);
  assert.equal(res.pushCreates.length, 1);
});
