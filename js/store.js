// Flowboard - persistance (js/store.js)
// Le stockage est injectable : en production c'est localStorage, dans les
// tests on passe un objet mémoire { getItem, setItem, removeItem }.

import { deserializeState, emptyState, serializeState } from "./logic.js";

export const STORAGE_KEY = "flowboard.v1";

function defaultStorage() {
  if (typeof localStorage !== "undefined") return localStorage;
  return null;
}

// Charge l'état. Données de démo fournies par l'appelant si rien n'est stocké.
export function loadState(storage = defaultStorage(), demoState = null) {
  if (!storage) return demoState || emptyState();
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) {
    const initial = demoState || emptyState();
    saveState(initial, storage);
    return initial;
  }
  const res = deserializeState(raw);
  if (!res.ok) {
    // Données corrompues : on repart d'un état vide sans écraser la démo.
    console.warn("Flowboard : données locales illisibles, état vide utilisé.", res.errors);
    return emptyState();
  }
  return res.state;
}

export function saveState(state, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, serializeState(state));
    return true;
  } catch (e) {
    console.warn("Flowboard : sauvegarde impossible.", e);
    return false;
  }
}

export function clearState(storage = defaultStorage()) {
  if (!storage) return;
  storage.removeItem(STORAGE_KEY);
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
