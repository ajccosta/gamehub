// Portals' rules, as pure functions over plain JSON. One to four players, each number with a set of
// chambers of its own. Everyone has their own linked pair of portals and can go through any open pair.
import { SETS, MAX_PLAYERS, setOf } from "./chambers.js";
import { DT, chamberOf, enterChamber, advance, snap, byTime, say, DEEDS } from "./physics.js";
import { SETTLE, track } from "./solutions.js";
import { cleared } from "./progress.js";
import { clone } from "../bodies.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("portals");

export { MAX_PLAYERS };

export const SETTINGS = [
  {
    // The chamber the game starts in; it goes on to the last one of the set.
    key: "start",
    label: "Start at",
    def: 1,
    options(n) {
      const set = SETS[Math.min(Math.max(n, 1), MAX_PLAYERS) - 1], done = cleared();
      return set.map((ch, i) => [i + 1, `${done.has(ch.id) ? "✓ " : ""}${i + 1}. ${tr(ch.name)}`]);
    },
    summary: v => t("from chamber {v}", { v }),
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
  const chambers = setOf(players.length);
  const at = snap(now);
  const g = {
    players: players.map(p => ({ ...p })),
    chambers,        // the whole set for this many players, as places in CHAMBERS
    chamber: Math.min(Math.max(Math.floor(Number(settings.start)) || 1, 1), chambers.length) - 1,
    cleared: [],     // ids of the chambers finished in this game
    k: 0,            // steps since this chamber began
    bodies: [],
    cubes: [],
    portals: [],
    on: [],          // buttons and sensors that are active
    pressed: {},     // when each button was last down in this chamber: some stay on for a while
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
  if (s.done || s.players.some(p => p.out)) return s;
  if (s.shown === s.chamber || s.inputs.length || s.portals.some(p => p[0] || p[1]) || s.bodies.some(b => b.input)) return null;
  s.shown = s.chamber;
  const from = s.t + Math.max(0, SETTLE - s.k) * DT;
  s.inputs = track(s.chambers[s.chamber]).inputs
    .map(({ k, ...a }, i) => ({ ...a, id: s.ids[a.s] + i + 1, at: from + (k + 1) * DT }));
  return s;
}

export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  return to - g.t < FOLD_EVERY ? null : advance(g, to);
}

// A chamber for three can't be done by two: whoever is left goes on in their own set, as far along as they were.
export function removePlayer(g, seat, now) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  const s = advance(g, Math.max(g.t, snap(now)));
  s.players[seat].out = true;
  const left = s.players.filter(p => !p.out).length;
  if (!left) {
    s.done = true;
    s.finishedAt = s.t;
    return s;
  }
  s.inputs = [];
  s.chambers = setOf(left);
  s.chamber = Math.min(s.chamber, s.chambers.length - 1);
  s.shown = -1;
  enterChamber(s);
  say(s, "reset");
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
      t("Chambers cleared: {n}", { n: g.cleared.length }),
      t("Time: {time}", { time: formatTime(ms) }),
      t("Portals fired: {n}", { n: g.shots }),
    ],
  };
}
