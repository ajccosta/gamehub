// Telhado's rules: two people on a rooftop, two buttons each, and the last one up there gets the point.
// Pure functions over plain JSON.
//
// The fight is simulated in fixed steps from the state's time g.t (physics.js), and all that players send
// is when they pressed or let go of a button, taken in at its own time (../../shared.js). So everybody works
// out the same fight, nobody waits for the network to jump, and the host is no judge. The host folds the
// simulation in (tick) after a point, and often enough that nobody simulates far.
import { scope } from "../../i18n.js";
import { shared } from "../../shared.js";
import { ROOFS, WEAPONS, TWISTS } from "./tables.js";
import { DT, DEAD_Y, F, FR, body, boxesOf, draw, fx, groundAt, move, press, weaponOf } from "./physics.js";
import { LEVELS, levelOf, think } from "./bot.js";

const { t, tr } = scope("telhado");

export const TARGETS = [3, 5, 7, 10];
const READY_MS = 1500, PAUSE_MS = 1800;     // before a round's first shot, and after its last
const EARLY = 500, LATE = 3000;             // how far a press's time may be from the host's clock
const FOLD_LAG = 1000, FOLD_EVERY = 1500;

const pick = table => () => [["any", t("Surprise")], ...table.map(e => [e.id, tr(e.name)])];
const named = (table, v) => tr((table.find(e => e.id === v) || {}).name || "");
export const SETTINGS = [
  { key: "target", label: "Points to win", def: 5, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "weapon", label: "Weapon", def: "any", options: pick(WEAPONS), summary: v => v === "any" ? "" : named(WEAPONS, v), hint: "A surprise is a different one every round." },
  { key: "roof", label: "Rooftop", def: "any", options: pick(ROOFS), summary: v => v === "any" ? "" : named(ROOFS, v) },
  { key: "twists", label: "Twists", def: "some", options: () => [["some", t("Some rounds")], ["all", t("Every round")], ["none", t("None")]], summary: v => v === "none" ? t("no twists") : v === "all" ? t("a twist every round") : "", hint: "Wind, low gravity, falling flower pots…" },
];
const setting = (settings, key) => {
  const s = SETTINGS.find(e => e.key === key), v = settings[key];
  return s.options().some(([o]) => o === v) ? v : s.def;
};
const TWIST_ODDS = { some: .5, all: 1, none: 0 };
export const LOOKS = 6;     // how many outfits a round draws from (art.js HATS)

// Another of the table's entries than the last round's.
function another(table, was, luck) {
  const from = table.filter(e => e.id !== was);
  return from[Math.floor(luck * from.length)].id;
}

// Players with `ai` ({level}) are computer seats from the lobby; one player alone gets a computer too.
export function newGame(players, settings, now) {
  const all = players.slice(0, 2).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const at = net.snap(now), s = {
    players: all,
    target: setting(settings, "target"), only: { weapon: setting(settings, "weapon"), roof: setting(settings, "roof") }, twists: setting(settings, "twists"),
    robot: all.map(p => !!(p.ai || p.computer)),
    level: all.map(p => levelOf(p.ai && p.ai.level).id),
    seed: Math.floor(draw(at, 1) * 1e6), t: at, round: 0, count: 0,
    score: [0, 0], fx: [], shots: [], bodies: [], done: false, winner: -1,
  };
  startRound(s);
  return s;
}

function startRound(s) {
  s.round++;
  const luck = k => draw(s.seed + k, s.round), had = s.bodies;
  s.roof = s.only.roof === "any" ? another(ROOFS, s.roof, luck(1)) : s.only.roof;
  s.weapon = s.only.weapon === "any" ? another(WEAPONS, s.weapon, luck(2)) : s.only.weapon;
  if (luck(3) < TWIST_ODDS[s.twists]) s.twist = another(TWISTS, s.twist, luck(4)); else delete s.twist;
  s.hats = [Math.floor(luck(5) * LOOKS), 0];
  s.hats[1] = (s.hats[0] + 1 + Math.floor(luck(6) * (LOOKS - 1))) % LOOKS;
  s.sky = Math.floor(luck(7) * 4);
  s.gust = Math.round(luck(8) * 628) / 100;
  s.from = s.t; s.go = s.t + READY_MS;
  delete s.over;
  s.shots = [];
  const boxes = boxesOf(s), starts = ROOFS.find(r => r.id === s.roof).starts;
  s.bodies = starts.map((x, i) => {
    const p = body(x, groundAt(boxes, x) - F - FR, i ? -1 : 1);
    // Buttons still held from the last round stay held, but only a new press jumps.
    if (had[i]) { p.j = had[i].j; p.f = had[i].f; }
    p.stood = s.t;
    return p;
  });
  s.minds = [0, 1].map(i => ({ next: s.go + Math.floor(luck(9 + i) * 350), wait: 0 }));
}

// Who fell: the first one down gives the other the point; both in the same instant, nobody.
function falls(s) {
  const down = s.bodies.map(p => p.y > DEAD_Y);
  if (!down[0] && !down[1]) return;
  const to = down[0] && down[1] ? -1 : down[0] ? 1 : 0;
  s.over = { at: s.t, to };
  s.bodies.forEach((p, i) => { if (down[i]) fx(s, "fall", p.x, DEAD_Y, { s: i }); });
  if (to < 0) return;
  s.score[to]++;
}

function step(s) {
  s.t += DT;
  if (s.over) {
    if (s.score.some(n => n >= s.target)) {
      if (s.t - s.over.at >= PAUSE_MS / 2) { s.done = true; s.winner = s.score[0] >= s.target ? 0 : 1; return; }
    } else if (s.t - s.over.at >= PAUSE_MS) return startRound(s);
  }
  const w = weaponOf(s);
  for (const i of [0, 1]) if (s.robot[i]) think(s, i, w);
  move(s);
  if (!s.over) falls(s);
}

// A press: which of the seat's two buttons are down from now on (j jump, f shoot).
function apply(s, { seat, j, f }) {
  const p = s.bodies[seat];
  if (s.robot[seat] || !p || (p.j === (j ? 1 : 0) && p.f === (f ? 1 : 0))) return false;
  press(s, seat, j ? 1 : 0, f ? 1 : 0);
  return true;
}

// How presses are shared between devices, and the simulation that takes them in (../../shared.js).
export const net = shared({ dt: DT, fields: { j: 0, f: 0 }, early: EARLY, late: LATE, step, apply });
export const { stepTo, advance } = net;

// Actions, all from the seat whose buttons they are:
//   {t: "hit", at, j, f}  from time `at` on, jump is held (j 1) or not (0), and shoot (f)
//   {t: "robot"}          the computer takes that seat over
//   {t: "sync"}           run the fight on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !(seat === 0 || seat === 1)) return null;
  if (a.t === "sync") { const to = net.snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  return a.t === "hit" && !g.robot[seat] ? net.enter(g, seat, a, now) : null;
}

export function tick(g, now) {
  if (g.done) return null;
  const to = net.snap(now - FOLD_LAG);
  if (to <= g.t) return null;
  const s = advance(g, to);
  return to - g.t >= FOLD_EVERY || s.done || s.score[0] + s.score[1] > g.score[0] + g.score[1] ? s : null;
}

// The computer takes a seat over at its usual level.
function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, net.snap(now)));
  if (s.done) return s;
  press(s, seat, 0, s.bodies[seat].f);
  s.robot[seat] = true;
  s.level[seat] = levelOf().id;
  return s;
}

// A player who leaves hands their seat to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
export { LEVELS };
