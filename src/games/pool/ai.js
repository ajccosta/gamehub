// Pool's computer player: the `ai` hook the search engine (src/ai/search.js) plays through, and the
// shot list the hover preview picks from. A position is the game itself; its moves are a short list
// of candidate shots worked out by geometry (pots by the ghost-ball method into each pocket with a
// clear path, at a few powers and spins, plus safe hits when nothing goes), each played out with the
// rules' own act(), so the computer sees exactly where the balls will stop.
import { act, newGame, tableOf, onBalls, canPlace, VARIANTS } from "./rules.js";
import { pockets, firstBall } from "./physics.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const { t } = scope("pool");

const POTS = 6, SAFE = 4;
const STROKES = [[.45, 0], [.6, 0], [.8, 0], [.6, -.7], [.6, .7]];
const hyp = (x, y) => Math.sqrt(x * x + y * y);

// Pots from the white at w: [{dx, dy, id, ease}] best first. Ease falls with distance and cut.
function pots(g, w, seat = g.turn) {
  const t = tableOf(g), R = t.R, on = onBalls(g, seat), others = g.balls.filter(b => b.id !== 0), out = [];
  for (const b of others) {
    if (!on.includes(b.id)) continue;
    pockets(t).forEach((p, k) => {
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
      out.push({ dx, dy, id: b.id, ease: cut * cut * 100 / (d1 + 1.6 * d2 + 40) });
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

// The candidate shots, as hub actions.
export function shots(g) {
  if (g.done) return [];
  const t = tableOf(g), at = g.inHand ? places(g) : [g.balls.find(b => b.id === 0)].filter(Boolean);
  const out = [], key = new Set();
  const add = (w, dx, dy, power, spin) => {
    const k = `${w.x.toFixed(1)},${w.y.toFixed(1)},${dx.toFixed(4)},${dy.toFixed(4)},${power},${spin}`;
    if (key.has(k)) return;
    key.add(k);
    out.push({ t: "shot", dx, dy, power, spin, ...(g.inHand && { at: { x: w.x, y: w.y } }) });
  };
  // Pool's break: hard at the head ball.
  if (g.shots === 0 && g.variant !== "snooker") {
    const w = at[0], apex = g.balls.filter(b => b.id !== 0).reduce((a, b) => a.x < b.x ? a : b), d = hyp(apex.x - w.x, apex.y - w.y);
    add(w, (apex.x - w.x) / d, (apex.y - w.y) / d, 1, 0);
    add(w, (apex.x - w.x) / d, (apex.y - w.y + t.R * .4) / d, .9, 0);
    return out;
  }
  const all = at.flatMap(w => pots(g, w).map(p => ({ ...p, w }))).sort((a, b) => b.ease - a.ease);
  for (const p of all.slice(0, POTS)) for (const [power, spin] of STROKES) add(p.w, p.dx, p.dy, power, spin);
  // Safe hits: full on the nearest balls on, soft and firm, from the first place.
  const w = at[0];
  if (w) {
    const near = g.balls.filter(b => onBalls(g, g.turn).includes(b.id)).sort((a, b) => hyp(a.x - w.x, a.y - w.y) - hyp(b.x - w.x, b.y - w.y));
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

// A position: the game without the last shot's replay, and its shots once asked for.
export function encode(g) {
  const { last, ...rest } = g;
  return { g: rest, list: null };
}
const listOf = p => p.list || (p.list = shots(p.g));

export const turn = p => p.g.done ? -1 : p.g.turn;
export function result(p, me) {
  if (!p.g.done) return null;
  return p.g.winner === me ? 1 : -1;
}
export const moves = p => listOf(p).map((_, i) => i);
export function play(p, m) {
  const next = act(p.g, p.g.turn, listOf(p)[m], 0);
  if (!next) return { g: { ...p.g, done: true, winner: 1 - p.g.turn }, list: [] };
  delete next.last;
  return { g: next, list: null };
}

export function hash(p) {
  const g = p.g;
  let a = 0x811c9dc5 ^ g.turn, b = Math.imul(0x9e3779b9 ^ (g.turn * 31), 0x5bd1e995);
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; };
  for (const ball of g.balls) { mix(ball.id); mix(Math.round(ball.x * 10)); mix(Math.round(ball.y * 10)); }
  mix(g.inHand ? g.inHand.length : 0); mix(g.scores[0] * 1000 + g.scores[1]); mix(typeof g.on === "number" ? g.on : g.on.length);
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// The frame as the variant sees it for me, plus how easy the next pot is for whoever is on, and ball
// in hand for them.
export function evaluate(p, me) {
  const g = p.g, V = VARIANTS[g.variant], w = g.balls.find(b => b.id === 0);
  const best = g.inHand ? 1.2 : w ? (pots(g, w)[0] || { ease: 0 }).ease : 0;
  const edge = (Math.min(best, 1.2) + (g.inHand ? .3 : 0)) * (g.turn === me ? 1 : -1);
  return 0.95 * tanh(V.value(g, me) * 3 + edge * .6);
}

export function order(p, list) {
  return list;
}

export const ai = {
  encode, moves, play, turn, result, hash, evaluate, order,
  action: (m, p) => listOf(p)[m],
  moveOf: () => null,
  describe: (m, p) => { const a = listOf(p)[m]; return a ? t("shot at {n}%", { n: Math.round(a.power * 100) }) : "?"; },
  nets: [],
  training: {
    newGame(rand) {
      const variants = Object.keys(VARIANTS);
      return newGame([{ name: "P0", color: "" }, { name: "P1", color: "" }], { variant: variants[Math.floor(rand() * variants.length)] }, Math.floor(rand() * 1e9));
    },
  },
};
