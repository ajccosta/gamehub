// Portals' rules, as pure functions over plain JSON. Supports 1-player solo or 2-player co-op
// (each player has their own linked portal pair, and everyone can travel through any open pair).
import { COURSES, course } from "./chambers.js";
import { DT, chamberOf, enterChamber, advance, snap, byTime, DEEDS } from "./physics.js";
import { SETTLE, track } from "./solutions.js";
import { clone } from "../bodies.js";
import { scope } from "../../i18n.js";

const { t } = scope("portals");

export const MAX_PLAYERS = 2;

export const SETTINGS = [
  {
    key: "chambers",
    label: "Test track",
    def: 5,
    options: () => COURSES.map(v => [v, t("{v} chambers", { v })]),
    summary: v => t("{v} chambers", { v }),
  },
];

export { chamberOf };

// The host keeps the chamber a second behind the clock, with what players did since then waiting in
// `inputs`: an action that took a while to arrive still lands at the moment it was made.
export const FOLD_LAG = 1000;
const FOLD_EVERY = 1000;
const EARLY = 500;
const LATE = FOLD_LAG - 100;
const MAX_INPUTS = 400;

export function newGame(players, settings, now) {
  const len = COURSES.includes(Number(settings.chambers)) ? Number(settings.chambers) : 5;
  const at = snap(now);
  const g = {
    players: players.map(p => ({ ...p })),
    chambers: course(len),
    chamber: 0,
    k: 0,            // steps since this chamber began
    bodies: [],
    cubes: [],
    portals: [],
    on: [],          // buttons and sensors that are active
    inputs: [],
    ids: players.map(() => 0),
    fx: [],
    shown: -1,       // the last chamber the robots were asked to play (the home screen's preview)
    shots: 0,
    transits: 0,
    startedAt: at,
    t: at,
    finishedAt: null,
    done: false,
  };
  enterChamber(g);
  return g;
}

export const turnOf = () => -1;

const num = v => Number.isFinite(v);

export function act(g, seat, a, now) {
  if (g.done || !a || !g.players[seat] || g.players[seat].out) return null;
  if (a.t === "sync") return snap(now) > g.t ? advance(g, snap(now)) : null;
  if (a.t === "show") return show(g, now);
  if (a.t !== "in" || !Object.hasOwn(DEEDS, a.do) || !Number.isInteger(a.id) || !num(a.at)) return null;
  if (a.do === "portal" && !(num(a.x) && num(a.y))) return null;
  const at = snap(a.at);
  if (at < g.t || at < now - LATE || at > now + EARLY || g.inputs.length >= MAX_INPUTS) return null;
  if (a.id <= g.ids[seat] || g.inputs.some(i => i.s === seat && i.id >= a.id)) return null;
  const e = { s: seat, id: a.id, at, do: a.do };
  if (a.do === "move") e.m = Math.sign(Number(a.m) || 0);
  if (a.do === "portal") Object.assign(e, { slot: a.slot === 1 ? 1 : 0, x: a.x, y: a.y });
  const s = { ...g, inputs: [...g.inputs, e].sort(byTime) };
  return s;
}

// Queue what the robots do in a chamber nobody has touched yet.
function show(g, now) {
  const s = advance(g, Math.max(g.t, snap(now)));
  if (s.done) return s;
  if (s.shown === s.chamber || s.inputs.length || s.portals.some(p => p[0] || p[1]) || s.bodies.some(b => b.input)) return null;
  s.shown = s.chamber;
  const from = s.t + Math.max(0, SETTLE - s.k) * DT;
  s.inputs = track(s.chambers[s.chamber], s.players.length).inputs
    .map(({ k, ...a }, i) => ({ ...a, id: s.ids[a.s] + i + 1, at: from + (k + 1) * DT }));
  return s;
}

export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  return to - g.t < FOLD_EVERY ? null : advance(g, to);
}

export function removePlayer(g, seat, now) {
  if (!g.players[seat] || g.players[seat].out) return g;
  const s = advance(g, Math.max(g.t, snap(now)));
  s.players[seat].out = true;
  s.inputs = s.inputs.filter(a => a.s !== seat);
  const b = s.bodies[seat];
  if (b.hold >= 0) { s.cubes[b.hold].heldBy = -1; b.hold = -1; }
  s.portals[seat] = [null, null];
  if (s.players.every(p => p.out)) { s.done = true; s.finishedAt = s.t; }
  return s;
}

export function formatTime(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function result(g) {
  if (!g.done) return null;
  const winners = g.players.map((_, i) => i).filter(i => !g.players[i].out);
  const ms = (g.finishedAt ?? g.t) - g.startedAt;
  return {
    winners,
    title: winners.length ? t("All chambers cleared!") : t("Test ended"),
    lines: [
      t("Chambers: {n} of {total}", { n: Math.min(g.chamber, g.chambers.length), total: g.chambers.length }),
      t("Time: {time}", { time: formatTime(ms) }),
      t("Portals fired: {n}", { n: g.shots }),
    ],
  };
}
