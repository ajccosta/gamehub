// Pool's computer player, the `ai` hook the review's search (src/ai/search.js) plays through, and the
// shot list the hover preview picks from. A computer seat cues like a person: it tries each shot of the
// list a few times over with its level's unsteadiness, takes the one that turns out best on average, and
// plays it as unsteadily (decide). In the search a position is the game itself; its moves are a short list
// of candidate shots worked out by geometry (pots by the ghost-ball method into each pocket with a
// clear path, at a few powers and spins, plus safe hits when nothing goes), each played out with the
// rules' own act(), so the computer sees exactly where the balls will stop.
import { act, newGame, tableOf, onBalls, canPlace, sideOf, mustCall, VARIANTS } from "./rules.js";
import { pockets, firstBall, start, step } from "./physics.js";
import { tanh } from "../../ai/net.js";
import { LEVELS } from "../../ai/levels.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("pool");

const POTS = 6, SAFE = 4;
const STROKES = [[.45, 0], [.6, 0], [.8, 0], [.6, -.7], [.6, .7]];
const hyp = (x, y) => Math.sqrt(x * x + y * y);

// Where to send a ball for pocket k: just inside its mouth, not the hole's middle, which lies behind the
// cushions.
const mouths = new Map();
function mouth(t, k) {
  if (!mouths.has(t)) mouths.set(t, pockets(t).map(p => ({ x: Math.max(MOUTH, Math.min(t.L - MOUTH, p.x)), y: p.x > MOUTH && p.x < t.L - MOUTH ? (p.y < 0 ? 0 : t.W) : Math.max(MOUTH, Math.min(t.W - MOUTH, p.y)) })));
  return mouths.get(t)[k];
}
const MOUTH = 2.5;

// The aim that sends ball b along u, for this stroke. A cut ball is thrown a little off the line of
// centres by friction, more or less with the spin, so the hit is tried on its own and corrected.
function sight(t, w, b, u, power, spin) {
  let nx = u.x, ny = u.y, dx = 0, dy = 0;
  for (let i = 0; i < 3; i++) {
    const ax = b.x - nx * 2 * t.R - w.x, ay = b.y - ny * 2 * t.R - w.y, d = hyp(ax, ay);
    dx = ax / d; dy = ay / d;
    if (i === 2) break;
    const sim = start(t, [{ id: 0, x: w.x, y: w.y }, { id: b.id, x: b.x, y: b.y }], { dx, dy, power, spin, side: 0 });
    while (sim.moving && sim.first === null) step(sim);
    const o = sim.balls.find(c => c.id === b.id), v = o && hyp(o.vx, o.vy);
    if (!v) break;
    // Turn the line of centres back by the angle it went wrong (small, so its sine will do).
    const e = (o.vx * u.y - o.vy * u.x) / v, mx = nx - ny * e, my = ny + nx * e, m = hyp(mx, my);
    nx = mx / m; ny = my / m;
  }
  return { dx, dy };
}

// Pots from the white at w: [{dx, dy, id, ease}] best first. Ease falls with distance and cut.
function pots(g, w, seat = g.turn) {
  const t = tableOf(g), R = t.R, on = onBalls(g, seat), others = g.balls.filter(b => b.id !== 0), out = [];
  for (const b of others) {
    if (!on.includes(b.id)) continue;
    pockets(t).forEach((_, k) => {
      const p = mouth(t, k);
      const ox = p.x - b.x, oy = p.y - b.y, d2 = hyp(ox, oy);
      if (d2 < 1e-6) return;
      const ux = ox / d2, uy = oy / d2, gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
      const ax = gx - w.x, ay = gy - w.y, d1 = hyp(ax, ay);
      if (d1 < R) return;
      const dx = ax / d1, dy = ay / d1, cut = dx * ux + dy * uy;
      if (cut < 0.3) return;
      // Middle pockets only take balls coming at them fairly square.
      if (k >= 4 && Math.abs(uy) < 0.55) return;
      const hit = firstBall(t, others, w.x, w.y, dx, dy);
      if (!hit || hit.id !== b.id || hit.t < d1 - R * .3) return;
      const block = firstBall(t, others, b.x, b.y, ux, uy, b.id);
      if (block && block.t < d2) return;
      out.push({ dx, dy, b, k, u: { x: ux, y: uy }, ease: cut * cut * 100 / (d1 + 1.6 * d2 + 40) });
    });
  }
  return out.sort((a, b) => b.ease - a.ease);
}

// Where to put the white with ball in hand: behind the easiest pots, else where it is.
function places(g) {
  const t = tableOf(g), list = [], cur = g.balls.find(b => b.id === 0);
  if (cur && canPlace(g, cur.x, cur.y)) list.push({ x: cur.x, y: cur.y });
  const on = onBalls(g, g.turn);
  for (const b of g.balls) {
    if (!on.includes(b.id)) continue;
    for (const p of pockets(t)) {
      const ox = b.x - p.x, oy = b.y - p.y, d = hyp(ox, oy);
      for (const back of [18, 30, 45]) {
        const x = b.x + ox / d * back, y = b.y + oy / d * back;
        if (canPlace(g, x, y)) { list.push({ x, y }); break; }
      }
    }
  }
  if (!list.length) for (let x = t.R; x < t.L; x += 8) for (let y = t.R; y < t.W; y += 8) if (canPlace(g, x, y)) { list.push({ x, y }); if (list.length > 6) return list; }
  return list;
}

// The pocket most nearly straight ahead: the one to call with a shot that isn't meant to pot.
function ahead(t, w, dx, dy) {
  const cos = pockets(t).map(p => ((p.x - w.x) * dx + (p.y - w.y) * dy) / hyp(p.x - w.x, p.y - w.y));
  return cos.indexOf(Math.max(...cos));
}

// The candidate shots, as hub actions.
export function shots(g) {
  if (g.done) return [];
  const t = tableOf(g), at = g.inHand ? places(g) : [g.balls.find(b => b.id === 0)].filter(Boolean);
  const out = [], key = new Set();
  const calls = mustCall(g);
  const add = (w, dx, dy, power, spin, pocket) => {
    const k = `${w.x.toFixed(1)},${w.y.toFixed(1)},${dx.toFixed(4)},${dy.toFixed(4)},${power},${spin}`;
    if (key.has(k)) return;
    key.add(k);
    out.push({ t: "shot", dx, dy, power, spin, side: 0, ...(g.inHand && { at: { x: w.x, y: w.y } }), ...(calls && { call: pocket ?? ahead(t, w, dx, dy) }) });
  };
  // Pool's break: hard at the head ball.
  if (g.shots === 0 && g.variant !== "snooker") {
    const w = at[0], apex = g.balls.filter(b => b.id !== 0).reduce((a, b) => a.x < b.x ? a : b), d = hyp(apex.x - w.x, apex.y - w.y);
    add(w, (apex.x - w.x) / d, (apex.y - w.y) / d, 1, 0);
    add(w, (apex.x - w.x) / d, (apex.y - w.y + t.R * .4) / d, .9, 0);
    return out;
  }
  const all = at.flatMap(w => pots(g, w).map(p => ({ ...p, w }))).sort((a, b) => b.ease - a.ease);
  for (const p of all.slice(0, POTS)) for (const [power, spin] of STROKES) { const a = sight(t, p.w, p.b, p.u, power, spin); add(p.w, a.dx, a.dy, power, spin, p.k); }
  // Safe hits: full on the nearest balls on, soft and firm, from the first place.
  const w = at[0];
  if (w) {
    const on = onBalls(g, g.turn), others = g.balls.filter(b => b.id !== 0);
    const legal = b => { const d = hyp(b.x - w.x, b.y - w.y), hit = firstBall(t, others, w.x, w.y, (b.x - w.x) / d, (b.y - w.y) / d); return !!hit && on.includes(hit.id); };
    const list = g.balls.filter(b => on.includes(b.id)), open = list.filter(legal);
    // Balls behind another that isn't on only do when there is nothing better: hitting that one is a foul.
    const near = (open.length ? open : list).sort((a, b) => hyp(a.x - w.x, a.y - w.y) - hyp(b.x - w.x, b.y - w.y));
    for (const b of near.slice(0, SAFE)) {
      const d = hyp(b.x - w.x, b.y - w.y);
      for (const power of [.3, .5]) add(w, (b.x - w.x) / d, (b.y - w.y) / d, power, 0);
      // and a thin touch off its side, for snooker's safeties
      const sx = -(b.y - w.y) / d * t.R * 1.7, sy = (b.x - w.x) / d * t.R * 1.7, e = hyp(b.x + sx - w.x, b.y + sy - w.y);
      add(w, (b.x + sx - w.x) / e, (b.y + sy - w.y) / e, .35, 0);
    }
  }
  return out;
}

// A position: the game without the last shot's replay or the clock, and its shots once asked for.
export function encode(g) {
  const { last, until, limit, ...rest } = g;
  return { g: rest, list: null };
}
const listOf = p => p.list || (p.list = shots(p.g));

// A player may aim anywhere, so the list seldom holds the shot they played: it joins the list, to be
// weighed against the computer's own.
const same = (a, b) => ["dx", "dy", "power", "spin"].every(k => a[k] === b[k]) && (a.side || 0) === (b.side || 0) && a.call === b.call &&
  (a.at ? !!b.at && a.at.x === b.at.x && a.at.y === b.at.y : !b.at);
function moveOf(a, p) {
  if (!a || a.t !== "shot" || p.g.done) return null;
  const list = listOf(p), i = list.findIndex(b => same(a, b));
  return i < 0 ? list.push(a) - 1 : i;
}

// A shot by what it does: "the 3 into a corner pocket, 60%, topspin".
const TOUCH = .2;             // off the middle of the white before the spin is worth a word
function describe(m, p) {
  const g = p.g, a = listOf(p)[m], after = a && act(g, g.turn, a, 0);
  if (!after) return "?";
  const V = VARIANTS[g.variant], name = id => tr(V.ballName(id)), on = onBalls(g, g.turn), n = Math.round(a.power * 100);
  const { potted, before, shot } = after.last, w = before.find(b => b.id === 0);
  const pot = potted.find(b => on.includes(b.id)) || potted[0], hit = firstBall(V.table, before.filter(b => b.id !== 0), w.x, w.y, shot.dx, shot.dy);
  const what = g.shots === 0 ? t("the break, {n}%", { n })
    : pot ? pot.pocket >= 4 ? t("{ball} into a middle pocket, {n}%", { ball: name(pot.id), n }) : t("{ball} into a corner pocket, {n}%", { ball: name(pot.id), n })
    : hit ? t("a hit on {ball}, {n}%", { ball: name(hit.id), n }) : t("off the cushion, {n}%", { n });
  const spun = a.spin > TOUCH ? t("{shot}, topspin", { shot: what }) : a.spin < -TOUCH ? t("{shot}, backspin", { shot: what }) : what;
  return after.last.foul ? t("{shot}, a foul", { shot: spun }) : spun;
}

export const turn = p => p.g.done ? -1 : p.g.turn;
export const side = (p, seat) => sideOf(p.g, seat);
export function result(p, me) {
  if (!p.g.done) return null;
  return p.g.winner === sideOf(p.g, me) ? 1 : -1;
}
export const moves = p => listOf(p).map((_, i) => i);
export function play(p, m) {
  const next = act(p.g, p.g.turn, listOf(p)[m], 0);
  if (!next) return { g: { ...p.g, done: true, winner: 1 - sideOf(p.g, p.g.turn) }, list: [] };
  delete next.last;
  return { g: next, list: null };
}

export function hash(p) {
  const g = p.g;
  let a = 0x811c9dc5 ^ g.turn, b = Math.imul(0x9e3779b9 ^ (g.turn * 31), 0x5bd1e995);
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; };
  for (const ball of g.balls) { mix(ball.id); mix(Math.round(ball.x * 10)); mix(Math.round(ball.y * 10)); }
  mix(g.inHand ? g.inHand.length : 0); mix(g.scores[0] * 1000 + g.scores[1]); mix(typeof g.on === "number" ? g.on : g.on.length);
  if (g.up) { mix(g.up[0]); mix(g.up[1]); }
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// The frame as the variant sees it for me, plus how easy the next pot is for whoever is on, and ball
// in hand for them.
export function evaluate(p, me) {
  const g = p.g, V = VARIANTS[g.variant], w = g.balls.find(b => b.id === 0);
  const best = g.inHand ? 1.2 : w ? (pots(g, w)[0] || { ease: 0 }).ease : 0;
  const edge = (Math.min(best, 1.2) + (g.inHand ? .3 : 0)) * (side(p, g.turn) === side(p, me) ? 1 : -1);
  return 0.95 * tanh(V.value(g, side(p, me)) * 3 + edge * .6);
}

export function order(p, list) {
  return list;
}

// How steady each level is: `aim` is how far off line a shot goes (radians, one standard deviation),
// `pace` how far off its power (a share of it), and `tries` how often it pictures each shot.
const STEADY = {
  easy: { aim: .02, pace: .15, tries: 2 },
  normal: { aim: .008, pace: .08, tries: 5 },
  hard: { aim: .003, pace: .04, tries: 8 },
  max: { aim: .0008, pace: .015, tries: 8 },
};
const levels = LEVELS.map(l => ({ ...l, ...STEADY[l.id] }));

// Random numbers around 0, about 1 wide, from a position's hash: the same table gets the same shot.
function wobbler(seed) {
  let s = seed % 2147483646 + 1;
  const next = () => (s = s * 48271 % 2147483647) / 2147483647;
  return () => (next() + next() + next() + next() + next() + next() - 3) * Math.SQRT2;
}
function wobble(shot, level, off) {
  const e = level.aim * off(), dx = shot.dx - shot.dy * e, dy = shot.dy + shot.dx * e, d = hyp(dx, dy);
  return { ...shot, dx: dx / d, dy: dy / d, power: Math.max(.03, Math.min(1, shot.power * (1 + level.pace * off()))) };
}

// `id` is a level, or a budget from the review, which wants the steadiest hand.
export function decide(g, seat, id) {
  if (g.done || g.turn !== seat) return null;
  const level = levels.find(l => id && id.ms ? l.id === "max" : l.id === id) || levels.find(l => l.def), p = encode(g), off = wobbler(hash(p)[0]);
  let best = null, most = -Infinity;
  for (const shot of listOf(p)) {
    let sum = 0;
    for (let i = 0; i < level.tries; i++) {
      const after = { g: act(p.g, seat, wobble(shot, level, off), 0) };
      const end = after.g ? result(after, seat) : -1;
      sum += end === null ? evaluate(after, seat) : end;
    }
    if (sum > most) { most = sum; best = shot; }
  }
  return best && wobble(best, level, off);
}

export const ai = {
  encode, moves, play, turn, side, result, hash, evaluate, order, decide, levels,
  action: (m, p) => listOf(p)[m],
  moveOf, describe,
  // How the pack bursts turns on a hair's breadth, which no player controls.
  luck: p => p.g.shots === 0 && p.g.variant !== "snooker",
  nets: [],
  training: {
    newGame(rand) {
      const variants = Object.keys(VARIANTS);
      return newGame([{ name: "P0", color: "" }, { name: "P1", color: "" }], { variant: variants[Math.floor(rand() * variants.length)] }, Math.floor(rand() * 1e9));
    },
  },
};
