// Tests de la disposition de l'agenda (node:test, sans dépendance).
import test from "node:test";
import assert from "node:assert/strict";
import {
  agendaWindow,
  allDayEventsOnDay,
  eventSegmentMinutes,
  isAllDayEvent,
  layoutDayEvents,
  moveEventTo,
  slotMinutesFromOffset,
} from "../js/logic.js";

const DAY = "2026-12-14"; // un lundi

function ev(partial) {
  return {
    id: partial.id || "e",
    title: partial.title || "Événement",
    start: DAY,
    end: DAY,
    allDay: false,
    startTime: "",
    endTime: "",
    location: "",
    notes: "",
    ...partial,
  };
}

test("eventSegmentMinutes : position et durée d'un événement simple", () => {
  const seg = eventSegmentMinutes(ev({ startTime: "09:30", endTime: "11:00" }), DAY);
  assert.deepEqual(seg, { startMin: 570, endMin: 660 });
});

test("eventSegmentMinutes : sans heure de fin, une heure par défaut", () => {
  const seg = eventSegmentMinutes(ev({ startTime: "14:00", endTime: "" }), DAY);
  assert.deepEqual(seg, { startMin: 840, endMin: 900 });
});

test("eventSegmentMinutes : fin avant le début, une heure par défaut", () => {
  const seg = eventSegmentMinutes(ev({ startTime: "10:00", endTime: "09:00" }), DAY);
  assert.deepEqual(seg, { startMin: 600, endMin: 660 });
});

test("eventSegmentMinutes : journée entière et sans heure renvoient null", () => {
  assert.equal(eventSegmentMinutes(ev({ allDay: true }), DAY), null);
  assert.equal(eventSegmentMinutes(ev({ startTime: "" }), DAY), null);
  assert.equal(isAllDayEvent(ev({ allDay: true, startTime: "09:00" })), true);
  assert.equal(isAllDayEvent(ev({ startTime: "" })), true);
  assert.equal(isAllDayEvent(ev({ startTime: "09:00" })), false);
});

test("eventSegmentMinutes : événement sur plusieurs jours découpé par jour", () => {
  const multi = ev({ start: "2026-12-14", end: "2026-12-16", startTime: "22:00", endTime: "08:00" });
  assert.deepEqual(eventSegmentMinutes(multi, "2026-12-14"), { startMin: 1320, endMin: 1440 });
  assert.deepEqual(eventSegmentMinutes(multi, "2026-12-15"), { startMin: 0, endMin: 1440 });
  assert.deepEqual(eventSegmentMinutes(multi, "2026-12-16"), { startMin: 0, endMin: 480 });
  assert.equal(eventSegmentMinutes(multi, "2026-12-17"), null);
});

test("allDayEventsOnDay : seulement les journées entières du jour", () => {
  const events = [
    ev({ id: "a", title: "Férié", allDay: true }),
    ev({ id: "b", title: "Cours", startTime: "10:00", endTime: "12:00" }),
    ev({ id: "c", title: "Sans heure" }),
    ev({ id: "d", title: "Autre jour", start: "2026-12-15", end: "2026-12-15", allDay: true }),
  ];
  assert.deepEqual(allDayEventsOnDay(events, DAY).map((e) => e.id), ["a", "c"]);
});

test("layoutDayEvents : un événement seul prend toute la largeur", () => {
  const [b] = layoutDayEvents([ev({ startTime: "09:00", endTime: "10:30" })], DAY);
  assert.equal(b.topMin, 540);
  assert.equal(b.heightMin, 90);
  assert.equal(b.col, 0);
  assert.equal(b.cols, 1);
  assert.equal(b.leftPct, 0);
  assert.equal(b.widthPct, 100);
});

test("layoutDayEvents : hauteur minimale d'affichage", () => {
  const [b] = layoutDayEvents([ev({ startTime: "09:00", endTime: "09:10" })], DAY);
  assert.equal(b.heightMin, 30);
  assert.equal(b.endMin, 550);
});

test("layoutDayEvents : deux événements qui se chevauchent côte à côte", () => {
  const blocks = layoutDayEvents([
    ev({ id: "a", title: "A", startTime: "09:00", endTime: "11:00" }),
    ev({ id: "b", title: "B", startTime: "10:00", endTime: "12:00" }),
  ], DAY);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks.map((b) => [b.event.id, b.col, b.cols]), [["a", 0, 2], ["b", 1, 2]]);
  assert.equal(blocks[0].leftPct, 0);
  assert.equal(blocks[0].widthPct, 50);
  assert.equal(blocks[1].leftPct, 50);
  assert.equal(blocks[1].widthPct, 50);
});

test("layoutDayEvents : trois chevauchements, puis réutilisation de colonne", () => {
  const blocks = layoutDayEvents([
    ev({ id: "a", title: "A", startTime: "09:00", endTime: "12:00" }),
    ev({ id: "b", title: "B", startTime: "09:30", endTime: "10:30" }),
    ev({ id: "c", title: "C", startTime: "10:00", endTime: "11:00" }),
    ev({ id: "d", title: "D", startTime: "11:00", endTime: "11:30" }),
  ], DAY);
  const byId = Object.fromEntries(blocks.map((b) => [b.event.id, b]));
  assert.equal(byId.a.cols, 3);
  assert.deepEqual([byId.a.col, byId.b.col, byId.c.col], [0, 1, 2]);
  // D commence quand C finit : il réutilise une colonne libre de la grappe.
  assert.equal(byId.d.cols, 3);
  assert.ok(byId.d.col < 3);
});

test("layoutDayEvents : événements disjoints, chacun pleine largeur", () => {
  const blocks = layoutDayEvents([
    ev({ id: "a", title: "A", startTime: "08:00", endTime: "09:00" }),
    ev({ id: "b", title: "B", startTime: "09:00", endTime: "10:00" }),
    ev({ id: "c", title: "C", startTime: "14:00", endTime: "15:00" }),
  ], DAY);
  assert.ok(blocks.every((b) => b.cols === 1 && b.widthPct === 100));
});

test("layoutDayEvents : les journées entières sont exclues de la grille", () => {
  const blocks = layoutDayEvents([
    ev({ id: "a", title: "Férié", allDay: true }),
    ev({ id: "b", title: "Cours", startTime: "10:00", endTime: "12:00" }),
  ], DAY);
  assert.deepEqual(blocks.map((b) => b.event.id), ["b"]);
});

test("slotMinutesFromOffset : clic converti en heure, arrondi à 30 minutes", () => {
  const H = 48; // hauteur d'une heure
  assert.equal(slotMinutesFromOffset(0, H), 0);
  assert.equal(slotMinutesFromOffset(9 * H, H), 540);
  assert.equal(slotMinutesFromOffset(9 * H + 10, H), 540);
  assert.equal(slotMinutesFromOffset(9 * H + 20, H), 570);
  assert.equal(slotMinutesFromOffset(24 * H, H), 23 * 60 + 30);
  assert.equal(slotMinutesFromOffset(-50, H), 0);
});

test("moveEventTo : déplace en conservant la durée", () => {
  const moved = moveEventTo(
    ev({ startTime: "09:00", endTime: "10:30" }), "2026-12-16", 14 * 60 + 15);
  assert.deepEqual(moved, {
    start: "2026-12-16",
    end: "2026-12-16",
    startTime: "14:15",
    endTime: "15:45",
    allDay: false,
  });
});

test("moveEventTo : borné en fin de journée, durée conservée le lendemain", () => {
  const moved = moveEventTo(
    ev({ startTime: "09:00", endTime: "11:00" }), DAY, 23 * 60);
  assert.equal(moved.start, DAY);
  assert.equal(moved.startTime, "23:00");
  assert.equal(moved.end, "2026-12-15");
  assert.equal(moved.endTime, "01:00");
});

test("agendaWindow : mode jour, un seul jour", () => {
  assert.deepEqual(agendaWindow("2026-12-12", "day", 3), ["2026-12-12"]);
  assert.deepEqual(agendaWindow("2026-12-12", "day"), ["2026-12-12"]);
});

test("agendaWindow : semaine complète sur grand écran", () => {
  // Le 12/12/2026 est un samedi, la semaine va du lundi 7 au dimanche 13.
  assert.deepEqual(agendaWindow("2026-12-12", "week", 7), [
    "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
    "2026-12-11", "2026-12-12", "2026-12-13",
  ]);
  assert.equal(agendaWindow("2026-12-12", "week").length, 7);
});

test("agendaWindow : petit écran, jours consécutifs à partir de l'ancre", () => {
  assert.deepEqual(agendaWindow("2026-12-12", "week", 3), [
    "2026-12-12", "2026-12-13", "2026-12-14",
  ]);
  // Passage de mois et bornes de maxDays.
  assert.deepEqual(agendaWindow("2026-12-31", "week", 3), [
    "2026-12-31", "2027-01-01", "2027-01-02",
  ]);
  assert.deepEqual(agendaWindow("2026-12-12", "week", 0), ["2026-12-12"]);
  assert.equal(agendaWindow("2026-12-12", "week", 6).length, 6);
});
