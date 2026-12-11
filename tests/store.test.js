// Tests de la persistance et de la migration (node:test, sans dépendance).
import test from "node:test";
import assert from "node:assert/strict";
import { emptyState, isEmptyState, migrateState } from "../js/logic.js";
import {
  BACKUP_KEY,
  CORRUPT_KEY,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  clearState,
  getCorruptBackup,
  loadState,
  loadStateWithReport,
  memoryStorage,
  saveState,
} from "../js/store.js";

test("premier lancement : état vide, aucune donnée fictive", () => {
  const storage = memoryStorage();
  const report = loadStateWithReport(storage);
  assert.equal(isEmptyState(report.state), true);
  assert.equal(report.state.version, 2);
  assert.equal(report.corrupted, false);
  assert.deepEqual(report.state.tasks, []);
  assert.deepEqual(report.state.events, []);
});

test("les données enregistrées sont retrouvées après rechargement", () => {
  const storage = memoryStorage();
  const state = loadState(storage);
  state.tasks.push({ id: "t1", title: "Vraie tâche", due: "2026-12-13" });
  state.events.push({ id: "e1", title: "Vrai événement", start: "2026-12-14" });
  assert.equal(saveState(state, storage), true);

  const reloaded = loadState(storage);
  assert.equal(reloaded.tasks.length, 1);
  assert.equal(reloaded.tasks[0].title, "Vraie tâche");
  assert.equal(reloaded.events.length, 1);
  assert.equal(reloaded.events[0].title, "Vrai événement");
});

test("saveState conserve une sauvegarde de la valeur précédente", () => {
  const storage = memoryStorage();
  const state = loadState(storage);
  state.tasks.push({ id: "t1", title: "Première" });
  saveState(state, storage);
  state.tasks.push({ id: "t2", title: "Deuxième" });
  saveState(state, storage);
  const backup = JSON.parse(storage.getItem(BACKUP_KEY));
  assert.equal(backup.tasks.length, 1);
  assert.equal(backup.tasks[0].title, "Première");
});

test("données corrompues : copie préservée, état vide, signalé", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "{ceci n'est pas du JSON");
  const report = loadStateWithReport(storage);
  assert.equal(report.corrupted, true);
  assert.equal(isEmptyState(report.state), true);
  assert.equal(getCorruptBackup(storage), "{ceci n'est pas du JSON");
  assert.equal(storage.getItem(CORRUPT_KEY), "{ceci n'est pas du JSON");
});

test("migration v1 vers v2 : données conservées, champs ajoutés", () => {
  const storage = memoryStorage();
  const v1 = {
    version: 1,
    tasks: [{ id: "t1", title: "Tâche v1", googleId: "g1" }],
    events: [{ id: "e1", title: "Événement v1", start: "2026-12-14", googleId: "ge1", calendarId: "cal1" }],
    applications: [],
    exams: [],
    habits: [],
    settings: { darkMode: true, googleClientId: "" },
  };
  storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(v1));
  const report = loadStateWithReport(storage);
  assert.equal(report.migrated, true);
  assert.equal(report.state.version, 2);
  assert.equal(report.state.tasks[0].title, "Tâche v1");
  assert.equal(report.state.tasks[0].googleId, "g1");
  assert.equal(report.state.tasks[0].googleListId, null);
  assert.equal(report.state.events[0].calendarId, "cal1");
  assert.equal(report.state.settings.darkMode, true);
  assert.deepEqual(report.state.sync.tombstones, []);
  assert.equal(report.state.sync.lastSyncAt, null);
  // La nouvelle clé est écrite, l'ancienne conservée.
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.ok(storage.getItem(LEGACY_STORAGE_KEY));
});

test("migrateState complète un état partiel", () => {
  const state = migrateState({ tasks: [{ id: "t1", title: "X" }] });
  assert.equal(state.version, 2);
  assert.equal(state.settings.googleClientId, "");
  assert.deepEqual(state.sync.tombstones, []);
  assert.equal(state.tasks[0].subtasks.length, 0);
});

test("clearState efface tout, sauvegarde et copie corrompue incluses", () => {
  const storage = memoryStorage();
  const state = loadState(storage);
  state.tasks.push({ id: "t1", title: "À effacer" });
  saveState(state, storage);
  storage.setItem(CORRUPT_KEY, "ancien");
  storage.setItem(LEGACY_STORAGE_KEY, "ancien");
  clearState(storage);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(storage.getItem(BACKUP_KEY), null);
  assert.equal(storage.getItem(CORRUPT_KEY), null);
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY), null);
  assert.equal(isEmptyState(loadState(storage)), true);
});

test("saveState renvoie false si le stockage refuse l'écriture", () => {
  const failing = {
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
    removeItem: () => {},
  };
  assert.equal(saveState(emptyState(), failing), false);
});

test("migration v1 : les données fictives sont purgées, le réel est conservé", async () => {
  const { stripDemoData } = await import("../js/logic.js");
  const storage = memoryStorage();
  const v1 = {
    version: 1,
    tasks: [
      { id: "d1", title: "Courir 5 km" },
      { id: "r1", title: "Ma vraie tâche" },
    ],
    events: [{ id: "d2", title: "Cours de mathématiques", start: "2026-12-12" }],
    applications: [{ id: "d3", company: "Entreprise Exemple", role: "Stage Développeur Web" }],
    exams: [],
    habits: [{ id: "d4", name: "Lire 20 minutes", color: "#27ae60", days: {} }],
    settings: { darkMode: false, googleClientId: "" },
  };
  storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(v1));
  const report = loadStateWithReport(storage);
  assert.equal(report.migrated, true);
  assert.ok(report.demoPurged >= 4);
  assert.deepEqual(report.state.tasks.map((t) => t.title), ["Ma vraie tâche"]);
  assert.deepEqual(report.state.events, []);
  assert.deepEqual(report.state.applications, []);
  assert.deepEqual(report.state.habits, []);
  // Sans signature de démo, rien n'est retiré.
  const clean = stripDemoData(report.state);
  assert.equal(clean.purged, 0);
});
