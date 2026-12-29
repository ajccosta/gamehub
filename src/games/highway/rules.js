// The High Way: a racing game of its own (~/Projects/thehighway), played in its web build. The hub
// only seats the players: the first seat's device asks the race server for a lobby (`room`), every
// player's device opens the web build in that lobby, and the first seat's device reports the finish
// order the build posts back. So the rules here are just who is in which race and how it ended.

import { CARS, MAPS } from "./catalogue.js";
import { ROWS } from "./art.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("highway");

export const MAX_PLAYERS = 8;

// The race the lobby picks. Each option's `race` names what it sets in the race server's lobby (its
// LobbyApi Fields; `track` is the track type), or `car` for the car everyone drives, which goes in the
// page link. A new option is one entry here: the lobby's row (setup.js), the summary and the request
// follow. The map, which has no `race`, goes as the race's seed; it and the car have a picture to pick
// them by instead of a row (`shown`).
const TRACKS = [["voronoi", msg("Country")], ["circuit", msg("Circuit")], ["mixed", msg("Mixed")], ["tiles", msg("Tiles")], ["climb", msg("Hill climb")]];
const climb = st => TRACKS[st.track]?.[0] === "climb";
const pick = names => () => names.map((name, i) => [i, tr(name)]);

export const SETTINGS = [
  { key: "map", shown: "map", label: "Track", def: 0, first: r => Math.floor(r * MAPS.length), options: () => MAPS.map((m, i) => [i, m.name]), summary: v => MAPS[v]?.name },
  { key: "track", race: "track", icon: ROWS.track, label: "Type", def: 0, options: pick(TRACKS.map(([, name]) => name)), value: v => TRACKS[v][0], summary: v => tr(TRACKS[v][1]).toLowerCase() },
  { key: "car", race: "car", shown: "car", label: "Car", def: 0, options: pick(CARS.map(c => c.name)), value: v => CARS[v].id, summary: v => t("everyone in the {car}", { car: tr(CARS[v].name) }) },
  { key: "laps", race: "laps", icon: ROWS.laps, label: "Laps", def: 3, options: () => [1, 2, 3, 5, 10].map(v => [v, String(v)]),
    summary: v => t("{v} {v|lap|laps}", { v }), hidden: climb },
  { key: "size", race: "size", icon: ROWS.size, label: "Length", def: 60, options: () => [[30, t("Short")], [60, t("Medium")], [120, t("Long")], [240, t("Very long")]],
    summary: v => ({ 30: t("short"), 60: "", 120: t("long"), 240: t("very long") })[v] },
  { key: "hills", race: "hills", icon: ROWS.hills, label: "Hills", def: 60, options: () => [[0, t("Flat")], [30, t("Rolling")], [60, t("Hilly")], [90, t("Mountains")]],
    summary: v => ({ 0: t("flat"), 30: t("rolling"), 60: "", 90: t("mountains") })[v] },
  { key: "collisions", race: "collisions", icon: ROWS.collisions, label: "Collisions", def: 0, options: () => [[0, t("Off")], [1, t("On")]], summary: v => v ? t("collisions on") : "" },
];

// The race the settings pick: {track: "circuit", car: "gt", laps: 5, ...}, by each option's `race` name.
export function raceOf(settings) {
  const race = {};
  for (const d of SETTINGS.filter(d => d.race)) {
    const v = settings && Object.hasOwn(settings, d.key) && d.options(2).some(([k]) => k === settings[d.key]) ? settings[d.key] : d.def;
    race[d.race] = d.value ? d.value(v) : v;
  }
  return race;
}

// `id` tells one game from the next on the same track, whose seed is the same.
export function newGame(players, settings, now) {
  return { players: players.map(p => ({ name: p.name, color: p.color, out: false })), id: Math.floor(now),
    seed: MAPS[settings?.map]?.seed ?? Math.floor(now) % 2147483647, race: raceOf(settings), room: null, a: null, places: null, error: null, done: false };
}

const ACTIONS = {
  // The lobby the race server made: {room, a}, a being the server address the build connects to.
  room: (g, a) => g.room === null && Number.isInteger(a.room) && typeof a.a === "string" ? { ...g, room: a.room, a: a.a.slice(0, 200) } : null,
  // The finish order, by name, fastest first.
  result: (g, a) => g.room !== null && Array.isArray(a.places) ? { ...g, places: a.places.map(n => String(n).slice(0, 24)).slice(0, 32), done: true } : null,
  // The race couldn't be set up (no server): the game ends with nobody winning. `why` is a msg or plain text.
  failed: (g, a) => ({ ...g, error: a.why && typeof a.why.k === "string" ? msg(a.why.k.slice(0, 120), { n: Number(a.why.v?.n) || 0 })
    : a.why ? String(a.why).slice(0, 120) : msg("The race server didn't answer."), done: true }),
};

// Only one device speaks for the race: the first seat's, or the next one's once that player has left.
export const speaker = g => g.players.findIndex(p => !p.out);
export function act(g, seat, a, now) {
  if (g.done || seat < 0 || seat !== speaker(g) || !a || !Object.hasOwn(ACTIONS, a.t)) return null;
  return ACTIONS[a.t](g, a);
}

export function removePlayer(g, seat) {
  const players = g.players.map((p, i) => i === seat ? { ...p, out: true } : p);
  return { ...g, players, done: g.done || players.every(p => p.out) };
}

// Winners: the seat whose name came in first.
export function winners(g) {
  if (!g.places || !g.places.length) return [];
  const i = g.players.findIndex(p => p.name === g.places[0]);
  return i >= 0 ? [i] : [];
}
