// Flowboard - synchro Google (js/google.js)
// Synchronisation en lecture seule avec Google Agenda et Google Tasks,
// via Google Identity Services (GIS) et les API REST Calendar v3 et Tasks v1.
// La synchro est optionnelle : sans identifiant client (voir js/config.js),
// l'appli fonctionne entièrement en local.
//
// Scopes demandés (lecture seule) :
// - https://www.googleapis.com/auth/calendar.readonly
// - https://www.googleapis.com/auth/tasks.readonly
// Aucune écriture n'est faite dans le compte Google.

import { GOOGLE_CLIENT_ID } from "./config.js";

const GIS_SCRIPT = "https://accounts.google.com/gsi/client";
const SCOPES = "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks.readonly";

let tokenClient = null;
let accessToken = null;
let gisLoaded = false;

export function googleConfigured() {
  return Boolean(GOOGLE_CLIENT_ID);
}

export function googleSignedIn() {
  return Boolean(accessToken);
}

function loadGis() {
  if (gisLoaded) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT;
    script.async = true;
    script.onload = () => { gisLoaded = true; resolve(); };
    script.onerror = () => reject(new Error("Impossible de charger Google Identity Services."));
    document.head.appendChild(script);
  });
}

async function api(path) {
  const res = await fetch("https://www.googleapis.com" + path, {
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error("Appel Google refusé (" + res.status + ") : " + body.slice(0, 200));
  }
  return res.json();
}

// Demande un jeton d'accès (ouvre la fenêtre de consentement Google).
export async function googleSignIn(onToken) {
  if (!googleConfigured()) {
    throw new Error("Aucun identifiant client Google configuré. Voir js/config.js et le README.");
  }
  await loadGis();
  return new Promise((resolve, reject) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error("Connexion Google refusée : " + resp.error));
          return;
        }
        accessToken = resp.access_token;
        if (onToken) onToken();
        resolve(accessToken);
      },
    });
    tokenClient.requestAccessToken({ prompt: "consent" });
  });
}

export function googleSignOut() {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  accessToken = null;
  tokenClient = null;
}

// Liste des agendas de l'utilisateur.
export async function googleListCalendars() {
  const data = await api("/calendar/v3/users/me/calendarList");
  return (data.items || []).map((c) => ({ id: c.id, summary: c.summary, primary: !!c.primary }));
}

// Événements d'un agenda entre deux dates ISO (AAAA-MM-JJ).
export async function googleListEvents(calendarId, timeMin, timeMax) {
  const params = new URLSearchParams({
    timeMin: timeMin + "T00:00:00Z",
    timeMax: timeMax + "T23:59:59Z",
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const data = await api(
    "/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events?" + params.toString()
  );
  return (data.items || [])
    .filter((e) => e.status !== "cancelled")
    .map((e) => {
      const start = e.start?.dateTime || e.start?.date;
      const end = e.end?.dateTime || e.end?.date;
      const allDay = Boolean(e.start?.date);
      return {
        title: e.summary || "(Sans titre)",
        start: (start || "").slice(0, 10),
        end: (end || "").slice(0, 10),
        startTime: allDay ? "" : (start || "").slice(11, 16),
        endTime: allDay ? "" : (end || "").slice(11, 16),
        allDay,
        location: e.location || "",
        notes: e.description || "",
        googleId: e.id,
        calendarId,
      };
    });
}

// Liste des listes de tâches de l'utilisateur.
export async function googleListTaskLists() {
  const data = await api("/tasks/v1/users/@me/lists");
  return (data.items || []).map((l) => ({ id: l.id, title: l.title }));
}

// Tâches d'une liste (non terminées par défaut, terminées incluses si showCompleted).
export async function googleListTasks(taskListId, showCompleted = false) {
  const params = new URLSearchParams({ showCompleted: String(showCompleted), maxResults: "100" });
  const data = await api("/tasks/v1/lists/" + encodeURIComponent(taskListId) + "/tasks?" + params.toString());
  return (data.items || []).map((t) => ({
    title: t.title || "(Sans titre)",
    notes: t.notes || "",
    due: t.due ? t.due.slice(0, 10) : null,
    done: t.status === "completed",
    googleId: t.id,
  }));
}
