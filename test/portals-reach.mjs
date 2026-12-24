// Everything a player can reach in a Portals chamber on foot, worked out by flooding the room rather
// than by playing it. It always errs on the side of "reachable" (thinner walls, higher and longer
// jumps than the physics gives), so what it calls out of reach really does need portals.
import { W, H } from "../src/games/portals/chambers.js";
import {
  GRAVITY, JUMP_V, RUN_V, PROPEL_V, MAX_SPEED, COYOTE_MS, PHW, PHH, CHW, CHH, GRAB_REACH, BUTTON_HALF, walls, computeLasers, atDoor,
} from "../src/games/portals/physics.js";

const G = 2, NX = W / G + 1, NY = H / G + 1;
const cell = (i, j) => j * NX + i;
const SLACK = 3, LIFT = 6;     // how much smaller bodies are, and how much higher they get, than in play

const freeCells = (rects, hw, hh) => {
  const free = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = i * G, y = j * G;
    free[cell(i, j)] = rects.some(r => x + hw - SLACK > r.x && x - hw + SLACK < r.x + r.w && y + hh - SLACK > r.y && y - hh + SLACK < r.y + r.h) ? 0 : 1;
  }
  return free;
};

/** Spread up and down by at most `rows`, never through a blocked cell. */
function upDown(on, free, rows) {
  const out = on.slice();
  for (let i = 0; i < NX; i++) for (const d of [1, -1]) {
    let left = 0;
    for (let n = 0, j = d > 0 ? 0 : NY - 1; n < NY; n++, j += d) {
      const c = cell(i, j);
      left = on[c] ? rows + 1 : free[c] ? left - 1 : 0;
      if (left > 0) out[c] = 1;
    }
  }
  return out;
}

function along(on, free) {
  const out = on.slice();
  for (let c = 0; c < on.length; c++) if (on[c]) {
    if (c % NX && free[c - 1]) out[c - 1] = 1;
    if (c % NX < NX - 1 && free[c + 1]) out[c + 1] = 1;
  }
  return out;
}

/** All cells a body gets to that leaves row j0 from `from` at launch speed v and moves at most vmax. */
function flight(free, from, j0, v, vmax, extra, into) {
  const dt = G / vmax, rows = Math.ceil(MAX_SPEED * dt / G) + 1;
  let now = new Uint8Array(NX * NY), some = true;
  for (const c of from) now[c] = 1;
  for (let time = 0; some; time += dt) {
    // Anyone may leave late (coyote time), so the arc is the best of every start up to `extra` ms.
    const up = Math.max(0, time - extra);
    const rise = time <= v / GRAVITY + extra ? v * v / 2 / GRAVITY : v * up - GRAVITY * up * up / 2;
    const top = Math.ceil((j0 * G - rise - LIFT) / G);
    // Up or down first, then along, then up or down again: any order a real path could take.
    now = upDown(along(upDown(now, free, rows), free), free, rows);
    some = false;
    for (let c = 0; c < now.length; c++) if (now[c]) {
      if (c < top * NX) now[c] = 0;
      else { some = true; into.add(c); }
    }
  }
}

/** Flood from a set of starting cells: walk, fall, jump, and start again from every new floor. */
function flood(ch, rects, starts) {
  const solid = freeCells(rects, PHW, PHH), free = freeCells([...rects, ...ch.goo], PHW, PHH), seen = new Set(starts), done = new Set();
  const gel = (c, kind) => {
    const x = c % NX * G, y = Math.floor(c / NX) * G + PHH;
    return ch.gels.some(l => l.kind === kind && x >= l.x1 - 8 && x <= l.x2 + 8 && Math.abs(y - l.y) <= 8);
  };
  const stands = c => c + NX >= NX * NY || !solid[c + NX];
  for (const c of starts) flight(free, [c], Math.floor(c / NX), JUMP_V, RUN_V, COYOTE_MS, seen);
  for (;;) {
    const levels = new Map();
    for (const c of seen) {
      if (done.has(c) || !stands(c)) continue;
      done.add(c);
      const key = [Math.floor(c / NX), gel(c, "bounce"), gel(c, "speed")].join();
      if (!levels.has(key)) levels.set(key, []);
      levels.get(key).push(c);
    }
    if (!levels.size) return { free, seen, floors: [...done] };
    for (const [key, from] of levels) {
      const [j, bounce, speed] = key.split(",");
      flight(free, from, +j, bounce === "true" ? MAX_SPEED : JUMP_V, speed === "true" ? PROPEL_V : RUN_V, COYOTE_MS + 32, seen);
    }
  }
}

const at = c => [c % NX * G, Math.floor(c / NX) * G];
const bodyRects = ch => walls(ch);
const fields = ch => ch.fizzlers.map(f => ({ x: f.x - 1, y: f.y1, w: 2, h: f.y2 - f.y1 }));
const spawns = (ch, count) => Array.from({ length: count }, (_, s) => cell(Math.round((ch.spawn[0] + s * 14) / G), Math.round(ch.spawn[1] / G) - 1));

/** What can be done in a chamber without a single portal. */
export function onFoot(ch, count = 1) {
  const walk = flood(ch, bodyRects(ch), spawns(ch, count));
  const exit = [...walk.seen].some(c => { const [x, y] = at(c); return atDoor(ch, x, y, SLACK); });

  // A cube goes where someone carrying it can go (no field in between), or where it is thrown from there.
  const solid = [...bodyRects(ch), ...fields(ch)];
  const cubes = new Set();
  const carry = flood(ch, solid, spawns(ch, count));
  const cubeFree = freeCells([...solid, ...ch.goo], CHW, CHH);
  for (const cube of ch.cubes) {
    cubes.add(cell(Math.round(cube.x / G), Math.round(cube.y / G)));
    const near = [...carry.seen].some(c => { const [x, y] = at(c); return Math.hypot(x - cube.x, y - cube.y) <= GRAB_REACH + 4; });
    if (!near) continue;
    const byRow = new Map();
    for (const c of carry.floors) {
      const i = c % NX, j = Math.floor(c / NX) - 1;
      for (const e of [-1, 1]) for (let d = 0; d <= 7; d++) {
        const n = i + d * e;
        if (n < 0 || n >= NX || !cubeFree[cell(n, j)]) break;
        if (!byRow.has(j)) byRow.set(j, new Set());
        byRow.get(j).add(cell(n, j));
      }
    }
    for (const c of carry.seen) if (cubeFree[c]) cubes.add(c);
    for (const [j, from] of byRow) flight(cubeFree, [...from], j, JUMP_V + 0.03, RUN_V + 0.05, COYOTE_MS + 32, cubes);
  }
  const lit = computeLasers(ch, []).lit;
  const met = id => {
    if (lit.has(id)) return true;
    const btn = ch.buttons.find(b => b.id === id);
    if (!btn) return false;
    return [...cubes].some(c => { const [x, y] = at(c); return Math.abs(x - btn.x) <= BUTTON_HALF + 2 && Math.abs(y + CHH - btn.y) <= 4 + SLACK; });
  };
  return {
    exit, cells: walk.seen.size, missing: ch.exit.req.filter(id => !met(id)),
    holds: (x, y) => { const i = Math.round(x / G), j = Math.round(y / G); return [-1, 0, 1].some(a => [-1, 0, 1].some(b => walk.seen.has(cell(i + a, j + b)))); },
  };
}
