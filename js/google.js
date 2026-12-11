// Flowboard - accès aux API Google (js/google.js)
// Synchronisation bidirectionnelle avec Google Agenda et Google Tasks,
// via Google Identity Services (GIS) et les API REST Calendar v3 et Tasks v1.
// La logique de fusion est dans js/sync.js ; ici, uniquement le réseau.
//
// L'identifiant client OAuth est fourni par l'écran Réglages et stocké
// dans le navigateur. Sans identifiant client, l'appli fonctionne
// entièrement en local.
//
// Scopes demandés (voir js/config.js) :
// - calendar.readonly : lister les agendas et lire les événements
// - calendar.events : créer, modifier et supprimer des événements
// - tasks : lire et écrire les listes de tâches

import { GOOGLE_SCOPES } from "./config.js";
import { googleEventToRemote, googleTaskToRemote, localEventToGoogle, localTaskToGoogle } from "./sync.js";

const GIS_SCRIPT = "https://accounts.google.com/gsi/client";

let clientId = "";
let tokenClient = null;
let accessToken = null;
let tokenExpiresAt = 0;
let gisLoaded = false;

export function googleSetClientId(id) {
  const next = (id || "").trim();
  if (next !== clientId) {
    clientId = next;
    tokenClient = null;
    accessToken = null;
    tokenExpiresAt = 0;
  }
}

export function googleConfigured() {
  return Boolean(clientId);
}

export function googleSignedIn() {
  return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

function loadGis() {
  if (gisLoaded) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT;
    script.async = true;
    script.onload = () => { gisLoaded = true; resolve(); };
    script.onerror = () => reject(new Error("Impossible de charger Google Identity Services. Vérifiez la connexion internet."));
    document.head.appendChild(script);
  });
}

// Demande un jeton d'accès (ouvre la fenêtre de consentement Google si besoin).
export async function googleSignIn() {
  if (!googleConfigured()) {
    throw new Error("Aucun identifiant client Google n'est renseigné. Collez-le dans les réglages, section Synchronisation Google.");
  }
  await loadGis();
  return new Promise((resolve, reject) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error("Connexion Google refusée : " + resp.error));
          return;
        }
        accessToken = resp.access_token;
        tokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
        resolve(accessToken);
      },
      error_callback: (err) => {
        reject(new Error("Connexion Google interrompue : " + (err && err.type ? err.type : "fenêtre fermée")));
      },
    });
    tokenClient.requestAccessToken({ prompt: "" });
  });
}

export function googleSignOut() {
  if (accessToken && typeof window !== "undefined" && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  accessToken = null;
  tokenExpiresAt = 0;
  tokenClient = null;
}

async function api(method, path, body) {
  if (!googleSignedIn()) {
    throw new Error("Session Google expirée ou absente. Reconnectez-vous dans les réglages.");
  }
  const res = await fetch("https://www.googleapis.com" + path, {
    method,
    headers: {
      Authorization: "Bearer " + accessToken,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    throw new Error("Session Google expirée. Reconnectez-vous dans les réglages.");
  }
  if (!res.ok) {
    let detail = "";
    try {
      const data = await res.json();
      detail = data?.error?.message || "";
    } catch { /* corps non JSON */ }
    const err = new Error("Appel Google refusé (" + res.status + ")" + (detail ? " : " + detail : ""));
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

// Liste complète paginée d'un endpoint Google.
async function apiList(path, params) {
  const items = [];
  let pageToken = "";
  do {
    const p = new URLSearchParams(params);
    if (pageToken) p.set("pageToken", pageToken);
    const data = await api("GET", path + "?" + p.toString());
    items.push(...(data.items || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return items;
}

// ---------------------------------------------------------------------------
// Agendas
// ---------------------------------------------------------------------------

export async function googleListCalendars() {
  const items = await apiList("/calendar/v3/users/me/calendarList", { maxResults: "250" });
  return items.map((c) => ({
    id: c.id,
    summary: c.summary || c.id,
    primary: Boolean(c.primary),
    accessRole: c.accessRole || "reader",
    readOnly: !(c.accessRole === "owner" || c.accessRole === "writer"),
  }));
}

// Événements d'un agenda dans la fenêtre [from, to] (jours AAAA-MM-JJ),
// suppressions incluses pour détecter les événements annulés.
export async function googleListEvents(calendar, from, to) {
  const items = await apiList(
    "/calendar/v3/calendars/" + encodeURIComponent(calendar.id) + "/events",
    {
      timeMin: from + "T00:00:00Z",
      timeMax: to + "T23:59:59Z",
      singleEvents: "true",
      showDeleted: "true",
      orderBy: "startTime",
      maxResults: "250",
    }
  );
  return items.map((ev) => googleEventToRemote(ev, calendar.id, calendar.readOnly));
}

export async function googleInsertEvent(calendarId, localEvent) {
  const created = await api(
    "POST",
    "/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events",
    localEventToGoogle(localEvent)
  );
  return googleEventToRemote(created, calendarId, false);
}

export async function googlePatchEvent(calendarId, googleId, localEvent) {
  const updated = await api(
    "PATCH",
    "/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events/" + encodeURIComponent(googleId),
    localEventToGoogle(localEvent)
  );
  return googleEventToRemote(updated, calendarId, false);
}

export async function googleDeleteEvent(calendarId, googleId) {
  try {
    await api(
      "DELETE",
      "/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events/" + encodeURIComponent(googleId)
    );
  } catch (err) {
    if (err.status === 404 || err.status === 410) return; // déjà supprimé
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Tâches
// ---------------------------------------------------------------------------

export async function googleListTaskLists() {
  const items = await apiList("/tasks/v1/users/@me/lists", { maxResults: "100" });
  return items.map((l) => ({ id: l.id, title: l.title || "Sans titre" }));
}

// Tâches d'une liste, terminées et supprimées incluses.
export async function googleListTasks(list) {
  const items = await apiList(
    "/tasks/v1/lists/" + encodeURIComponent(list.id) + "/tasks",
    { showCompleted: "true", showDeleted: "true", showHidden: "true", maxResults: "100" }
  );
  return items.map((t) => googleTaskToRemote(t, list.id, list.title));
}

export async function googleInsertTask(listId, localTask) {
  const created = await api(
    "POST",
    "/tasks/v1/lists/" + encodeURIComponent(listId) + "/tasks",
    localTaskToGoogle(localTask)
  );
  return googleTaskToRemote(created, listId);
}

export async function googlePatchTask(listId, googleId, localTask) {
  const updated = await api(
    "PATCH",
    "/tasks/v1/lists/" + encodeURIComponent(listId) + "/tasks/" + encodeURIComponent(googleId),
    localTaskToGoogle(localTask)
  );
  return googleTaskToRemote(updated, listId);
}

export async function googleDeleteTask(listId, googleId) {
  try {
    await api(
      "DELETE",
      "/tasks/v1/lists/" + encodeURIComponent(listId) + "/tasks/" + encodeURIComponent(googleId)
    );
  } catch (err) {
    if (err.status === 404 || err.status === 410) return; // déjà supprimée
    throw err;
  }
}
