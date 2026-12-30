// The quiz's rules: pure functions over a plain-JSON game. A question runs ready (what kind is coming) → ask (everyone
// answers at once, once) → reveal, until the last one. What a question is and how right an answer is come from types.js
// and kinds.js; here are the clock, the points and the computer players, who answer inside `tick`.
import { typeById } from "./types.js";
import { KINDS } from "./kinds.js";
import { SETTINGS } from "./settings.js";
import { plan, question } from "./plan.js";
import { random, mix } from "./chance.js";
import { readSettings } from "../../settings.js";

export const READY_MS = 3500, REVEAL_MS = 8000;
const BASE = 500, SPEED = 500;             // points for being right, and for being fast (or nearest)
const STEEP = { base: 200, speed: 800 };   // when seeing more makes it easier
// How often a computer player knows the answer, and the part of the time it takes at least and at most.
export const LEVELS = [
  { id: "easy", name: "Easy", knows: .35, from: .35, to: .85 },
  { id: "normal", name: "Normal", knows: .6, from: .25, to: .65, def: true },
  { id: "hard", name: "Hard", knows: .85, from: .12, to: .4 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

const copy = x => JSON.parse(JSON.stringify(x));
export const active = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
const humans = g => active(g).filter(i => !g.players[i].ai);
const waiting = g => active(g).filter(i => !g.answers[i]);

export function newGame(players, settings = {}, now = 0) {
  const set = readSettings(SETTINGS, settings), seed = Math.floor(Math.abs(now || 0)) % 2147483646 + 1;
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color, ...(p.ai ? { ai: levelOf(p.ai.level).id } : {}) })), set, seed,
    scores: players.map(() => 0), hits: players.map(() => 0), asked: [], n: 0, done: false,
  };
  g.plan = plan(set, seed, now);
  g.total = g.plan.length;
  getReady(g, now);
  return g;
}

const blank = g => g.players.map(() => null);
function getReady(g, now) {
  Object.assign(g, { phase: "ready", type: g.plan[g.n][0], at: now, ends: now + READY_MS, q: null, answers: blank(g), gains: blank(g), went: [] });
  delete g.bots;
}
function askIt(g, now) {
  const q = question(g, g.n), kind = KINDS[q.kind], ms = Math.round(g.set.secs * 1000 * kind.time);
  g.asked.push(q.key);
  Object.assign(g, { phase: "ask", q, at: now, ends: now + ms });
  g.bots = active(g).filter(i => g.players[i].ai).map(i => {
    const rng = random(mix(g.seed, "bot", g.n, i)), l = levelOf(g.players[i].ai), hard = typeById(q.type).items[g.plan[g.n][1]].level;
    return { seat: i, at: now + Math.round(ms * (l.from + rng() * (l.to - l.from))), v: kind.guess(q, rng() < l.knows + (2 - hard) * .12, rng) };
  });
}
// Takes the computers' answers that are due, or all of them.
function bots(g, now, all) {
  const due = g.bots.filter(b => all || b.at <= now);
  for (const b of due) if (!g.players[b.seat].out && !g.answers[b.seat]) g.answers[b.seat] = { v: b.v, at: b.at };
  g.bots = g.bots.filter(b => !due.includes(b));
  return due.length > 0;
}

// The points for each answer to a question that is over. Also how right each was, 0 to 1.
export function points(q, answers, at, ends) {
  const kind = KINDS[q.kind], { base, speed } = q.steep ? STEEP : { base: BASE, speed: SPEED };
  const share = answers.map(a => a ? kind.share(q, a.v) : 0), best = Math.max(0, ...share);
  return answers.map((a, i) => {
    if (!a) return null;
    const extra = kind.nearest ? (share[i] === best ? 1 : 0) : Math.max(0, Math.min(1, (ends - a.at) / (ends - at)));
    const pts = kind.nearest ? base * share[i] + (share[i] > 0 ? speed * extra : 0) : (base + speed * extra) * share[i];
    return { pts: Math.round(pts / 10) * 10, share: Math.round(share[i] * 1000) / 1000, ...(kind.nearest && share[i] > 0 && extra ? { best: true } : {}) };
  });
}
function close(g, now) {
  bots(g, now, true);
  g.gains = points(g.q, g.answers, g.at, g.ends);
  g.gains.forEach((x, i) => { if (x) { g.scores[i] += x.pts; if (x.best || x.share === 1) g.hits[i]++; } });
  Object.assign(g, { phase: "reveal", at: now, ends: now + REVEAL_MS, went: [] });
}
function goOn(g, now) {
  if (g.n + 1 >= g.total) { g.done = true; g.ends = now; return; }
  g.n++;
  getReady(g, now);
}
const allIn = g => (humans(g).length ? humans(g) : active(g)).every(i => g.answers[i]);
const allWent = g => humans(g).every(i => g.went.includes(i));

// What a player may do in each phase; each changes g (a copy) and returns false to refuse. The view sends the number of
// the question it was looking at, so a late tap can't land in the next one.
const ACTIONS = {
  ready: { start: (g, seat, a, now) => askIt(g, now) },
  ask: {
    answer(g, seat, a, now) {
      if (g.answers[seat] || !KINDS[g.q.kind].fits(g.q, a.v)) return false;
      g.answers[seat] = { v: copy(a.v), at: now };
      if (allIn(g)) close(g, now);
    },
  },
  reveal: {
    next(g, seat, a, now) {
      if (g.went.includes(seat)) return false;
      g.went.push(seat);
      if (allWent(g)) goOn(g, now);
    },
  },
};
export function act(g0, seat, a, now) {
  if (!g0 || g0.done || !a || typeof a !== "object" || a.turn !== g0.n || !g0.players[seat] || g0.players[seat].out || now >= g0.ends) return null;
  const does = ACTIONS[g0.phase];
  if (typeof a.t !== "string" || !Object.hasOwn(does, a.t)) return null;
  const g = copy(g0);
  return does[a.t](g, seat, a, now) === false ? null : g;
}

export function tick(g0, now) {
  if (g0.done) return null;
  if (g0.phase === "ask" && now < g0.ends) {
    if (!g0.bots.some(b => b.at <= now)) return null;
    const g = copy(g0);
    bots(g, now);
    if (!waiting(g).length) close(g, now);
    return g;
  }
  if (now < g0.ends) return null;
  const g = copy(g0);
  if (g.phase === "ready") askIt(g, now); else if (g.phase === "ask") close(g, now); else goOn(g, now);
  return g;
}

export function removePlayer(g0, seat, now) {
  if (g0.done || !g0.players[seat] || g0.players[seat].out) return g0;   // a finished game keeps its winners
  const g = copy(g0);
  g.players[seat].out = true;
  if (active(g).length < 2) { g.done = true; return g; }
  if (g.phase === "ask" && allIn(g)) close(g, now);
  else if (g.phase === "reveal" && humans(g).length && allWent(g)) goOn(g, now);
  return g;
}

// The game as the device playing `seats` may see it: no questions to come, and until a question is over neither what is
// right nor what anybody else answered, only that they did.
const SECRET = ["right", "after", "off", "key"];
export function redact(g, seats) {
  if (g.done) return g;
  const { seed, plan: _, bots: __, asked: ___, ...seen } = g;
  if (g.phase !== "ask") return seen;
  seen.q = Object.fromEntries(Object.entries(g.q).filter(([k]) => !SECRET.includes(k)));
  seen.answers = g.answers.map((a, i) => a && !seats.includes(i) ? { in: true } : a);
  return seen;
}

export const ranking = g => g.players.map((_, i) => i).sort((a, b) => !!g.players[a].out - !!g.players[b].out || g.scores[b] - g.scores[a] || g.hits[b] - g.hits[a]);
// The most points win; when level, the most right answers.
export function winners(g) {
  const on = active(g), top = on.length ? ranking(g)[0] : -1;
  return on.filter(i => g.scores[i] === g.scores[top] && g.hits[i] === g.hits[top]);
}

