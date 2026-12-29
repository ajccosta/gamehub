// Mini Golf's rules, as pure functions. Everyone plays the same hole in turn, one putt a turn: pull
// back from your ball and let go. The ball rolls by the course's own physics (course.js) until it
// stops, drops or goes in the water (back where it was, one stroke added). A ball that's in waits for
// the rest; a ball that has taken CAP strokes is picked up at CAP. Lowest total over the course wins.
//
// Seats 0..humans-1 are the hub's players; the computer players the lobby asked for sit after them,
// and the host plays their putts (tick) a moment after the last roll has been shown.
import { HOLES, COURSES, course } from "./holes.js";
import { MAX_PUTT, roll } from "./course.js";
import { SKILLS, choose } from "./computer.js";
import { COLORS } from "./art.js";
import { clone, cap } from "../bodies.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("minigolf");

export const CAP = 6, MAX_PLAYERS = 6;
const THINK_MS = 800;

const SKILL_SUMMARIES = [msg("gentle computer"), msg("steady computer"), msg("sharp computer")];

export const SETTINGS = [
  { key: "holes", label: "Course", def: 9, options: () => COURSES.map(v => [v, t("{v} holes", { v })]), summary: v => t("{v} holes", { v }) },
  { key: "cpus", label: "Computer players", def: 1, // (nobody playing: enough computers for a match)
    options: n => Array.from({ length: Math.max(1, MAX_PLAYERS - n + 1) }, (_, i) => [i, i ? String(i) : t("None")]).slice(n ? 0 : 2),
    summary: v => v ? t("{v} {v|computer|computers}", { v }) : "" },
  { key: "skill", label: "Computer", def: 1, options: () => SKILLS.map(([name], i) => [i, tr(name)]), summary: v => tr(SKILL_SUMMARIES[v]), hidden: st => !Number(st.cpus) },
];

export const holeOf = g => g.holes[g.hole];
export const isComputer = (g, seat) => !!(g.players[seat] && g.players[seat].cpu);
const playing = (g, seat) => !g.players[seat].out && !g.balls[seat].done;
const tee = h => ({ x: HOLES[h].tee[0], y: HOLES[h].tee[1], n: 0, done: false, in: false });

export function newGame(players, settings, now) {
  const len = COURSES.includes(settings.holes) ? settings.holes : 9;
  const cpus = Math.max(players.length ? 0 : 2, Math.min(MAX_PLAYERS - players.length, settings.cpus | 0));
  const all = [...players.map(p => ({ ...p })), ...Array.from({ length: cpus }, (_, i) => ({ name: `Computer ${cpus > 1 ? i + 1 : ""}`.trim(), color: COLORS.computer[i], cpu: true }))];
  const holes = course(len);
  return {
    players: all, humans: players.length, holes, hole: 0,
    skill: SKILLS[settings.skill] ? settings.skill : 1,
    balls: all.map(() => tee(holes[0])), cards: all.map(() => []),
    turn: 0, last: null, replay: null, at: now, dur: 0, done: false, seed: now % 2147483647 || 1,
  };
}

// The seat to putt now (a computer's too), or -1 once it's over.
export const seatOn = g => g.done ? -1 : g.turn;
// The hub's seat to putt now, or -1 on a computer's turn.
export const turnOf = g => g.done || isComputer(g, g.turn) ? -1 : g.turn;
export const computerTurn = g => !g.done && isComputer(g, g.turn);

// Strokes so far: the holes played and the one on.
export const total = (g, seat) => g.cards[seat].reduce((a, b) => a + b, 0) + (g.done ? 0 : g.balls[seat].n);
export const parSoFar = g => g.holes.slice(0, g.hole).reduce((a, h) => a + HOLES[h].par, 0);

// The next seat after `from` still playing the hole, or -1 when nobody is.
function after(g, from) {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) { const s = (from + k) % n; if (playing(g, s)) return s; }
  return -1;
}

// Everyone has holed out (or been picked up): the cards take the scores and the next hole starts, the
// lead going round the table.
function nextHole(s) {
  s.balls.forEach((b, i) => s.cards[i].push(b.n));
  s.hole++;
  if (s.hole >= s.holes.length) { s.done = true; return; }
  s.balls = s.players.map(p => ({ ...tee(s.holes[s.hole]), done: !!p.out }));
  s.turn = after(s, (s.hole + s.players.length - 1) % s.players.length);
  if (s.turn < 0) s.done = true;
}

// The putt, rolled, and the turn passed on.
function play(g, seat, vx, vy, now) {
  const s = clone(g), h = holeOf(g), from = g.balls[seat], r = roll(h, from, vx, vy, now), b = s.balls[seat];
  s.replay = { h, seat, from: { x: from.x, y: from.y }, vx, vy, t0: now };
  s.at = now; s.dur = r.ms;
  b.x = r.x; b.y = r.y; b.n += r.wet ? 2 : 1;
  if (r.in) { b.in = b.done = true; s.last = { type: "in", seat, n: b.n, par: HOLES[h].par }; }
  else if (b.n >= CAP) { b.n = CAP; b.done = true; s.last = { type: "cap", seat }; }
  else s.last = { type: r.wet ? "wet" : "putt", seat };
  s.turn = after(s, seat);
  if (s.turn < 0) nextHole(s);
  return s;
}

// Actions:
//   {t: "putt", vx, vy}  the seat on turn putts
//   {t: "cpu"}           anyone: the computer putts, once the last roll has been shown
export function act(g, seat, a, now) {
  if (g.done || !a) return null;
  if (a.t === "cpu") return tick(g, now);
  if (a.t !== "putt" || seat !== turnOf(g)) return null;
  if (![a.vx, a.vy].every(Number.isFinite) || a.vx * a.vx + a.vy * a.vy < 1e-6) return null;
  const v = { vx: a.vx, vy: a.vy };
  cap(v, MAX_PUTT);
  return play(g, seat, v.vx, v.vy, now);
}

export function tick(g, now) {
  if (!computerTurn(g) || now < g.at + g.dur + THINK_MS) return null;
  const f = choose(holeOf(g), g.balls[g.turn], g.skill, g.seed, now);
  const s = play(g, g.turn, f.vx, f.vy, now);
  s.seed = f.seed;
  return s;
}

// The putt an automatic player would make for whoever is on turn (the hover preview's, and tests').
export const suggest = (g, t0) => choose(holeOf(g), g.balls[g.turn], g.skill, g.seed, t0);

// A player who leaves is out: their ball comes off and the turn moves on if it was theirs.
export function removePlayer(g, seat, now) {
  if (g.done) return g;   // the result stands
  const s = clone(g);
  if (!s.players[seat] || s.players[seat].out) return s;
  s.players[seat].out = true;
  s.balls[seat].done = true;
  if (s.turn === seat) {
    s.at = now; s.dur = 0;
    s.turn = after(s, seat);
    if (s.turn < 0) nextHole(s);
  }
  return s;
}

// Lowest total among those still in wins; a computer's win names it.
export function result(g) {
  if (!g.done) return null;
  const seats = g.players.map((_, i) => i).filter(i => !g.players[i].out);
  const best = Math.min(...seats.map(i => total(g, i)));
  const top = seats.filter(i => total(g, i) === best), par = parSoFar(g);
  const vs = n => n === par ? t("level par") : n < par ? t("{n} under par", { n: par - n }) : t("{n} over par", { n: n - par });
  const winners = top.filter(i => !isComputer(g, i));
  return {
    winners,
    ...(!winners.length && top.length && { title: t("{name} wins", { name: g.players[top[0]].name }) }),
    lines: seats.slice().sort((a, b) => total(g, a) - total(g, b)).map(i => t("{name}: {n} ({vs})", { name: g.players[i].name, n: total(g, i), vs: vs(total(g, i)) })),
  };
}
