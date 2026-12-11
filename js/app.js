// Flowboard - interface (js/app.js)
// Application web statique, sans étape de build. Les données vivent dans
// localStorage ; la synchro Google est optionnelle (voir js/google.js).

import * as L from "./logic.js";
import {
  loadStateWithReport, saveState, clearState, exportStateJSON,
  importStateJSON, getCorruptBackup,
} from "./store.js";
import { mergeEvents, mergeTasks, syncWindow } from "./sync.js";
import { GOOGLE_ORIGINS } from "./config.js";
import {
  googleSetClientId,
  googleConfigured,
  googleSignedIn,
  googleSignIn,
  googleSignOut,
  googleListCalendars,
  googleListEvents,
  googleInsertEvent,
  googlePatchEvent,
  googleDeleteEvent,
  googleListTaskLists,
  googleListTasks,
  googleInsertTask,
  googlePatchTask,
  googleDeleteTask,
} from "./google.js";

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------

const loadReport = loadStateWithReport();
let state = loadReport.state;
let syncing = false;
let view = "today";
let agendaMode = "week";
let agendaAnchor = L.todayStr();
let agendaMonth = (() => {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
})();
let taskFilter = { query: "", status: "toutes", priority: "", project: "", list: "" };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function save() {
  const ok = saveState(state);
  if (!ok) toast("Sauvegarde locale impossible : pensez à exporter vos données en JSON.", true);
  updateBadges();
  return ok;
}

function touch(item) {
  item.updatedAt = new Date().toISOString();
}

// Suppression d'un élément synchronisé : on laisse un tombstone pour
// supprimer aussi la copie Google à la prochaine synchro.
function addTombstone(kind, googleId, containerId) {
  if (!googleId) return;
  if (state.sync.tombstones.some((t) => t.googleId === googleId)) return;
  state.sync.tombstones.push({ kind, googleId, containerId, deletedAt: new Date().toISOString() });
}

function toast(msg, isError = false) {
  const root = $("#toast-root");
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

const VIEW_TITLES = {
  today: "Aujourd'hui",
  tasks: "Tâches",
  agenda: "Agenda",
  stage: "Stage",
  exams: "Examens",
  habits: "Habitudes",
  settings: "Réglages",
};

// ---------------------------------------------------------------------------
// Navigation et rendu général
// ---------------------------------------------------------------------------

function updateBadges() {
  const today = L.todayStr();
  const urgent = state.tasks.filter(
    (t) => !t.done && (L.isTaskOverdue(t, today) || L.isTaskDueToday(t, today))
  ).length;
  const badgeToday = $("#badge-today");
  badgeToday.hidden = urgent === 0;
  badgeToday.textContent = urgent;
  const due = L.followUpsDue(state.applications, today).length;
  const badgeStage = $("#badge-stage");
  badgeStage.hidden = due === 0;
  badgeStage.textContent = due;
}

function setView(next) {
  view = next;
  $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === next));
  $("#view-title").textContent = VIEW_TITLES[next];
  render();
}

function render() {
  const root = $("#view");
  if (view === "today") root.innerHTML = renderToday();
  else if (view === "tasks") root.innerHTML = renderTasks();
  else if (view === "agenda") root.innerHTML = renderAgenda();
  else if (view === "stage") root.innerHTML = renderStage();
  else if (view === "exams") root.innerHTML = renderExams();
  else if (view === "habits") root.innerHTML = renderHabits();
  else if (view === "settings") root.innerHTML = renderSettings();
  updateBadges();
}

// ---------------------------------------------------------------------------
// Fragments partagés
// ---------------------------------------------------------------------------

function priorityPill(p) {
  if (!p) return "";
  return `<span class="pill pill-${esc(p)}">${esc(p)}</span>`;
}

function duePill(t, today) {
  if (!t.due) return "";
  if (t.done) return `<span class="pill pill-done">Fait le ${esc(L.formatDayNum(t.doneAt || t.due))}</span>`;
  if (L.isTaskOverdue(t, today)) return `<span class="pill pill-overdue">En retard, ${esc(L.formatDayNum(t.due))}</span>`;
  if (L.isTaskDueToday(t, today)) return `<span class="pill pill-today">Aujourd'hui</span>`;
  return `<span class="pill">${esc(L.formatDayNum(t.due))}</span>`;
}

function taskMeta(t, today) {
  const parts = [];
  if (t.project) parts.push(esc(t.project));
  if (t.list) parts.push(esc(t.list));
  if (t.recurring) parts.push("Récurrente");
  if (t.notes) parts.push(esc(t.notes));
  return parts.length ? `<div class="meta">${parts.join('<span class="sep">·</span>')}</div>` : "";
}

function taskRow(t, today, opts = {}) {
  const prog = L.subtaskProgress(t);
  const subs = (t.subtasks || []).map((s) => `
    <li>
      <button class="check ${s.done ? "done" : ""}" data-action="toggle-sub" data-task="${t.id}" data-sub="${s.id}" title="Basculer la sous-tâche">✓</button>
      <span class="${s.done ? "done" : ""}">${esc(s.title)}</span>
      <button class="btn btn-ghost btn-sm" data-action="del-sub" data-task="${t.id}" data-sub="${s.id}" title="Supprimer la sous-tâche">×</button>
    </li>`).join("");
  return `
  <div class="card">
    <div class="row">
      <button class="check ${t.done ? "done" : ""}" data-action="toggle-task" data-id="${t.id}" title="Basculer la tâche">✓</button>
      <div class="grow">
        <span class="task-title ${t.done ? "done" : ""}">${esc(t.title)}</span>
        ${priorityPill(t.priority)} ${duePill(t, today)}
        ${taskMeta(t, today)}
        ${prog ? `<div class="meta">Sous-tâches : ${prog.done}/${prog.total}</div>` : ""}
        ${subs ? `<ul class="subtasks">${subs}</ul>` : ""}
        <div class="sub-add">
          <input type="text" placeholder="Ajouter une sous-tâche..." data-sub-input="${t.id}" aria-label="Nouvelle sous-tâche">
          <button class="btn btn-sm" data-action="add-sub" data-id="${t.id}">Ajouter</button>
        </div>
      </div>
      <div>
        <button class="btn btn-ghost btn-sm" data-action="edit-task" data-id="${t.id}">Modifier</button>
        <button class="btn btn-ghost btn-sm" data-action="del-task" data-id="${t.id}" title="Supprimer">×</button>
      </div>
    </div>
  </div>`;
}

function eventLine(ev) {
  const when = ev.allDay
    ? "Journée"
    : `${esc(ev.startTime || "")}${ev.endTime ? " - " + esc(ev.endTime) : ""}`;
  const loc = ev.location ? ` · ${esc(ev.location)}` : "";
  return `
  <div class="ev-item">
    <div><span class="ev-time">${when}</span> <strong>${esc(ev.title)}</strong></div>
    ${loc || ev.notes ? `<div class="meta">${loc}${ev.notes ? " · " + esc(ev.notes) : ""}</div>` : ""}
    ${ev.googleReadOnly
      ? `<div class="meta">Agenda Google en lecture seule</div>`
      : `<div class="meta">
      <button class="btn btn-ghost btn-sm" data-action="edit-event" data-id="${ev.id}">Modifier</button>
      <button class="btn btn-ghost btn-sm" data-action="del-event" data-id="${ev.id}" title="Supprimer">×</button>
    </div>`}
  </div>`;
}

// ---------------------------------------------------------------------------
// Vue Aujourd'hui
// ---------------------------------------------------------------------------

function renderToday() {
  const today = L.todayStr();
  const todaysEvents = L.eventsOnDay(state.events, today);
  const todaysTasks = L.sortTasks(
    state.tasks.filter((t) => !t.done && (L.isTaskDueToday(t, today) || L.isTaskOverdue(t, today))),
    today
  );
  const upcoming = L.upcomingDeadlines(state.tasks, today, 7).filter(
    (t) => t.due !== today && !L.isTaskOverdue(t, today)
  );
  const followUps = L.followUpsDue(state.applications, today);
  const nextExam = [...state.exams]
    .filter((e) => e.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0];

  if (L.isEmptyState(state)) {
    return `
    <p class="muted">${esc(L.formatDayFull(today))}</p>
    <div class="card welcome">
      <h2>Bienvenue dans Flowboard</h2>
      <p>Votre tableau de bord est vide, sans aucune donnée d'exemple. Tout ce que vous ajoutez est enregistré dans ce navigateur et retrouvé à chaque visite.</p>
      <p>Pour commencer :</p>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn btn-primary" data-action="new-task">Ajouter une tâche</button>
        <button class="btn" data-action="new-event">Ajouter un événement</button>
        <button class="btn" data-action="goto-settings">Connecter Google</button>
      </div>
      <p class="muted small">La connexion Google (Agenda et Tasks) se configure dans les réglages. Sans elle, Flowboard fonctionne entièrement en local.</p>
    </div>`;
  }

  return `
  <p class="muted">${esc(L.formatDayFull(today))}</p>

  <h2>À relancer</h2>
  ${followUps.length === 0
    ? `<p class="empty">Aucune relance due aujourd'hui.</p>`
    : followUps.map((a) => `
      <div class="card"><div class="row"><div class="grow">
        <strong>${esc(a.company)}</strong> · ${esc(a.role)}
        <span class="pill pill-${esc(a.status)}">${esc(a.status)}</span>
        <div class="meta">Relance due ${a.followUpDate ? "le " + esc(L.formatDayNum(a.followUpDate)) : "maintenant"}</div>
      </div>
      <button class="btn btn-sm" data-action="goto-stage">Voir</button></div></div>`).join("")}

  <h2>Agenda du jour</h2>
  ${todaysEvents.length === 0
    ? `<p class="empty">Rien de prévu aujourd'hui.</p>`
    : todaysEvents.map(eventLine).join("")}

  <h2>Tâches du jour</h2>
  ${todaysTasks.length === 0
    ? `<p class="empty">Aucune tâche pour aujourd'hui. Profitez-en.</p>`
    : todaysTasks.map((t) => taskRow(t, today)).join("")}

  <h2>Prochaines échéances (7 jours)</h2>
  ${upcoming.length === 0
    ? `<p class="empty">Rien dans les 7 prochains jours.</p>`
    : upcoming.map((t) => taskRow(t, today)).join("")}

  ${nextExam ? `
  <h2>Prochain examen</h2>
  <div class="card"><div class="row"><div class="grow">
    <strong>${esc(nextExam.title)}</strong>
    <div class="meta">${esc(L.formatDayFull(nextExam.date))}${nextExam.time ? " à " + esc(nextExam.time) : ""}${nextExam.location ? " · " + esc(nextExam.location) : ""}</div>
    <div class="countdown">J-${L.daysUntil(nextExam.date, today)}</div>
  </div>
  <button class="btn btn-sm" data-action="goto-exams">Voir</button></div></div>` : ""}
  `;
}

// ---------------------------------------------------------------------------
// Vue Tâches
// ---------------------------------------------------------------------------

function renderTasks() {
  const today = L.todayStr();
  const lists = [...new Set(state.tasks.map((t) => t.list).filter(Boolean))].sort();
  const projects = [...new Set(state.tasks.map((t) => t.project).filter(Boolean))].sort();
  const filtered = L.sortTasks(
    L.filterTasks(state.tasks, { ...taskFilter, today }),
    today
  );
  const doneCount = state.tasks.filter((t) => t.done).length;

  const opt = (v, cur, label) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label)}</option>`;

  return `
  <div class="filters">
    <input type="search" id="f-query" placeholder="Rechercher une tâche..." value="${esc(taskFilter.query)}" aria-label="Rechercher">
    <select id="f-status" aria-label="Statut">
      ${opt("toutes", taskFilter.status, "Toutes")}
      ${opt("à faire", taskFilter.status, "À faire")}
      ${opt("aujourd'hui", taskFilter.status, "Aujourd'hui")}
      ${opt("en retard", taskFilter.status, "En retard")}
      ${opt("terminées", taskFilter.status, "Terminées")}
    </select>
    <select id="f-priority" aria-label="Priorité">
      ${opt("", taskFilter.priority, "Toutes priorités")}
      ${opt("haute", taskFilter.priority, "Haute")}
      ${opt("moyenne", taskFilter.priority, "Moyenne")}
      ${opt("basse", taskFilter.priority, "Basse")}
    </select>
    <select id="f-list" aria-label="Liste">
      ${opt("", taskFilter.list, "Toutes les listes")}
      ${lists.map((l) => opt(l, taskFilter.list, l)).join("")}
    </select>
    <select id="f-project" aria-label="Projet">
      ${opt("", taskFilter.project, "Tous les projets")}
      ${projects.map((p) => opt(p, taskFilter.project, p)).join("")}
    </select>
    <button class="btn btn-primary" data-action="new-task">+ Nouvelle tâche</button>
  </div>
  <p class="muted small">${filtered.length} tâche(s) affichée(s) · ${doneCount} terminée(s) au total</p>
  ${filtered.length === 0
    ? `<p class="empty">Aucune tâche ne correspond à ces filtres.</p>`
    : filtered.map((t) => taskRow(t, today)).join("")}
  `;
}

// ---------------------------------------------------------------------------
// Vue Agenda
// ---------------------------------------------------------------------------

function renderAgenda() {
  const today = L.todayStr();
  const modeBtn = (m, label) =>
    `<button class="chip ${agendaMode === m ? "active" : ""}" data-action="agenda-mode" data-mode="${m}">${label}</button>`;

  let body = "";
  if (agendaMode === "week") {
    const days = L.weekDays(agendaAnchor);
    body = `
    <div class="week-grid">
      ${days.map((d) => {
        const evs = L.eventsOnDay(state.events, d);
        return `
        <div class="week-col ${d === today ? "today" : ""}">
          <h4>${esc(L.formatDayShort(d))} ${d.slice(8)}${d === today ? " · aujourd'hui" : ""}</h4>
          ${evs.length === 0
            ? `<div class="muted small">Rien</div>`
            : evs.map((ev) => `
              <div class="week-ev">
                ${ev.allDay ? "" : `<span class="t">${esc(ev.startTime || "")}</span> `}
                ${esc(ev.title)}${ev.location ? ` <span class="t">(${esc(ev.location)})</span>` : ""}
              </div>`).join("")}
          <button class="btn btn-ghost btn-sm" data-action="new-event" data-day="${d}">+ Ajouter</button>
        </div>`;
      }).join("")}
    </div>
    <h3>Événements de la semaine</h3>
    ${days.map((d) => {
      const evs = L.eventsOnDay(state.events, d);
      if (evs.length === 0) return "";
      return `<h4>${esc(L.formatDayFull(d))}</h4>` + evs.map(eventLine).join("");
    }).join("") || `<p class="empty">Aucun événement cette semaine.</p>`}`;
  } else {
    const weeks = L.monthGrid(agendaMonth.year, agendaMonth.month);
    body = `
    <div class="cal-grid">
      ${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => `<div class="cal-dow">${d}</div>`).join("")}
      ${weeks.flat().map((d) => {
        const evs = L.eventsOnDay(state.events, d);
        const inMonth = d.slice(0, 7) === `${agendaMonth.year}-${String(agendaMonth.month).padStart(2, "0")}`;
        return `
        <div class="cal-day ${d === today ? "today" : ""} ${inMonth ? "" : "other"}" data-action="cal-day" data-day="${d}">
          <div class="cal-num">${Number(d.slice(8))}</div>
          ${evs.slice(0, 3).map((ev) => `<div class="cal-ev">${esc(ev.title)}</div>`).join("")}
          ${evs.length > 3 ? `<div class="cal-ev">+${evs.length - 3} autre(s)</div>` : ""}
        </div>`;
      }).join("")}
    </div>
    <p class="muted small">Cliquez sur un jour pour voir ses événements ou en ajouter un.</p>
    <div id="month-day-detail"></div>`;
  }

  const headLabel = agendaMode === "week"
    ? `Semaine du ${esc(L.formatDayNum(L.startOfWeekStr(agendaAnchor)))}`
    : esc(L.formatMonth(agendaMonth.year, agendaMonth.month));

  return `
  <div class="cal-head">
    <button class="btn" data-action="agenda-prev" title="Période précédente">‹</button>
    <button class="btn" data-action="agenda-today">Aujourd'hui</button>
    <button class="btn" data-action="agenda-next" title="Période suivante">›</button>
    <h2>${headLabel}</h2>
    ${modeBtn("week", "Semaine")}
    ${modeBtn("month", "Mois")}
    <button class="btn" data-action="google-sync">Synchroniser Google</button>
  </div>
  ${body}
  `;
}

// ---------------------------------------------------------------------------
// Vue Stage
// ---------------------------------------------------------------------------

function renderStage() {
  const today = L.todayStr();
  const byStatus = L.applicationsByStatus(state.applications);
  const followUps = L.followUpsDue(state.applications, today);
  const counts = L.APPLICATION_STATUSES.map(
    (s) => `${byStatus[s].length} ${s}`
  ).join(" · ");

  return `
  <p class="muted">${esc(counts)}</p>
  ${followUps.length > 0 ? `
  <div class="card" style="border-color: var(--danger)">
    <strong>Relances dues : ${followUps.length}</strong>
    <div class="meta">${followUps.map((a) => esc(a.company)).join(", ")}</div>
  </div>` : ""}
  <div style="margin-bottom: 12px;">
    <button class="btn btn-primary" data-action="new-application">+ Nouvelle candidature</button>
  </div>
  <div class="pipeline">
    ${L.APPLICATION_STATUSES.map((s) => `
      <div class="pipe-col">
        <h4>${esc(s)} (${byStatus[s].length})</h4>
        ${byStatus[s].map((a) => `
          <div class="pipe-card">
            <div class="c">${esc(a.company)}</div>
            <div class="r">${esc(a.role)}</div>
            <div class="r">Envoyée le ${esc(a.sentDate ? L.formatDayNum(a.sentDate) : " ? ")}</div>
            ${a.followUpDate ? `<div class="r">Relance : ${esc(L.formatDayNum(a.followUpDate))}${a.followUpDate <= today && a.status !== "refusée" ? " · due" : ""}</div>` : ""}
            ${a.notes ? `<div class="r">${esc(a.notes)}</div>` : ""}
            ${a.link ? `<div class="r"><a href="${esc(a.link)}" target="_blank" rel="noopener">Offre</a></div>` : ""}
            <div style="margin-top: 6px; display: flex; gap: 6px; flex-wrap: wrap;">
              <button class="btn btn-ghost btn-sm" data-action="edit-application" data-id="${a.id}">Modifier</button>
              <button class="btn btn-ghost btn-sm" data-action="del-application" data-id="${a.id}" title="Supprimer">×</button>
            </div>
          </div>`).join("") || `<div class="muted small">Aucune</div>`}
      </div>`).join("")}
  </div>
  `;
}

// ---------------------------------------------------------------------------
// Vue Examens
// ---------------------------------------------------------------------------

function renderExams() {
  const today = L.todayStr();
  const sorted = [...state.exams].sort((a, b) => (a.date < b.date ? -1 : 1));

  return `
  <div style="margin-bottom: 12px;">
    <button class="btn btn-primary" data-action="new-exam">+ Nouvel examen</button>
  </div>
  ${sorted.length === 0 ? `<p class="empty">Aucun examen enregistré.</p>` : sorted.map((ex) => {
    const total = ex.checklist.length;
    const done = ex.checklist.filter((c) => c.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    const days = L.daysUntil(ex.date, today);
    const label = days < 0 ? `Passé il y a ${-days} jour(s)` : days === 0 ? "Aujourd'hui" : `J-${days}`;
    return `
    <div class="card">
      <div class="row"><div class="grow">
        <h3 style="margin-top:0">${esc(ex.title)}</h3>
        <div class="meta">${esc(L.formatDayFull(ex.date))}${ex.time ? " à " + esc(ex.time) : ""}${ex.location ? " · " + esc(ex.location) : ""}</div>
        <div class="countdown">${esc(label)}</div>
        <div class="progress"><div style="width: ${pct}%"></div></div>
        <div class="meta">Révision : ${done}/${total} (${pct} %)</div>
        <ul class="subtasks">
          ${ex.checklist.map((c) => `
            <li>
              <button class="check ${c.done ? "done" : ""}" data-action="toggle-exam-item" data-exam="${ex.id}" data-item="${c.id}">✓</button>
              <span class="${c.done ? "done" : ""}">${esc(c.title)}</span>
            </li>`).join("")}
        </ul>
        <div class="sub-add">
          <input type="text" placeholder="Ajouter un point de révision..." data-exam-input="${ex.id}">
          <button class="btn btn-sm" data-action="add-exam-item" data-id="${ex.id}">Ajouter</button>
        </div>
      </div>
      <div>
        <button class="btn btn-ghost btn-sm" data-action="edit-exam" data-id="${ex.id}">Modifier</button>
        <button class="btn btn-ghost btn-sm" data-action="del-exam" data-id="${ex.id}" title="Supprimer">×</button>
      </div></div>
    </div>`;
  }).join("")}
  `;
}

// ---------------------------------------------------------------------------
// Vue Habitudes
// ---------------------------------------------------------------------------

function renderHabits() {
  const today = L.todayStr();
  const start = L.addDaysStr(today, -13);

  return `
  <div style="margin-bottom: 12px;">
    <button class="btn btn-primary" data-action="new-habit">+ Nouvelle habitude</button>
  </div>
  <p class="muted small">Cliquez sur un jour pour cocher ou décocher. La série compte les jours consécutifs jusqu'à aujourd'hui.</p>
  ${state.habits.length === 0 ? `<p class="empty">Aucune habitude suivie.</p>` : state.habits.map((h) => {
    const streak = L.habitStreak(h, today);
    const days = [];
    for (let i = 0; i < 14; i++) days.push(L.addDaysStr(start, i));
    return `
    <div class="card">
      <div class="habit-row">
        <span class="habit-dot" style="background: ${esc(h.color)}"></span>
        <strong>${esc(h.name)}</strong>
        <span class="streak">Série : ${streak} jour(s) · ${L.habitCountInRange(h, start, today)}/14 derniers jours</span>
        <div class="habit-days">
          ${days.map((d) => `
            <button class="habit-day ${h.days[d] ? "on" : ""} ${d === today ? "today" : ""}"
              data-action="toggle-habit" data-id="${h.id}" data-day="${d}"
              title="${esc(L.formatDayFull(d))}">${Number(d.slice(8))}</button>`).join("")}
        </div>
        <button class="btn btn-ghost btn-sm" data-action="del-habit" data-id="${h.id}" title="Supprimer">×</button>
      </div>
    </div>`;
  }).join("")}
  `;
}

// ---------------------------------------------------------------------------
// Vue Réglages
// ---------------------------------------------------------------------------

function formatSyncDate(iso) {
  if (!iso) return "jamais";
  const d = new Date(iso);
  return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

function renderSettings() {
  const configured = googleConfigured();
  const signedIn = googleSignedIn();
  const corrupt = getCorruptBackup();
  const origin = window.location.origin;
  return `
  <h2>Données</h2>
  <div class="card">
    <p>Toutes les données sont stockées dans votre navigateur (localStorage) et retrouvées à chaque visite. Rien n'est envoyé ailleurs, sauf la synchro Google si vous l'activez.</p>
    ${corrupt ? `<p class="error-text">Des données locales illisibles ont été mises de côté pour ne rien perdre. Vous pouvez les télécharger pour les inspecter.</p>
    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
      <button class="btn" data-action="download-corrupt">Télécharger la copie des données illisibles</button>
    </div>` : ""}
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      <button class="btn" data-action="export-json">Exporter en JSON</button>
      <button class="btn" data-action="import-json">Importer un JSON</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px;">
      <button class="btn btn-danger" data-action="clear-all">Tout effacer (réinitialiser)</button>
    </div>
    <p class="muted small">La réinitialisation efface toutes les données locales, y compris l'identifiant client Google. Les données déjà synchronisées restent dans votre compte Google.</p>
  </div>

  <h2>Synchronisation Google</h2>
  <div class="card">
    <p>Synchro bidirectionnelle avec Google Agenda et Google Tasks : créer, modifier ou supprimer ici ou dans Google, la synchro aligne les deux. Sans identifiant client, Flowboard fonctionne entièrement en local.</p>
    <label>Identifiant client OAuth Google
      <input type="text" id="google-client-id" value="${esc(state.settings.googleClientId || "")}" placeholder="123456789012-abc...apps.googleusercontent.com" autocomplete="off" spellcheck="false">
    </label>
    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px;">
      <button class="btn" data-action="save-client-id">Enregistrer l'identifiant</button>
      <button class="btn btn-accent" data-action="google-connect">${signedIn ? "Reconnecter Google" : "Connecter Google"}</button>
      <button class="btn" data-action="google-sync" ${syncing ? "disabled" : ""}>${syncing ? "Synchronisation en cours..." : "Synchroniser maintenant"}</button>
      ${signedIn ? `<button class="btn" data-action="google-signout">Se déconnecter</button>` : ""}
    </div>
    <div id="sync-status" class="sync-status">
      <p>État : ${!configured
        ? "non configurée (aucun identifiant client). Mode local uniquement."
        : signedIn ? "connectée à Google." : "identifiant enregistré, connexion Google à faire."}</p>
      <p>Dernière synchronisation : ${esc(formatSyncDate(state.sync.lastSyncAt))}</p>
      ${state.sync.lastSyncError ? `<p class="error-text">Dernière erreur : ${esc(state.sync.lastSyncError)}</p>` : ""}
    </div>
    <details>
      <summary>Comment créer l'identifiant client (Google Cloud Console)</summary>
      <ol class="steps">
        <li>Ouvrez <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">Google Cloud Console</a> et créez un projet (par exemple « Flowboard »).</li>
        <li>Dans « API et services » puis « Bibliothèque », activez <strong>Google Calendar API</strong> et <strong>Google Tasks API</strong>.</li>
        <li>Dans « API et services » puis « Écran de consentement OAuth », choisissez le type « Externe », renseignez le nom de l'application et votre e-mail, puis ajoutez votre compte Google comme utilisateur test.</li>
        <li>Dans « API et services » puis « Identifiants », créez un identifiant OAuth 2.0 de type <strong>Application Web</strong>.</li>
        <li>Dans « Origines JavaScript autorisées », ajoutez <code>${esc(origin)}</code>${GOOGLE_ORIGINS.includes(origin) ? "" : " (et, pour le site publié, <code>https://dean-leveneur.github.io</code>)"}.</li>
        <li>Copiez l'identifiant client, collez-le dans le champ ci-dessus, enregistrez, puis cliquez sur « Connecter Google ».</li>
      </ol>
      <p class="muted small">L'identifiant client n'est pas un secret : il est stocké uniquement dans votre navigateur. Flowboard demandera l'accès en lecture à vos agendas, en écriture aux événements et aux tâches. Les agendas partagés en lecture seule sont affichés mais non modifiables. Priorités, projets, récurrences et sous-tâches restent locaux.</p>
    </details>
  </div>

  <h2>Apparence</h2>
  <div class="card">
    <button class="btn" data-action="toggle-theme">Basculer le mode sombre</button>
    <span class="muted small">Actuellement : ${state.settings.darkMode ? "sombre" : "clair"}.</span>
  </div>

  <h2>Raccourcis clavier</h2>
  <div class="card">
    <table class="kbd-table">
      <tr><td><span class="kbd">N</span></td><td>Nouvelle tâche</td></tr>
      <tr><td><span class="kbd">E</span></td><td>Nouvel événement</td></tr>
      <tr><td><span class="kbd">/</span></td><td>Rechercher dans les tâches</td></tr>
      <tr><td><span class="kbd">1</span> à <span class="kbd">7</span></td><td>Aller à Aujourd'hui, Tâches, Agenda, Stage, Examens, Habitudes, Réglages</td></tr>
      <tr><td><span class="kbd">D</span></td><td>Basculer le mode sombre</td></tr>
      <tr><td><span class="kbd">Échap</span></td><td>Fermer la fenêtre</td></tr>
    </table>
  </div>

  <h2>À propos</h2>
  <div class="card">
    <p><strong>Flowboard</strong> v2.0.0, tableau de bord de productivité personnel.</p>
    <p class="muted small">Application web statique (HTML, CSS, JavaScript). Code source : <a href="https://github.com/dean-leveneur/flowboard" target="_blank" rel="noopener">github.com/dean-leveneur/flowboard</a>.</p>
  </div>
  `;
}

// ---------------------------------------------------------------------------
// Modales (formulaires)
// ---------------------------------------------------------------------------

function openModal(title, bodyHtml, submitLabel, onSubmit) {
  const root = $("#modal-root");
  root.innerHTML = `
  <div class="modal-backdrop" data-action="backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2>
      <form id="modal-form">
        ${bodyHtml}
        <div class="modal-actions">
          <button type="button" class="btn" data-action="close-modal">Annuler</button>
          <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>
        </div>
      </form>
    </div>
  </div>`;
  const form = $("#modal-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    onSubmit(data, form);
  });
  const first = form.querySelector("input, select, textarea");
  if (first) first.focus();
}

function closeModal() {
  $("#modal-root").innerHTML = "";
}

function fieldTask(t = {}) {
  const today = L.todayStr();
  return `
  <label>Titre<input type="text" name="title" required value="${esc(t.title || "")}" placeholder="Que faut-il faire ?"></label>
  <label>Notes<textarea name="notes" placeholder="Détails, liens...">${esc(t.notes || "")}</textarea></label>
  <div class="form-row">
    <div><label>Liste<input type="text" name="list" list="lists-datalist" value="${esc(t.list || "Perso")}"></label></div>
    <div><label>Projet<input type="text" name="project" list="projects-datalist" value="${esc(t.project || "")}"></label></div>
  </div>
  <div class="form-row">
    <div><label>Priorité<select name="priority">
      <option value="">Aucune</option>
      ${["haute", "moyenne", "basse"].map((p) => `<option ${t.priority === p ? "selected" : ""}>${p}</option>`).join("")}
    </select></label></div>
    <div><label>Échéance<input type="date" name="due" value="${esc(t.due || "")}"></label></div>
  </div>
  <div class="form-row">
    <div><label>Récurrence<select name="recurring">
      <option value="">Aucune</option>
      <option value="daily" ${t.recurring?.freq === "daily" ? "selected" : ""}>Tous les jours</option>
      <option value="weekly" ${t.recurring?.freq === "weekly" ? "selected" : ""}>Toutes les semaines</option>
      <option value="monthly" ${t.recurring?.freq === "monthly" ? "selected" : ""}>Tous les mois</option>
    </select></label></div>
    <div></div>
  </div>
  <datalist id="lists-datalist">
    ${[...new Set(state.tasks.map((x) => x.list).filter(Boolean))].map((l) => `<option value="${esc(l)}">`).join("")}
  </datalist>
  <datalist id="projects-datalist">
    ${[...new Set(state.tasks.map((x) => x.project).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join("")}
  </datalist>`;
}

function openTaskModal(existing = null) {
  openModal(existing ? "Modifier la tâche" : "Nouvelle tâche", fieldTask(existing || {}), "Enregistrer", (d) => {
    const recurring = d.recurring ? { freq: d.recurring, interval: 1 } : null;
    if (existing) {
      const syncedChanged =
        existing.title !== d.title.trim() ||
        (existing.notes || "") !== d.notes.trim() ||
        (existing.due || null) !== (d.due || null);
      Object.assign(existing, {
        title: d.title.trim(), notes: d.notes.trim(), list: d.list.trim() || "Perso",
        project: d.project.trim(), priority: d.priority || null,
        due: d.due || null, recurring,
      });
      if (syncedChanged) touch(existing);
    } else {
      const task = {
        id: L.uid(), title: d.title.trim(), notes: d.notes.trim(),
        list: d.list.trim() || "Perso", project: d.project.trim(),
        priority: d.priority || null, due: d.due || null,
        done: false, doneAt: null, recurring,
        subtasks: [], createdAt: L.todayStr(),
        googleId: null, googleListId: null, updatedAt: null,
      };
      touch(task);
      state.tasks.unshift(task);
    }
    save();
    closeModal();
    render();
    toast("Tâche enregistrée.");
  });
}

function fieldEvent(ev = {}, defaultDay = L.todayStr()) {
  return `
  <label>Titre<input type="text" name="title" required value="${esc(ev.title || "")}" placeholder="Nom de l'événement"></label>
  <div class="form-row">
    <div><label>Début<input type="date" name="start" required value="${esc(ev.start || defaultDay)}"></label></div>
    <div><label>Fin<input type="date" name="end" value="${esc(ev.end || ev.start || defaultDay)}"></label></div>
  </div>
  <div class="form-row">
    <div><label>Heure de début<input type="time" name="startTime" value="${esc(ev.startTime || "")}"></label></div>
    <div><label>Heure de fin<input type="time" name="endTime" value="${esc(ev.endTime || "")}"></label></div>
  </div>
  <label><input type="checkbox" name="allDay" ${ev.allDay ? "checked" : ""} style="width:auto"> Journée entière</label>
  <label>Lieu<input type="text" name="location" value="${esc(ev.location || "")}" placeholder="Salle, adresse..."></label>
  <label>Notes<textarea name="notes" placeholder="Détails...">${esc(ev.notes || "")}</textarea></label>`;
}

function openEventModal(existing = null, defaultDay = L.todayStr()) {
  openModal(existing ? "Modifier l'événement" : "Nouvel événement", fieldEvent(existing || {}, defaultDay), "Enregistrer", (d, form) => {
    const allDay = form.querySelector('[name="allDay"]').checked;
    // La fin ne peut pas précéder le début (si l'utilisateur change le
    // début sans toucher à la fin, on aligne la fin sur le début).
    const start = d.start;
    const end = !d.end || d.end < start ? start : d.end;
    const ev = {
      title: d.title.trim(), start, end,
      startTime: allDay ? "" : d.startTime, endTime: allDay ? "" : d.endTime,
      allDay, location: d.location.trim(), notes: d.notes.trim(),
    };
    if (existing) {
      const syncedChanged = ["title", "start", "end", "startTime", "endTime", "allDay", "location", "notes"]
        .some((f) => (existing[f] ?? null) !== (ev[f] ?? null));
      Object.assign(existing, ev);
      if (syncedChanged) touch(existing);
    } else {
      const created = { id: L.uid(), ...ev, googleId: null, calendarId: null, googleReadOnly: false, updatedAt: null };
      touch(created);
      state.events.push(created);
    }
    save();
    closeModal();
    render();
    toast("Événement enregistré.");
  });
}

function fieldApplication(a = {}) {
  return `
  <label>Entreprise<input type="text" name="company" required value="${esc(a.company || "")}"></label>
  <label>Poste<input type="text" name="role" required value="${esc(a.role || "")}" placeholder="Stage Développeur..."></label>
  <div class="form-row">
    <div><label>Statut<select name="status">
      ${L.APPLICATION_STATUSES.map((s) => `<option ${a.status === s ? "selected" : ""}>${s}</option>`).join("")}
    </select></label></div>
    <div><label>Date d'envoi<input type="date" name="sentDate" value="${esc(a.sentDate || L.todayStr())}"></label></div>
  </div>
  <label>Date de relance<input type="date" name="followUpDate" value="${esc(a.followUpDate || "")}"></label>
  <label>Lien de l'offre<input type="url" name="link" value="${esc(a.link || "")}" placeholder="https://..."></label>
  <label>Notes<textarea name="notes" placeholder="Contact, impressions...">${esc(a.notes || "")}</textarea></label>`;
}

function openApplicationModal(existing = null) {
  openModal(existing ? "Modifier la candidature" : "Nouvelle candidature", fieldApplication(existing || {}), "Enregistrer", (d) => {
    const app = {
      company: d.company.trim(), role: d.role.trim(), status: d.status,
      sentDate: d.sentDate || null, followUpDate: d.followUpDate || null,
      link: d.link.trim(), notes: d.notes.trim(),
    };
    if (existing) Object.assign(existing, app);
    else state.applications.unshift({ id: L.uid(), ...app });
    save();
    closeModal();
    render();
    toast("Candidature enregistrée.");
  });
}

function fieldExam(ex = {}) {
  return `
  <label>Titre<input type="text" name="title" required value="${esc(ex.title || "")}" placeholder="Partiel, QCM..."></label>
  <div class="form-row">
    <div><label>Date<input type="date" name="date" required value="${esc(ex.date || L.todayStr())}"></label></div>
    <div><label>Heure<input type="time" name="time" value="${esc(ex.time || "")}"></label></div>
  </div>
  <label>Lieu<input type="text" name="location" value="${esc(ex.location || "")}"></label>`;
}

function openExamModal(existing = null) {
  openModal(existing ? "Modifier l'examen" : "Nouvel examen", fieldExam(existing || {}), "Enregistrer", (d) => {
    const ex = { title: d.title.trim(), date: d.date, time: d.time, location: d.location.trim() };
    if (existing) Object.assign(existing, ex);
    else state.exams.push({ id: L.uid(), ...ex, checklist: [] });
    save();
    closeModal();
    render();
    toast("Examen enregistré.");
  });
}

function openHabitModal() {
  openModal("Nouvelle habitude", `
    <label>Nom<input type="text" name="name" required placeholder="Course à pied, lecture..."></label>
    <label>Couleur<input type="color" name="color" value="#2383e2" style="height: 40px; padding: 2px;"></label>
  `, "Ajouter", (d) => {
    state.habits.push({ id: L.uid(), name: d.name.trim(), color: d.color, days: {} });
    save();
    closeModal();
    render();
    toast("Habitude ajoutée.");
  });
}

// ---------------------------------------------------------------------------
// Actions (clics délégués)
// ---------------------------------------------------------------------------

function findTask(id) { return state.tasks.find((t) => t.id === id); }
function findEvent(id) { return state.events.find((e) => e.id === id); }

function confirmDelete(label) {
  return window.confirm(`Supprimer « ${label} » ?`);
}

document.addEventListener("click", (e) => {
  const nav = e.target.closest(".nav-item");
  if (nav) { setView(nav.dataset.view); return; }

  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  const id = el.dataset.id;
  const today = L.todayStr();

  switch (action) {
    case "toggle-task": {
      const t = findTask(id);
      if (!t) break;
      Object.assign(t, L.completeTask(t, today));
      touch(t);
      save(); render();
      break;
    }
    case "del-task": {
      const t = findTask(id);
      if (t && confirmDelete(t.title)) {
        addTombstone("task", t.googleId, t.googleListId);
        state.tasks = state.tasks.filter((x) => x.id !== id);
        save(); render(); toast("Tâche supprimée.");
      }
      break;
    }
    case "edit-task": {
      const t = findTask(id);
      if (t) openTaskModal(t);
      break;
    }
    case "new-task": openTaskModal(); break;
    case "add-sub": {
      const t = findTask(id);
      const input = $(`[data-sub-input="${id}"]`);
      const title = input?.value.trim();
      if (t && title) {
        t.subtasks.push({ id: L.uid(), title, done: false });
        save(); render(); toast("Sous-tâche ajoutée.");
      }
      break;
    }
    case "toggle-sub": {
      const t = findTask(el.dataset.task);
      const s = t?.subtasks.find((x) => x.id === el.dataset.sub);
      if (s) { s.done = !s.done; save(); render(); }
      break;
    }
    case "del-sub": {
      const t = findTask(el.dataset.task);
      if (t) {
        t.subtasks = t.subtasks.filter((x) => x.id !== el.dataset.sub);
        save(); render();
      }
      break;
    }
    case "new-event": openEventModal(null, el.dataset.day || L.todayStr()); break;
    case "edit-event": {
      const ev = findEvent(id);
      if (ev) openEventModal(ev);
      break;
    }
    case "del-event": {
      const ev = findEvent(id);
      if (ev && confirmDelete(ev.title)) {
        addTombstone("event", ev.googleId, ev.calendarId);
        state.events = state.events.filter((x) => x.id !== id);
        save(); render(); toast("Événement supprimé.");
      }
      break;
    }
    case "cal-day": {
      const day = el.dataset.day;
      const evs = L.eventsOnDay(state.events, day);
      const detail = $("#month-day-detail");
      if (detail) {
        detail.innerHTML = `<h3>${esc(L.formatDayFull(day))}</h3>` +
          (evs.length ? evs.map(eventLine).join("") : `<p class="empty">Rien ce jour-là.</p>`) +
          `<button class="btn btn-sm" data-action="new-event" data-day="${day}">+ Ajouter un événement</button>`;
      }
      break;
    }
    case "agenda-mode":
      agendaMode = el.dataset.mode;
      render();
      break;
    case "agenda-prev":
      if (agendaMode === "week") agendaAnchor = L.addDaysStr(agendaAnchor, -7);
      else agendaMonth = agendaMonth.month === 1
        ? { year: agendaMonth.year - 1, month: 12 }
        : { year: agendaMonth.year, month: agendaMonth.month - 1 };
      render();
      break;
    case "agenda-next":
      if (agendaMode === "week") agendaAnchor = L.addDaysStr(agendaAnchor, 7);
      else agendaMonth = agendaMonth.month === 12
        ? { year: agendaMonth.year + 1, month: 1 }
        : { year: agendaMonth.year, month: agendaMonth.month + 1 };
      render();
      break;
    case "agenda-today": {
      agendaAnchor = L.todayStr();
      const d = new Date();
      agendaMonth = { year: d.getFullYear(), month: d.getMonth() + 1 };
      render();
      break;
    }
    case "new-application": openApplicationModal(); break;
    case "edit-application": {
      const a = state.applications.find((x) => x.id === id);
      if (a) openApplicationModal(a);
      break;
    }
    case "del-application": {
      const a = state.applications.find((x) => x.id === id);
      if (a && confirmDelete(a.company + " - " + a.role)) {
        state.applications = state.applications.filter((x) => x.id !== id);
        save(); render(); toast("Candidature supprimée.");
      }
      break;
    }
    case "goto-stage": setView("stage"); break;
    case "goto-exams": setView("exams"); break;
    case "new-exam": openExamModal(); break;
    case "edit-exam": {
      const ex = state.exams.find((x) => x.id === id);
      if (ex) openExamModal(ex);
      break;
    }
    case "del-exam": {
      const ex = state.exams.find((x) => x.id === id);
      if (ex && confirmDelete(ex.title)) {
        state.exams = state.exams.filter((x) => x.id !== id);
        save(); render(); toast("Examen supprimé.");
      }
      break;
    }
    case "toggle-exam-item": {
      const ex = state.exams.find((x) => x.id === el.dataset.exam);
      const item = ex?.checklist.find((c) => c.id === el.dataset.item);
      if (item) { item.done = !item.done; save(); render(); }
      break;
    }
    case "add-exam-item": {
      const ex = state.exams.find((x) => x.id === id);
      const input = $(`[data-exam-input="${id}"]`);
      const title = input?.value.trim();
      if (ex && title) {
        ex.checklist.push({ id: L.uid(), title, done: false });
        save(); render();
      }
      break;
    }
    case "new-habit": openHabitModal(); break;
    case "toggle-habit": {
      const h = state.habits.find((x) => x.id === id);
      if (h) {
        const day = el.dataset.day;
        if (h.days[day]) delete h.days[day];
        else h.days[day] = true;
        save(); render();
      }
      break;
    }
    case "del-habit": {
      const h = state.habits.find((x) => x.id === id);
      if (h && confirmDelete(h.name)) {
        state.habits = state.habits.filter((x) => x.id !== id);
        save(); render(); toast("Habitude supprimée.");
      }
      break;
    }
    case "toggle-theme": toggleTheme(); break;
    case "export-json": {
      const blob = new Blob([exportStateJSON(state)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "flowboard-export-" + L.todayStr() + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
      toast("Export téléchargé.");
      break;
    }
    case "import-json": $("#import-file")?.click(); break;
    case "clear-all":
      if (window.confirm("Tout effacer et réinitialiser Flowboard ? Les données locales et l'identifiant client Google seront supprimés. Cette action est définitive.")) {
        googleSignOut();
        clearState();
        state = L.emptyState();
        googleSetClientId("");
        save(); applyTheme(); render(); toast("Flowboard a été réinitialisé.");
      }
      break;
    case "download-corrupt": {
      const raw = getCorruptBackup();
      if (raw) {
        const blob = new Blob([raw], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "flowboard-donnees-illisibles.json";
        a.click();
        URL.revokeObjectURL(a.href);
      }
      break;
    }
    case "goto-settings": setView("settings"); break;
    case "save-client-id": {
      const input = $("#google-client-id");
      const value = input ? input.value.trim() : "";
      state.settings.googleClientId = value;
      googleSetClientId(value);
      save(); render();
      toast(value ? "Identifiant client enregistré." : "Identifiant client effacé. Mode local uniquement.");
      break;
    }
    case "close-modal": closeModal(); break;
    case "backdrop":
      if (e.target === el) closeModal();
      break;
    case "google-connect": doGoogleConnect(); break;
    case "google-signout":
      googleSignOut();
      render();
      toast("Déconnecté de Google.");
      break;
    case "google-sync": syncGoogle(); break;
  }
});

// Filtres des tâches (événements input/change délégués).
document.addEventListener("input", (e) => {
  if (e.target.id === "f-query") {
    taskFilter.query = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const input = $("#f-query");
    if (input) { input.focus(); input.setSelectionRange(pos, pos); }
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "f-status") { taskFilter.status = e.target.value; render(); }
  if (e.target.id === "f-priority") { taskFilter.priority = e.target.value; render(); }
  if (e.target.id === "f-list") { taskFilter.list = e.target.value; render(); }
  if (e.target.id === "f-project") { taskFilter.project = e.target.value; render(); }
  if (e.target.id === "import-file" && e.target.files?.[0]) {
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const res = importStateJSON(String(reader.result));
      if (!res.ok) {
        toast("Import refusé : " + res.errors[0], true);
        return;
      }
      const keepClientId = state.settings.googleClientId;
      state = res.state;
      if (!state.settings.googleClientId && keepClientId) {
        state.settings.googleClientId = keepClientId;
      }
      googleSetClientId(state.settings.googleClientId);
      save();
      applyTheme();
      render();
      toast("Données importées.");
    };
    reader.readAsText(file);
    e.target.value = "";
  }
});

// Entrée dans les champs "ajouter une sous-tâche / un point de révision".
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches("[data-sub-input]")) {
    const id = e.target.dataset.subInput;
    $(`[data-action="add-sub"][data-id="${id}"]`)?.click();
  }
  if (e.key === "Enter" && e.target.matches("[data-exam-input]")) {
    const id = e.target.dataset.examInput;
    $(`[data-action="add-exam-item"][data-id="${id}"]`)?.click();
  }
  if (e.key === "Escape") closeModal();
});

// ---------------------------------------------------------------------------
// Synchro Google bidirectionnelle (Agenda et Tasks)
// ---------------------------------------------------------------------------

function setSyncError(message) {
  state.sync.lastSyncError = message || "";
  save();
}

async function doGoogleConnect() {
  // Le champ peut contenir un identifiant pas encore enregistré.
  const input = $("#google-client-id");
  if (input && input.value.trim() !== (state.settings.googleClientId || "")) {
    state.settings.googleClientId = input.value.trim();
    googleSetClientId(state.settings.googleClientId);
    save();
  }
  try {
    await googleSignIn();
    toast("Connecté à Google.");
    render();
  } catch (err) {
    setSyncError(err.message);
    toast(err.message, true);
    render();
  }
}

async function syncGoogle() {
  if (syncing) return;
  if (!googleConfigured()) {
    const msg = "Synchro impossible : aucun identifiant client Google. Renseignez-le dans les réglages, ou continuez en mode local.";
    setSyncError(msg);
    toast(msg, true);
    setView("settings");
    return;
  }
  syncing = true;
  render();
  try {
    if (!googleSignedIn()) await googleSignIn();

    const today = L.todayStr();
    const window = syncWindow(today);
    const lastSyncAt = state.sync.lastSyncAt;
    const tombstones = state.sync.tombstones;
    const taskTombstoneIds = new Set(tombstones.filter((t) => t.kind === "task").map((t) => t.googleId));
    const eventTombstoneIds = new Set(tombstones.filter((t) => t.kind === "event").map((t) => t.googleId));

    // 1. Lecture complète côté Google. Si une lecture échoue, on arrête
    //    avant toute modification : aucune donnée locale n'est touchée.
    const calendars = await googleListCalendars();
    const taskLists = await googleListTaskLists();
    const remoteEvents = [];
    for (const cal of calendars) {
      remoteEvents.push(...await googleListEvents(cal, window.from, window.to));
    }
    const remoteTasks = [];
    for (const list of taskLists) {
      remoteTasks.push(...await googleListTasks(list));
    }

    const primaryCalendar = calendars.find((c) => c.primary && !c.readOnly)
      || calendars.find((c) => !c.readOnly) || null;
    const defaultTaskList = taskLists[0] || null;

    // 2. Fusion (logique pure, voir js/sync.js).
    const mergedTasks = mergeTasks(state.tasks, remoteTasks, {
      lastSyncAt, tombstoneIds: taskTombstoneIds, today,
    });
    const mergedEvents = mergeEvents(state.events, remoteEvents, {
      lastSyncAt, tombstoneIds: eventTombstoneIds, window,
    });
    state.tasks = mergedTasks.tasks;
    state.events = mergedEvents.events;
    save();

    const counts = { created: 0, updated: 0, deleted: 0 };

    // 3. Suppressions distantes (tombstones). Un échec conserve le tombstone.
    const remainingTombstones = [];
    for (const tomb of tombstones) {
      try {
        if (tomb.kind === "task") await googleDeleteTask(tomb.containerId || defaultTaskList?.id, tomb.googleId);
        else await googleDeleteEvent(tomb.containerId || primaryCalendar?.id, tomb.googleId);
        counts.deleted++;
      } catch (err) {
        remainingTombstones.push(tomb);
        throw err;
      }
    }
    state.sync.tombstones = remainingTombstones;
    save();

    // 4. Créations et mises à jour côté Google. Chaque succès est
    //    enregistré immédiatement (googleId renseigné), donc un échec
    //    en cours de route ne crée pas de doublon à la synchro suivante.
    if (mergedTasks.pushCreates.length > 0 && !defaultTaskList) {
      throw new Error("Aucune liste de tâches Google disponible pour créer les tâches locales.");
    }
    for (const task of mergedTasks.pushCreates) {
      const created = await googleInsertTask(defaultTaskList.id, task);
      task.googleId = created.googleId;
      task.googleListId = defaultTaskList.id;
      task.updatedAt = created.updatedAt || task.updatedAt;
      counts.created++;
      save();
    }
    for (const upd of mergedTasks.pushUpdates) {
      const updated = await googlePatchTask(upd.googleListId, upd.googleId, upd.task);
      upd.task.updatedAt = updated.updatedAt || upd.task.updatedAt;
      counts.updated++;
      save();
    }
    if (mergedEvents.pushCreates.length > 0 && !primaryCalendar) {
      throw new Error("Aucun agenda Google modifiable disponible pour créer les événements locaux.");
    }
    for (const ev of mergedEvents.pushCreates) {
      const created = await googleInsertEvent(primaryCalendar.id, ev);
      ev.googleId = created.googleId;
      ev.calendarId = primaryCalendar.id;
      ev.googleReadOnly = false;
      ev.updatedAt = created.updatedAt || ev.updatedAt;
      counts.created++;
      save();
    }
    for (const upd of mergedEvents.pushUpdates) {
      const updated = await googlePatchEvent(upd.calendarId, upd.googleId, upd.event);
      upd.event.updatedAt = updated.updatedAt || upd.event.updatedAt;
      counts.updated++;
      save();
    }

    state.sync.lastSyncAt = new Date().toISOString();
    state.sync.lastSyncError = "";
    save();
    const imported = mergedTasks.stats.imported + mergedEvents.stats.imported;
    const pulled = mergedTasks.stats.updatedLocal + mergedEvents.stats.updatedLocal;
    const removed = mergedTasks.stats.deletedLocal + mergedEvents.stats.deletedLocal;
    toast(`Synchro terminée : ${imported} importé(s), ${counts.created} créé(s) dans Google, ${counts.updated + pulled} mis à jour, ${counts.deleted + removed} supprimé(s).`);
  } catch (err) {
    setSyncError(err.message);
    toast("Synchro échouée, données locales conservées : " + err.message, true);
  } finally {
    syncing = false;
    render();
  }
}

// ---------------------------------------------------------------------------
// Thème et raccourcis
// ---------------------------------------------------------------------------

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.settings.darkMode ? "dark" : "light");
  const btn = $("#btn-theme");
  if (btn) btn.textContent = state.settings.darkMode ? "Mode clair" : "Mode sombre";
}

function toggleTheme() {
  state.settings.darkMode = !state.settings.darkMode;
  save();
  applyTheme();
  render();
}

document.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target.isContentEditable;
  if (e.key === "Escape") { closeModal(); return; }
  if (typing) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const views = ["today", "tasks", "agenda", "stage", "exams", "habits", "settings"];
  if (e.key >= "1" && e.key <= "7") {
    setView(views[Number(e.key) - 1]);
    return;
  }
  if (e.key === "n" || e.key === "N") { openTaskModal(); return; }
  if (e.key === "e" || e.key === "E") { openEventModal(); return; }
  if (e.key === "d" || e.key === "D") { toggleTheme(); return; }
  if (e.key === "/") {
    e.preventDefault();
    setView("tasks");
    setTimeout(() => $("#f-query")?.focus(), 0);
  }
});

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

$("#btn-new-task").addEventListener("click", () => openTaskModal());
$("#btn-new-event").addEventListener("click", () => openEventModal());
$("#btn-theme").addEventListener("click", () => toggleTheme());

googleSetClientId(state.settings.googleClientId || "");
applyTheme();
setView("today");
if (loadReport.corrupted) {
  toast("Données locales illisibles mises de côté sans perte : voir les réglages pour les télécharger.", true);
} else if (loadReport.migrated) {
  toast(loadReport.demoPurged > 0
    ? "Données migrées vers le format v2, anciennes données d'exemple retirées."
    : "Données migrées vers le format v2.");
}
