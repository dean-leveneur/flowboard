// Flowboard - logique pure (js/logic.js)
// Aucune dépendance au DOM ni à localStorage : ce module est importable
// tel quel par Node pour les tests (node:test) et par le navigateur.
// Les dates sont des chaînes "AAAA-MM-JJ" (jour local, pas d'heure).

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function dayToStr(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

export function todayStr(ref = new Date()) {
  return dayToStr(ref);
}

export function parseDay(str) {
  // "2026-12-12" -> Date locale à midi (évite les décalages de fuseau).
  const parts = String(str).split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

export function isValidDay(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = parseDay(str);
  return d.getFullYear() === Number(str.slice(0, 4)) &&
    d.getMonth() === Number(str.slice(5, 7)) - 1 &&
    d.getDate() === Number(str.slice(8, 10));
}

export function addDaysStr(dayStr, n) {
  const d = parseDay(dayStr);
  d.setDate(d.getDate() + n);
  return dayToStr(d);
}

// Nombre de jours de a vers b (b - a). Négatif si b est avant a.
export function diffDays(a, b) {
  const ms = parseDay(b) - parseDay(a);
  return Math.round(ms / 86400000);
}

const FR_DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const FR_DAY_LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const FR_FULL = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const FR_SHORT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const FR_MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

export function formatDayShort(dayStr) {
  return FR_DAY.format(parseDay(dayStr));
}

export function formatDayLong(dayStr) {
  return FR_DAY_LONG.format(parseDay(dayStr));
}

export function formatDayFull(dayStr) {
  return FR_FULL.format(parseDay(dayStr));
}

export function formatDayNum(dayStr) {
  return FR_SHORT.format(parseDay(dayStr));
}

export function formatMonth(year, month) {
  return FR_MONTH.format(new Date(year, month - 1, 1, 12));
}

// Lundi de la semaine qui contient dayStr (semaine de lundi à dimanche).
export function startOfWeekStr(dayStr) {
  const d = parseDay(dayStr);
  const dow = (d.getDay() + 6) % 7; // 0 = lundi
  d.setDate(d.getDate() - dow);
  return dayToStr(d);
}

// Les 7 jours (lundi à dimanche) de la semaine qui contient dayStr.
export function weekDays(dayStr) {
  const start = startOfWeekStr(dayStr);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(addDaysStr(start, i));
  return out;
}

// Grille du mois : tableau de semaines, chaque semaine 7 jours "AAAA-MM-JJ".
// Les semaines commencent le lundi et incluent les jours des mois voisins.
export function monthGrid(year, month) {
  const first = dayToStr(new Date(year, month - 1, 1, 12));
  let start = startOfWeekStr(first);
  const last = dayToStr(new Date(year, month, 0, 12));
  const weeks = [];
  while (start <= last) {
    const week = [];
    for (let i = 0; i < 7; i++) week.push(addDaysStr(start, i));
    weeks.push(week);
    start = addDaysStr(start, 7);
  }
  return weeks;
}

export function timeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToTime(min) {
  return pad2(Math.floor(min / 60)) + ":" + pad2(min % 60);
}

// ---------------------------------------------------------------------------
// Tâches
// ---------------------------------------------------------------------------
// Tâche : { id, title, notes, list, project, priority, due, done, doneAt,
//   recurring: { freq: "daily"|"weekly"|"monthly", interval: 1 } | null,
//   subtasks: [{ id, title, done }], createdAt, googleId }

export const PRIORITIES = ["haute", "moyenne", "basse"];

export function isTaskOverdue(task, today) {
  return !task.done && !!task.due && task.due < today;
}

export function isTaskDueToday(task, today) {
  return !task.done && task.due === today;
}

export function isTaskDueThisWeek(task, today) {
  if (task.done || !task.due) return false;
  const end = addDaysStr(today, 7);
  return task.due >= today && task.due <= end;
}

export function subtaskProgress(task) {
  const subs = task.subtasks || [];
  if (subs.length === 0) return null;
  const done = subs.filter((s) => s.done).length;
  return { done, total: subs.length };
}

export function filterTasks(tasks, criteria = {}) {
  const { query = "", status = "toutes", priority = "", project = "", list = "" } = criteria;
  const q = query.trim().toLowerCase();
  const today = criteria.today || todayStr();
  return tasks.filter((t) => {
    if (q) {
      const hay = ((t.title || "") + " " + (t.notes || "") + " " + (t.project || "")).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status === "à faire" && t.done) return false;
    if (status === "terminées" && !t.done) return false;
    if (status === "en retard" && !isTaskOverdue(t, today)) return false;
    if (status === "aujourd'hui" && !isTaskDueToday(t, today)) return false;
    if (priority && t.priority !== priority) return false;
    if (project && t.project !== project) return false;
    if (list && t.list !== list) return false;
    return true;
  });
}

const PRIORITY_RANK = { haute: 0, moyenne: 1, basse: 2 };

export function sortTasks(tasks, today = todayStr()) {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const aOver = isTaskOverdue(a, today) ? 0 : 1;
    const bOver = isTaskOverdue(b, today) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
    if (a.due && !b.due) return -1;
    if (!a.due && b.due) return 1;
    const pa = PRIORITY_RANK[a.priority] ?? 3;
    const pb = PRIORITY_RANK[b.priority] ?? 3;
    if (pa !== pb) return pa - pb;
    return (a.createdAt || "") < (b.createdAt || "") ? -1 : 1;
  });
}

// Prochaine échéance d'une tâche récurrente après fromDay (exclu).
export function nextRecurrenceDate(task, fromDay) {
  if (!task.recurring || !task.due) return null;
  const { freq, interval = 1 } = task.recurring;
  let d = parseDay(task.due);
  const from = parseDay(fromDay);
  let guard = 0;
  while (d <= from && guard < 3660) {
    if (freq === "daily") d.setDate(d.getDate() + interval);
    else if (freq === "weekly") d.setDate(d.getDate() + 7 * interval);
    else if (freq === "monthly") d.setMonth(d.getMonth() + interval);
    else return null;
    guard++;
  }
  if (guard >= 3660) return null;
  return dayToStr(d);
}

// Valider une tâche : renvoie la tâche mise à jour.
// Récurrente -> échéance suivante, pas terminée. Sinon -> terminée.
export function completeTask(task, today) {
  if (task.recurring) {
    const next = nextRecurrenceDate(task, today);
    return { ...task, done: false, doneAt: null, due: next || task.due };
  }
  return { ...task, done: true, doneAt: today };
}

// Échéances à venir dans les prochains jours (non terminées, triées).
export function upcomingDeadlines(tasks, today, days = 7) {
  const end = addDaysStr(today, days);
  return sortTasks(
    tasks.filter((t) => !t.done && t.due && t.due >= today && t.due <= end),
    today
  );
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------
// Événement : { id, title, start, end, allDay, location, notes,
//   startTime, endTime, googleId, calendarId }
// start et end sont des jours "AAAA-MM-JJ". startTime/endTime des "HH:MM".

export function eventDayKey(ev) {
  return ev.start;
}

export function eventsOnDay(events, dayStr) {
  return events
    .filter((ev) => ev.start <= dayStr && (!ev.end || ev.end >= dayStr))
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      const ta = timeToMinutes(a.startTime) ?? 0;
      const tb = timeToMinutes(b.startTime) ?? 0;
      if (ta !== tb) return ta - tb;
      return (a.title || "").localeCompare(b.title || "", "fr");
    });
}

export function sortEvents(events) {
  return [...events].sort((a, b) => {
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    const ta = timeToMinutes(a.startTime) ?? 0;
    const tb = timeToMinutes(b.startTime) ?? 0;
    return ta - tb;
  });
}

// ---------------------------------------------------------------------------
// Suivi de stage
// ---------------------------------------------------------------------------
// Candidature : { id, company, role, status, sentDate, followUpDate, notes,
//   link }
// Statuts : envoyée, en attente, relance, entretien, refusée.

export const APPLICATION_STATUSES = ["envoyée", "en attente", "relance", "entretien", "refusée"];

export function followUpsDue(applications, today) {
  return applications.filter((a) => {
    if (a.status === "refusée" || a.status === "entretien") return false;
    if (a.status === "relance") return true;
    return !!a.followUpDate && a.followUpDate <= today;
  });
}

export function applicationsByStatus(applications) {
  const out = {};
  for (const s of APPLICATION_STATUSES) out[s] = [];
  for (const a of applications) {
    const key = APPLICATION_STATUSES.includes(a.status) ? a.status : "en attente";
    out[key].push(a);
  }
  return out;
}

// Jours restants avant une date (négatif si passée).
export function daysUntil(dayStr, today) {
  return diffDays(today, dayStr);
}

// ---------------------------------------------------------------------------
// Habitudes
// ---------------------------------------------------------------------------
// Habitude : { id, name, color, days: { "AAAA-MM-JJ": true } }

export function habitStreak(habit, today) {
  const days = habit.days || {};
  let streak = 0;
  let cursor = days[today] ? today : addDaysStr(today, -1);
  if (!days[cursor]) return 0;
  while (days[cursor]) {
    streak++;
    cursor = addDaysStr(cursor, -1);
  }
  return streak;
}

export function habitCountInRange(habit, fromDay, toDay) {
  const days = habit.days || {};
  let count = 0;
  let cursor = fromDay;
  while (cursor <= toDay) {
    if (days[cursor]) count++;
    cursor = addDaysStr(cursor, 1);
  }
  return count;
}

// ---------------------------------------------------------------------------
// Données : validation et (dé)sérialisation
// ---------------------------------------------------------------------------

export const STATE_VERSION = 2;

export function emptyState() {
  return {
    version: STATE_VERSION,
    tasks: [],
    events: [],
    applications: [],
    exams: [],
    habits: [],
    settings: {
      darkMode: false,
      googleClientId: "",
      googleCalendarId: "",
      googleTaskListId: "",
    },
    sync: {
      lastSyncAt: null,
      lastSyncError: "",
      tombstones: [],
    },
  };
}

// Vrai si aucune donnée utilisateur n'est enregistrée (premier lancement).
export function isEmptyState(state) {
  if (!state) return true;
  return ["tasks", "events", "applications", "exams", "habits"].every(
    (key) => !Array.isArray(state[key]) || state[key].length === 0
  );
}

export function validateState(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["Le fichier n'est pas un objet JSON valide."];
  }
  for (const key of ["tasks", "events", "applications", "exams", "habits"]) {
    if (data[key] !== undefined && !Array.isArray(data[key])) {
      errors.push("Le champ « " + key + " » doit être une liste.");
    }
  }
  if (data.settings !== undefined && (typeof data.settings !== "object" || data.settings === null)) {
    errors.push("Le champ « settings » doit être un objet.");
  }
  if (data.sync !== undefined && (typeof data.sync !== "object" || data.sync === null)) {
    errors.push("Le champ « sync » doit être un objet.");
  }
  if (data.sync && data.sync.tombstones !== undefined && !Array.isArray(data.sync.tombstones)) {
    errors.push("Le champ « sync.tombstones » doit être une liste.");
  }
  if (data.version !== undefined && typeof data.version !== "number") {
    errors.push("Le champ « version » doit être un nombre.");
  }
  for (const t of data.tasks || []) {
    if (!t || typeof t.title !== "string" || !t.title.trim()) {
      errors.push("Une tâche sans titre a été trouvée.");
      break;
    }
    if (t.due && !isValidDay(t.due)) errors.push("Échéance invalide : " + t.due);
    if (t.priority && !PRIORITIES.includes(t.priority)) errors.push("Priorité invalide : " + t.priority);
  }
  for (const ev of data.events || []) {
    if (!ev || typeof ev.title !== "string" || !ev.title.trim()) {
      errors.push("Un événement sans titre a été trouvé.");
      break;
    }
    if (!isValidDay(ev.start)) errors.push("Date de début invalide : " + ev.start);
  }
  for (const a of data.applications || []) {
    if (!a || typeof a.company !== "string" || !a.company.trim()) {
      errors.push("Une candidature sans entreprise a été trouvée.");
      break;
    }
    if (a.status && !APPLICATION_STATUSES.includes(a.status)) {
      errors.push("Statut de candidature invalide : " + a.status);
    }
  }
  for (const ex of data.exams || []) {
    if (!ex || typeof ex.title !== "string" || !ex.title.trim()) {
      errors.push("Un examen sans titre a été trouvé.");
      break;
    }
    if (ex.date && !isValidDay(ex.date)) errors.push("Date d'examen invalide : " + ex.date);
  }
  return errors;
}

// Fusionne des données (import ou ancienne version) avec l'état vide :
// champs manquants complétés, migration v1 vers v2 incluse.
// Les tâches et événements reçoivent les champs de synchro manquants
// (googleId, updatedAt...) sans écraser les valeurs existantes.
export function normalizeState(data) {
  const base = emptyState();
  const src = data && typeof data === "object" ? data : {};
  const out = { ...base, ...src, version: STATE_VERSION };
  for (const key of ["tasks", "events", "applications", "exams", "habits"]) {
    out[key] = Array.isArray(src[key]) ? src[key] : [];
  }
  out.settings = { ...base.settings, ...(src.settings || {}) };
  out.sync = { ...base.sync, ...(src.sync || {}) };
  if (!Array.isArray(out.sync.tombstones)) out.sync.tombstones = [];
  out.tasks = out.tasks.map((t) => ({
    notes: "", list: "Perso", project: "", priority: null, due: null,
    done: false, doneAt: null, recurring: null, subtasks: [],
    googleId: null, googleListId: null, updatedAt: null,
    ...t,
  }));
  out.events = out.events.map((ev) => ({
    end: ev.start, startTime: "", endTime: "", allDay: false,
    location: "", notes: "",
    googleId: null, calendarId: null, googleReadOnly: false, updatedAt: null,
    ...ev,
  }));
  return out;
}

// Migration explicite depuis une ancienne version du format.
// v1 -> v2 : réglages Google, métadonnées de synchro et tombstones ajoutés.
export function migrateState(data) {
  return normalizeState(data);
}

export function serializeState(state) {
  return JSON.stringify(state, null, 2);
}

export function deserializeState(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, errors: ["Le fichier n'est pas du JSON valide."] };
  }
  const errors = validateState(data);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, state: normalizeState(data) };
}

export function uid() {
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

// Purge des données fictives de la v1 lors de la migration : si l'état
// contient la signature des anciennes données d'exemple (candidatures
// "Entreprise Exemple" ou "Société Démo"), les éléments d'exemple connus
// sont retirés. Tout élément ajouté par l'utilisateur est conservé.
const DEMO_TITLES = {
  tasks: [
    "Réviser le chapitre 4 (boucles et récursivité)",
    "Courir 5 km",
    "Préparer la présentation du projet",
    "Relire les notes de la réunion d'équipe",
    "Acheter des piles pour la souris",
  ],
  events: [
    "Cours de mathématiques",
    "Entraînement de course",
    "Partiel de mathématiques",
    "Week-end en famille",
  ],
  exams: ["Partiel de mathématiques", "QCM de programmation"],
  habits: ["Course à pied", "Muay-thaï", "Lire 20 minutes"],
};
const DEMO_COMPANIES = ["Entreprise Exemple", "Société Démo"];

export function stripDemoData(state) {
  const hasDemoSignature = (state.applications || []).some((a) =>
    DEMO_COMPANIES.includes(a.company)
  );
  if (!hasDemoSignature) return { state, purged: 0 };
  let purged = 0;
  const filterOut = (items, isDemo) => items.filter((item) => {
    if (isDemo(item)) { purged++; return false; }
    return true;
  });
  const out = { ...state };
  out.tasks = filterOut(state.tasks || [], (t) => DEMO_TITLES.tasks.includes(t.title));
  out.events = filterOut(state.events || [], (e) => DEMO_TITLES.events.includes(e.title));
  out.exams = filterOut(state.exams || [], (e) => DEMO_TITLES.exams.includes(e.title));
  out.habits = filterOut(state.habits || [], (h) => DEMO_TITLES.habits.includes(h.name));
  out.applications = filterOut(state.applications || [], (a) => DEMO_COMPANIES.includes(a.company));
  return { state: out, purged };
}
