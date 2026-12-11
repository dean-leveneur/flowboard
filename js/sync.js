// Flowboard - logique de synchronisation (js/sync.js)
// Fonctions pures : conversions Google <-> Flowboard et fusion des données
// locales et distantes. Aucun appel réseau ici, ce module est testé par Node.
//
// Stratégie de conflit (simple et sûre) :
// - Chaque élément synchronisé porte un identifiant Google (googleId) et une
//   date de dernière modification (updatedAt côté local, updated côté Google).
// - Si un seul côté a changé depuis la dernière synchro, ce côté gagne.
// - Si les deux côtés ont changé, la modification la plus récente gagne.
// - Un élément supprimé côté Google est supprimé en local, sauf s'il a été
//   modifié en local depuis la dernière synchro : il est alors recréé côté
//   Google pour ne rien perdre.
// - Un élément supprimé en local laisse un "tombstone" qui supprime la copie
//   Google à la prochaine synchro. Tant que la suppression distante n'a pas
//   réussi, le tombstone est conservé et l'élément n'est pas réimporté.
// - Les champs propres à Flowboard (priorité, projet, récurrence, sous-tâches)
//   ne sont jamais écrasés par la synchro : ils restent locaux.

import { addDaysStr, dayToStr, pad2, uid } from "./logic.js";

// Fenêtre de synchro des événements : 30 jours en arrière, 1 an en avant.
// Les événements synchronisés hors fenêtre ne sont jamais supprimés en local
// sous prétexte qu'ils sont absents de la liste distante.
export const SYNC_WINDOW_PAST_DAYS = 30;
export const SYNC_WINDOW_FUTURE_DAYS = 365;

export function syncWindow(today) {
  return {
    from: addDaysStr(today, -SYNC_WINDOW_PAST_DAYS),
    to: addDaysStr(today, SYNC_WINDOW_FUTURE_DAYS),
  };
}

// ---------------------------------------------------------------------------
// Conversions Google Agenda
// ---------------------------------------------------------------------------

// "2026-12-12T10:00:00+01:00" -> { day: "2026-12-12", time: "10:00" } en heure locale.
export function dateTimeToLocalParts(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: "", time: "" };
  return { day: dayToStr(d), time: pad2(d.getHours()) + ":" + pad2(d.getMinutes()) };
}

// Jour + heure locale -> ISO avec décalage de fuseau, format Google.
export function localPartsToDateTime(day, time) {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  const date = new Date(y, m - 1, d, hh, mm, 0);
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const offset = sign + pad2(Math.floor(abs / 60)) + ":" + pad2(abs % 60);
  return `${day}T${pad2(hh)}:${pad2(mm)}:00${offset}`;
}

// Événement Google (format API) -> événement distant normalisé.
// Attention : pour les journées entières, la date de fin Google est
// exclusive ; en local, la fin est inclusive.
export function googleEventToRemote(ev, calendarId, readOnly = false) {
  const allDay = Boolean(ev.start && ev.start.date);
  let start, end, startTime = "", endTime = "";
  if (allDay) {
    start = ev.start.date;
    end = ev.end && ev.end.date ? addDaysStr(ev.end.date, -1) : start;
    if (end < start) end = start;
  } else {
    const s = dateTimeToLocalParts(ev.start.dateTime);
    const e = dateTimeToLocalParts(ev.end && ev.end.dateTime ? ev.end.dateTime : ev.start.dateTime);
    start = s.day;
    startTime = s.time;
    end = e.day || s.day;
    endTime = e.time;
    if (end < start) end = start;
  }
  return {
    googleId: ev.id,
    calendarId,
    googleReadOnly: readOnly,
    title: ev.summary || "(Sans titre)",
    start,
    end,
    startTime,
    endTime,
    allDay,
    location: ev.location || "",
    notes: ev.description || "",
    updatedAt: ev.updated || null,
    deleted: ev.status === "cancelled",
  };
}

// Événement local -> corps d'événement Google (insert ou patch).
export function localEventToGoogle(ev) {
  const body = {
    summary: ev.title,
    location: ev.location || undefined,
    description: ev.notes || undefined,
  };
  if (ev.allDay) {
    body.start = { date: ev.start };
    body.end = { date: addDaysStr(ev.end || ev.start, 1) };
  } else {
    const startTime = ev.startTime || "09:00";
    let endTime = ev.endTime || "";
    if (!endTime) {
      const [hh, mm] = startTime.split(":").map(Number);
      const end = new Date(2000, 0, 1, hh, mm + 60);
      endTime = pad2(end.getHours()) + ":" + pad2(end.getMinutes());
    }
    body.start = { dateTime: localPartsToDateTime(ev.start, startTime) };
    body.end = { dateTime: localPartsToDateTime(ev.end || ev.start, endTime) };
  }
  return body;
}

// ---------------------------------------------------------------------------
// Conversions Google Tasks
// ---------------------------------------------------------------------------

export function googleTaskToRemote(task, listId, listTitle = "") {
  return {
    googleId: task.id,
    googleListId: listId,
    listTitle,
    title: task.title || "(Sans titre)",
    notes: task.notes || "",
    due: task.due ? task.due.slice(0, 10) : null,
    done: task.status === "completed",
    doneAt: task.completed ? task.completed.slice(0, 10) : null,
    updatedAt: task.updated || null,
    deleted: Boolean(task.deleted),
    parent: task.parent || null,
  };
}

export function localTaskToGoogle(task) {
  const body = {
    title: task.title,
    notes: task.notes || "",
    status: task.done ? "completed" : "needsAction",
  };
  if (task.due) body.due = task.due + "T00:00:00.000Z";
  return body;
}

// ---------------------------------------------------------------------------
// Fusion
// ---------------------------------------------------------------------------

function changedSince(updatedAt, lastSyncAt) {
  if (!updatedAt) return false;
  if (!lastSyncAt) return true;
  return updatedAt > lastSyncAt;
}

const TASK_SYNC_FIELDS = ["title", "notes", "due", "done"];
const EVENT_SYNC_FIELDS = ["title", "start", "end", "startTime", "endTime", "allDay", "location", "notes"];

function fieldsDiffer(local, remote, fields) {
  return fields.some((f) => (local[f] ?? null) !== (remote[f] ?? null));
}

// Fusionne les tâches locales avec les tâches distantes (toutes listes).
// Renvoie { tasks, pushCreates, pushUpdates, stats } :
// - tasks : nouvel état local après fusion (les créations distantes à faire
//   y figurent déjà, sans googleId ; l'appelant les crée puis renseigne
//   googleId et googleListId sur ces mêmes objets).
// - pushCreates : tâches locales à créer côté Google.
// - pushUpdates : { task, googleId, googleListId } à mettre à jour côté Google.
export function mergeTasks(localTasks, remoteTasks, options = {}) {
  const { lastSyncAt = null, tombstoneIds = new Set(), today = null } = options;
  const remoteById = new Map();
  const deletedIds = new Set();
  for (const r of remoteTasks) {
    if (r.parent) continue; // sous-tâches Google : non importées (voir README)
    if (r.deleted) deletedIds.add(r.googleId);
    else remoteById.set(r.googleId, r);
  }

  const tasks = [];
  const pushCreates = [];
  const pushUpdates = [];
  const stats = { imported: 0, updatedLocal: 0, deletedLocal: 0, conflicts: 0, recreated: 0 };
  const matchedRemote = new Set();

  for (const local of localTasks) {
    if (!local.googleId) {
      tasks.push(local);
      pushCreates.push(local);
      continue;
    }
    if (tombstoneIds.has(local.googleId)) continue; // supprimée en local, ne pas réimporter
    const remote = remoteById.get(local.googleId);
    if (!remote) {
      // Supprimée côté Google (ou liste supprimée).
      if (changedSince(local.updatedAt, lastSyncAt)) {
        const revived = { ...local, googleId: null, googleListId: null };
        tasks.push(revived);
        pushCreates.push(revived);
        stats.recreated++;
        stats.conflicts++;
      } else {
        stats.deletedLocal++;
      }
      continue;
    }
    matchedRemote.add(remote.googleId);
    const localChanged = changedSince(local.updatedAt, lastSyncAt);
    const remoteChanged = changedSince(remote.updatedAt, lastSyncAt);
    const localWins = localChanged && (!remoteChanged || (local.updatedAt || "") >= (remote.updatedAt || ""));
    if (localChanged && remoteChanged) stats.conflicts++;
    if (localWins) {
      const kept = { ...local, googleListId: remote.googleListId };
      tasks.push(kept);
      if (fieldsDiffer(kept, remote, TASK_SYNC_FIELDS)) {
        pushUpdates.push({ task: kept, googleId: remote.googleId, googleListId: remote.googleListId });
      }
    } else {
      const merged = {
        ...local,
        title: remote.title,
        notes: remote.notes,
        due: remote.due,
        done: remote.done,
        doneAt: remote.done ? (remote.doneAt || local.doneAt || today) : null,
        list: remote.listTitle || local.list,
        googleListId: remote.googleListId,
        updatedAt: remote.updatedAt || local.updatedAt,
      };
      tasks.push(merged);
      if (fieldsDiffer(local, remote, TASK_SYNC_FIELDS)) stats.updatedLocal++;
    }
  }

  for (const remote of remoteById.values()) {
    if (matchedRemote.has(remote.googleId)) continue;
    if (tombstoneIds.has(remote.googleId)) continue;
    tasks.push({
      id: uid(),
      title: remote.title,
      notes: remote.notes,
      list: remote.listTitle || "Google",
      project: "",
      priority: null,
      due: remote.due,
      done: remote.done,
      doneAt: remote.done ? (remote.doneAt || today) : null,
      recurring: null,
      subtasks: [],
      createdAt: today,
      googleId: remote.googleId,
      googleListId: remote.googleListId,
      updatedAt: remote.updatedAt,
    });
    stats.imported++;
  }

  return { tasks, pushCreates, pushUpdates, stats };
}

// Fusionne les événements locaux avec les événements distants (tous agendas).
// Même contrat que mergeTasks. Les événements d'agendas en lecture seule
// sont toujours pris côté Google et jamais poussés.
export function mergeEvents(localEvents, remoteEvents, options = {}) {
  const { lastSyncAt = null, tombstoneIds = new Set(), window = null } = options;
  const remoteById = new Map();
  for (const r of remoteEvents) {
    if (!r.deleted) remoteById.set(r.googleId, r);
  }

  const events = [];
  const pushCreates = [];
  const pushUpdates = [];
  const stats = { imported: 0, updatedLocal: 0, deletedLocal: 0, conflicts: 0, recreated: 0 };
  const matchedRemote = new Set();

  for (const local of localEvents) {
    if (!local.googleId) {
      events.push(local);
      pushCreates.push(local);
      continue;
    }
    if (tombstoneIds.has(local.googleId)) continue;
    const remote = remoteById.get(local.googleId);
    if (!remote) {
      const inWindow = !window || (local.start >= window.from && local.start <= window.to);
      if (!inWindow) {
        events.push(local); // hors fenêtre : on ne touche à rien
        continue;
      }
      if (changedSince(local.updatedAt, lastSyncAt) && !local.googleReadOnly) {
        const revived = { ...local, googleId: null, calendarId: null, googleReadOnly: false };
        events.push(revived);
        pushCreates.push(revived);
        stats.recreated++;
        stats.conflicts++;
      } else {
        stats.deletedLocal++;
      }
      continue;
    }
    matchedRemote.add(remote.googleId);
    const localChanged = changedSince(local.updatedAt, lastSyncAt);
    const remoteChanged = changedSince(remote.updatedAt, lastSyncAt);
    const localWins = !remote.googleReadOnly && localChanged &&
      (!remoteChanged || (local.updatedAt || "") >= (remote.updatedAt || ""));
    if (localChanged && remoteChanged) stats.conflicts++;
    if (localWins) {
      const kept = { ...local, calendarId: remote.calendarId, googleReadOnly: false };
      events.push(kept);
      if (fieldsDiffer(kept, remote, EVENT_SYNC_FIELDS)) {
        pushUpdates.push({ event: kept, googleId: remote.googleId, calendarId: remote.calendarId });
      }
    } else {
      const merged = {
        ...local,
        title: remote.title,
        start: remote.start,
        end: remote.end,
        startTime: remote.startTime,
        endTime: remote.endTime,
        allDay: remote.allDay,
        location: remote.location,
        notes: remote.notes,
        calendarId: remote.calendarId,
        googleReadOnly: remote.googleReadOnly,
        updatedAt: remote.updatedAt || local.updatedAt,
      };
      events.push(merged);
      if (fieldsDiffer(local, remote, EVENT_SYNC_FIELDS)) stats.updatedLocal++;
    }
  }

  for (const remote of remoteById.values()) {
    if (matchedRemote.has(remote.googleId)) continue;
    if (tombstoneIds.has(remote.googleId)) continue;
    events.push({
      id: uid(),
      title: remote.title,
      start: remote.start,
      end: remote.end,
      startTime: remote.startTime,
      endTime: remote.endTime,
      allDay: remote.allDay,
      location: remote.location,
      notes: remote.notes,
      googleId: remote.googleId,
      calendarId: remote.calendarId,
      googleReadOnly: remote.googleReadOnly,
      updatedAt: remote.updatedAt,
    });
    stats.imported++;
  }

  return { events, pushCreates, pushUpdates, stats };
}
