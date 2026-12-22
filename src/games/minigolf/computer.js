// Mini Golf's computer player: of a few putts tried on the rules' own roll (straight at the cup, at the
// furthest point it can see on the way round the walls, and some at random), it plays the one that ends
// best, then misses it a little, more at a lower skill. Its randomness comes from the seed in the state.
import { W, H, HOLES } from "./holes.js";
import { R, WALL, MAX_PUTT, roll, segments, onFelt } from "./course.js";
import { nextSeed } from "../bodies.js";
import { scope } from "../../i18n.js";

const { msg } = scope("minigolf");

export const SKILLS = [[msg("Gentle"), .16, 8], [msg("Steady"), .06, 24], [msg("Sharp"), .015, 60]]; // [name, aim noise, tries]
const CELL = 2, NX = W / CELL, NY = H / CELL, FAR = 1e9;
const REACH = 444;                            // how far a putt rolls on the felt per unit of speed

// How far each cell of hole h is from the cup, going round the walls (FAR where the ball can't be).
const fields = new Map();
function field(h) {
  if (fields.has(h)) return fields.get(h);
  const hole = HOLES[h], segs = segments(h), r = R + WALL - .5, d = new Float64Array(NX * NY).fill(FAR);
  const open = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = (i + .5) * CELL, y = (j + .5) * CELL;
    open[j * NX + i] = onFelt(h, x, y) && !(hole.water || []).some(([rx, ry, rw, rh]) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh)
      && segs.every(([ax, ay, bx, by]) => {
        const ex = bx - ax, ey = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey))), qx = ax + ex * k - x, qy = ay + ey * k - y;
        return qx * qx + qy * qy >= r * r;
      }) ? 1 : 0;
  }
  d[cellOf(...hole.cup)] = 0;
  // Sweeps back and forth until nothing gets nearer (a chamfer distance round the obstacles).
  const steps = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]];
  for (let changed = true; changed;) {
    changed = false;
    for (const sign of [1, -1]) for (let n = 0; n < NX * NY; n++) {
      const c = sign > 0 ? n : NX * NY - 1 - n, i = c % NX, j = (c - i) / NX;
      if (!open[c]) continue;
      for (const [di, dj, w] of steps) {
        const ii = i + di * sign, jj = j + dj * sign;
        if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
        const v = d[jj * NX + ii] + w * CELL;
        if (v < d[c]) { d[c] = v; changed = true; }
      }
    }
  }
  const f = { d, open };
  fields.set(h, f);
  return f;
}
const cellOf = (x, y) => Math.min(NY - 1, Math.max(0, Math.floor(y / CELL))) * NX + Math.min(NX - 1, Math.max(0, Math.floor(x / CELL)));

// How far from the cup a ball at (x, y) is, round the walls: the nearest open cell around it.
export function distance(h, x, y) {
  const { d } = field(h), c = cellOf(x, y), i = c % NX, j = (c - i) / NX;
  let best = d[c];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ii = i + di, jj = j + dj;
    if (ii >= 0 && jj >= 0 && ii < NX && jj < NY) best = Math.min(best, d[jj * NX + ii] + Math.SQRT2 * CELL);
  }
  return best;
}

// Whether the ball would see (x1, y1) from (x0, y0) without touching a wall.
function clear(h, x0, y0, x1, y1) {
  const { open } = field(h), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 1; k < n; k++) if (!open[cellOf(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)]) return false;
  return true;
}

// The furthest point down the way to the cup that the ball sees from (x, y).
function waypoint(h, x, y) {
  const { d } = field(h);
  let c = cellOf(x, y), best = HOLES[h].cup;
  for (let n = 0; n < 200 && d[c] > 0; n++) {
    const i = c % NX, j = (c - i) / NX;
    let next = c;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj, cc = jj * NX + ii;
      if (ii >= 0 && jj >= 0 && ii < NX && jj < NY && d[cc] < d[next]) next = cc;
    }
    if (next === c) break;
    c = next;
    const px = (c % NX + .5) * CELL, py = (Math.floor(c / NX) + .5) * CELL;
    if (clear(h, x, y, px, py)) best = [px, py];
  }
  return best;
}

// How good a roll's end is: in the cup above all, the water worst, else nearer the cup round the walls.
const worth = (h, r) => r.in ? 1e6 - r.ms : r.wet ? -1e5 : -distance(h, r.x, r.y);

// The computer's putt for the ball at `from` on hole h at time t0: {vx, vy, seed}.
export function choose(h, from, skill, seed, t0) {
  const [, noise, tries] = SKILLS[skill] || SKILLS[1], [cx, cy] = HOLES[h].cup;
  const rand = () => (seed = nextSeed(seed)) / 2147483647;
  const way = waypoint(h, from.x, from.y);
  let best = null;
  for (let k = 0; k < tries; k++) {
    let tx, ty, speed;
    if (k % 3 === 2) { const a = rand() * 2 * Math.PI; tx = from.x + Math.cos(a); ty = from.y + Math.sin(a); speed = .04 + rand() * (MAX_PUTT - .04); }
    else {
      [tx, ty] = k % 3 ? way : [cx, cy];
      speed = (Math.hypot(tx - from.x, ty - from.y) + (k % 3 ? distance(h, tx, ty) * .3 : 0) + 6) / REACH * (.8 + rand() * .5);
    }
    let ux = tx - from.x, uy = ty - from.y;
    const a = Math.atan2(uy, ux) + (k ? (rand() - .5) * .16 : 0), v = Math.min(MAX_PUTT, Math.max(.02, speed));
    ux = Math.cos(a) * v; uy = Math.sin(a) * v;
    const score = worth(h, roll(h, from, ux, uy, t0)) + rand();
    if (!best || score > best.score) best = { a, v, score };
  }
  const a = best.a + (rand() - .5) * 2 * noise, v = Math.min(MAX_PUTT, best.v * (1 + (rand() - .5) * noise * 2));
  return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, seed };
}
