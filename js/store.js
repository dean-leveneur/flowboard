// Flowboard - persistance (js/store.js)
// Le stockage est injectable : en production c'est localStorage, dans les
// tests on passe un objet mémoire { getItem, setItem, removeItem }.
//
// Durcissement :
// - Clé versionnée (flowboard.v3), migration automatique depuis
//   flowboard.v2 puis flowboard.v1. La v3 est 100 % locale : les
//   anciens champs de synchro Google sont retirés à la migration.
// - Validation des données au chargement.
// - Avant chaque écriture, la valeur précédente valide est copiée dans une
//   sauvegarde (flowboard.backup).
// - Si les données stockées sont corrompues, elles sont copiées dans
//   flowboard.corrupt avant de repartir d'un état vide : rien n'est perdu
//   en silence, la copie reste téléchargeable depuis les réglages.
// - saveState renvoie false si l'écriture échoue, pour que l'interface
//   puisse prévenir l'utilisateur au lieu de perdre des données.

import { deserializeState, emptyState, serializeState, stripDemoData } from "./logic.js";

export const STORAGE_KEY = "flowboard.v3";
export const LEGACY_STORAGE_KEY = "flowboard.v2";
export const OLDER_STORAGE_KEY = "flowboard.v1";
export const BACKUP_KEY = "flowboard.backup";
export const CORRUPT_KEY = "flowboard.corrupt";

function defaultStorage() {
  if (typeof localStorage !== "undefined") return localStorage;
  return null;
}

// Charge l'état et renvoie un rapport :
// { state, migrated: bool, corrupted: bool, errors: [] }
export function loadStateWithReport(storage = defaultStorage()) {
  if (!storage) return { state: emptyState(), migrated: false, corrupted: false, errors: [] };

  const raw = storage.getItem(STORAGE_KEY);
  if (raw) {
    const res = deserializeState(raw);
    if (res.ok) return { state: res.state, migrated: false, corrupted: false, errors: [] };
    preserveCorrupt(storage, raw);
    return { state: emptyState(), migrated: false, corrupted: true, errors: res.errors };
  }

  for (const legacyKey of [LEGACY_STORAGE_KEY, OLDER_STORAGE_KEY]) {
    const legacy = storage.getItem(legacyKey);
    if (!legacy) continue;
    const res = deserializeState(legacy);
    if (res.ok) {
      // Migration vers la v3 : purge des anciennes données fictives si
      // présentes, écriture sous la nouvelle clé, ancienne clé conservée
      // telle quelle comme filet de sécurité.
      const { state, purged } = stripDemoData(res.state);
      saveState(state, storage);
      return { state, migrated: true, corrupted: false, errors: [], demoPurged: purged };
    }
    preserveCorrupt(storage, legacy);
    return { state: emptyState(), migrated: false, corrupted: true, errors: res.errors };
  }

  const initial = emptyState();
  saveState(initial, storage);
  return { state: initial, migrated: false, corrupted: false, errors: [] };
}

function preserveCorrupt(storage, raw) {
  try {
    // Ne pas écraser une copie corrompue plus ancienne si elle existe déjà.
    if (!storage.getItem(CORRUPT_KEY)) storage.setItem(CORRUPT_KEY, raw);
  } catch (e) {
    console.warn("Flowboard : copie des données corrompues impossible.", e);
  }
}

export function loadState(storage = defaultStorage()) {
  return loadStateWithReport(storage).state;
}

export function saveState(state, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    const previous = storage.getItem(STORAGE_KEY);
    if (previous && deserializeState(previous).ok) {
      storage.setItem(BACKUP_KEY, previous);
    }
    storage.setItem(STORAGE_KEY, serializeState(state));
    return true;
  } catch (e) {
    console.warn("Flowboard : sauvegarde impossible.", e);
    return false;
  }
}

// Efface tout : données, sauvegarde et copie corrompue.
export function clearState(storage = defaultStorage()) {
  if (!storage) return;
  storage.removeItem(STORAGE_KEY);
  storage.removeItem(LEGACY_STORAGE_KEY);
  storage.removeItem(OLDER_STORAGE_KEY);
  storage.removeItem(BACKUP_KEY);
  storage.removeItem(CORRUPT_KEY);
}

export function getCorruptBackup(storage = defaultStorage()) {
  if (!storage) return null;
  return storage.getItem(CORRUPT_KEY);
}

export function exportStateJSON(state) {
  return serializeState(state);
}

// Importe un JSON : renvoie { ok, state } ou { ok: false, errors }.
export function importStateJSON(json) {
  return deserializeState(json);
}

// Petit stockage mémoire, utile pour les tests et les environnements sans DOM.
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
