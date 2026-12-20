// Mini Golf's ball on a hole: one putt rolled step by step until the ball stops, drops or goes in the
// water, as a pure function every device works out the same way (only + - * / and Math.sqrt), so each
// one replays the same roll. The moving bars run on the clock the putt was struck at.
import { W, H, HOLES } from "./holes.js";
import { bounce } from "../bodies.js";

export const DT = 2;
export const R = 2.2, CUP = 3.8, WALL = 1.2;  // ball radius, cup radius, half a wall's width
export const MAX_PUTT = 0.3;                  // fastest putt (course units per ms)
const FELT = 0.9955, SAND = 0.975, STOP = 0.003, DROP = 0.14, WALL_E = 0.7, MAX_STEPS = 10000;

// A loop of points as segments [ax, ay, bx, by] (closed: back to the first).
const loop = (pts, closed) => pts.slice(0, closed ? pts.length : -1).map((p, i) => [...p, ...pts[(i + 1) % pts.length]]);
const cache = new Map();
// A hole's fixed walls as segments.
export function segments(h) {
  const hole = HOLES[h];
  if (!cache.has(h)) cache.set(h, [hole.walls, ...(hole.blocks || [])].flatMap(p => loop(p, true)).concat((hole.baffles || []).flatMap(p => loop(p, false))));
  return cache.get(h);
}

const inRect = (x, y, [rx, ry, rw, rh]) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
// How far along its swing a bar is at time t (0 → 1 → 0), and which way it is going (+1, -1).
const swing = (bar, t) => { const f = (t % bar.period) / bar.period; return f < .5 ? [f * 2, 1] : [2 - f * 2, -1]; };
// Where a bar is at time t: [ax, ay, bx, by, vx, vy].
export function bar(b, t) {
  const [s, dir] = swing(b, t), [dx, dy] = b.move, k = 2 / b.period * dir;
  return [b.a[0] + dx * s, b.a[1] + dy * s, b.b[0] + dx * s, b.b[1] + dy * s, dx * k, dy * k];
}

// Inside a closed loop of points (even–odd).
function inside(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// On the felt: inside the boundary and outside every block.
export const onFelt = (h, x, y) => inside(x, y, HOLES[h].walls) && !(HOLES[h].blocks || []).some(b => inside(x, y, b));

// Rolls the ball on hole h from `from` struck at (vx, vy) at time t0. `each(ball, t)` sees every step
// (the view's replay). Returns {x, y, in (dropped in the cup), wet (went in the water: back at `from`),
// ms}.
export function roll(h, from, vx, vy, t0, each) {
  const hole = HOLES[h], segs = segments(h), r = R + WALL, [cx, cy] = hole.cup;
  const b = { x: from.x, y: from.y, vx, vy };
  let steps = 0, end = null;
  while (!end && steps < MAX_STEPS) {
    steps++;
    const t = t0 + steps * DT;
    b.x += b.vx * DT; b.y += b.vy * DT;
    for (const [x, y, w, hh, ax, ay] of hole.slopes || []) if (inRect(b.x, b.y, [x, y, w, hh])) { b.vx += ax * DT; b.vy += ay * DT; }
    const f = (hole.sand || []).some(s => inRect(b.x, b.y, s)) ? SAND : FELT;
    b.vx *= f; b.vy *= f;
    for (const s of segs) bounce(b, r, s, WALL_E);
    for (const o of hole.bars || []) { const [ax, ay, bx, by, wx, wy] = bar(o, t); bounce(b, r, [ax, ay, bx, by], WALL_E, wx, wy); }
    const v2 = b.vx * b.vx + b.vy * b.vy, dx = b.x - cx, dy = b.y - cy;
    if ((hole.water || []).some(s => inRect(b.x, b.y, s))) end = { x: from.x, y: from.y, in: false, wet: true };
    else if (dx * dx + dy * dy < CUP * CUP && v2 < DROP * DROP) end = { x: cx, y: cy, in: true, wet: false };
    else if (v2 < STOP * STOP) end = { x: b.x, y: b.y, in: false, wet: false };
    if (each) each(b, t);
  }
  // A ball that got through a corner somehow goes back where it was hit from.
  if (!end) end = { x: b.x, y: b.y, in: false, wet: false };
  if (!end.in && !onFelt(h, end.x, end.y)) { end.x = from.x; end.y = from.y; }
  end.x = Math.max(0, Math.min(W, end.x)); end.y = Math.max(0, Math.min(H, end.y));
  return { ...end, ms: steps * DT };
}
