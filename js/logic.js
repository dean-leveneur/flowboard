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

// Jours affichés dans la grille horaire selon le mode et la place disponible.
// En mode semaine sur petit écran (maxDays < 7), on montre maxDays jours
// consécutifs à partir de l'ancre, pour garder des colonnes lisibles et
// tactiles sans défilement horizontal. Sur grand écran, la semaine complète.
export function agendaWindow(anchor, mode, maxDays = 7) {
  if (mode === "day") return [anchor];
  if (mode !== "week" || maxDays >= 7) return weekDays(anchor);
  const n = Math.max(1, Math.min(6, Math.floor(maxDays) || 1));
  const out = [];
  for (let i = 0; i < n; i++) out.push(addDaysStr(anchor, i));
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
//   subtasks: [{ id, title, done }], createdAt }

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
//   startTime, endTime }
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

// Un événement sans heure de début est affiché dans la ligne
// « journée entière », comme les événements allDay.
export function isAllDayEvent(ev) {
  return !!ev.allDay || timeToMinutes(ev.startTime) === null;
}

export function allDayEventsOnDay(events, dayStr) {
  return eventsOnDay(events, dayStr).filter(isAllDayEvent);
}

// Segment horaire d'un événement pour un jour donné, en minutes depuis
// minuit, borné à [0, 1440]. Les événements sur plusieurs jours sont
// découpés jour par jour. Renvoie null pour les journées entières et
// pour les jours hors de l'événement.
export function eventSegmentMinutes(ev, dayStr) {
  if (isAllDayEvent(ev)) return null;
  const endDay = ev.end || ev.start;
  if (dayStr < ev.start || dayStr > endDay) return null;
  let startMin = dayStr === ev.start ? timeToMinutes(ev.startTime) : 0;
  let endMin = dayStr === endDay ? timeToMinutes(ev.endTime) : 1440;
  if (startMin === null) startMin = 0;
  if (endMin === null || endMin <= startMin) {
    // Pas d'heure de fin exploitable : une heure par défaut, bornée au jour.
    endMin = Math.min(1440, startMin + 60);
    if (dayStr === endDay && ev.endTime && timeToMinutes(ev.endTime) !== null &&
        timeToMinutes(ev.endTime) > 0 && dayStr > ev.start) {
      endMin = timeToMinutes(ev.endTime);
    }
  }
  startMin = Math.max(0, Math.min(1439, startMin));
  endMin = Math.max(startMin + 1, Math.min(1440, endMin));
  return { startMin, endMin };
}

// Disposition des événements horaires d'un jour dans la grille :
// position et hauteur en minutes, colonne et nombre de colonnes pour
// les chevauchements (côte à côte), left/width en pourcentages.
// minDisplayMin : hauteur minimale d'affichage d'un bloc.
export function layoutDayEvents(events, dayStr, minDisplayMin = 30) {
  const items = [];
  for (const ev of events) {
    const seg = eventSegmentMinutes(ev, dayStr);
    if (!seg) continue;
    items.push({
      event: ev,
      startMin: seg.startMin,
      endMin: seg.endMin,
      displayEndMin: Math.min(1440, Math.max(seg.endMin, seg.startMin + minDisplayMin)),
      col: 0,
      cols: 1,
    });
  }
  items.sort((a, b) =>
    a.startMin - b.startMin ||
    b.displayEndMin - a.displayEndMin ||
    (a.event.title || "").localeCompare(b.event.title || "", "fr"));

  // Regrouper en grappes d'événements qui se chevauchent (transitivement),
  // puis attribuer à chacun la première colonne libre de sa grappe.
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    if (cluster.length === 0) return;
    const colEnds = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.displayEndMin);
      } else {
        colEnds[col] = item.displayEndMin;
      }
      item.col = col;
    }
    for (const item of cluster) item.cols = colEnds.length;
    cluster = [];
    clusterEnd = -1;
  };
  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) flush();
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.displayEndMin);
  }
  flush();

  for (const item of items) {
    item.topMin = item.startMin;
    item.heightMin = item.displayEndMin - item.startMin;
    item.leftPct = (item.col / item.cols) * 100;
    item.widthPct = 100 / item.cols;
  }
  return items;
}

// Minutes correspondant à un clic dans une colonne de la grille :
// offsetY en pixels depuis le haut, hourHeight hauteur d'une heure,
// arrondi au pas snapMin, borné pour garder un créneau d'une heure.
export function slotMinutesFromOffset(offsetY, hourHeight, snapMin = 30) {
  if (!hourHeight || hourHeight <= 0) return 0;
  const raw = (offsetY / hourHeight) * 60;
  const snapped = Math.round(raw / snapMin) * snapMin;
  return Math.max(0, Math.min(23 * 60 + 30, snapped));
}

// Déplace un événement vers un jour et une heure de début (glisser-déposer),
// en conservant sa durée et son nombre de jours. Renvoie les champs à jour.
export function moveEventTo(ev, dayStr, startMin) {
  const seg = eventSegmentMinutes(ev, ev.start);
  const daySpan = diffDays(ev.start, ev.end || ev.start);
  let durationMin = 60;
  if (seg && daySpan === 0) durationMin = Math.max(15, seg.endMin - seg.startMin);
  else if (seg) {
    const endSeg = eventSegmentMinutes(ev, ev.end || ev.start);
    durationMin = Math.max(15, (daySpan * 1440) + (endSeg ? endSeg.endMin : 0) - seg.startMin);
  }
  const start = Math.max(0, Math.min(1439, Math.round(startMin)));
  const totalEnd = start + durationMin;
  const extraDays = Math.floor(totalEnd / 1440);
  const endMinOfDay = totalEnd % 1440;
  return {
    start: dayStr,
    end: addDaysStr(dayStr, extraDays),
    startTime: minutesToTime(start),
    endTime: endMinOfDay === 0 ? "23:59" : minutesToTime(endMinOfDay),
    allDay: false,
  };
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

export const STATE_VERSION = 3;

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
// champs manquants complétés, migration vers la v3 incluse.
// La v3 est 100 % locale : les anciens champs de synchro Google
// (settings.google*, sync, googleId, calendarId, updatedAt...) sont
// retirés au passage, les données elles-mêmes sont conservées.
const SYNC_FIELDS = [
  "googleId", "googleListId", "calendarId", "googleReadOnly", "updatedAt",
];

function stripSyncFields(item) {
  const out = { ...item };
  for (const f of SYNC_FIELDS) delete out[f];
  return out;
}

export function normalizeState(data) {
  const src = data && typeof data === "object" ? data : {};
  const out = { version: STATE_VERSION };
  for (const key of ["tasks", "events", "applications", "exams", "habits"]) {
    out[key] = Array.isArray(src[key]) ? src[key] : [];
  }
  out.settings = { darkMode: !!(src.settings && src.settings.darkMode) };
  out.tasks = out.tasks.map((t) => stripSyncFields({
    notes: "", list: "Perso", project: "", priority: null, due: null,
    done: false, doneAt: null, recurring: null, subtasks: [],
    ...t,
  }));
  out.events = out.events.map((ev) => stripSyncFields({
    end: ev.start, startTime: "", endTime: "", allDay: false,
    location: "", notes: "",
    ...ev,
  }));
  return out;
}

// Migration explicite depuis une ancienne version du format.
// v1 et v2 -> v3 : passage au 100 % local, champs de synchro retirés.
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
