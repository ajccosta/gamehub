// Minhocas in motion: worms walking, jumping and thrown about, and whatever has been fired, in fixed steps
// of DT ms with only + - * / and Math.sqrt (no sin or cos, whose last digits browsers may disagree on), so
// the host, every player's view and the computer work out the same turn to the last bit.
//
// A world is a game laid out to run: {m: the land mask, holes, water, worms: [{team, i, x, y, hp, f, air,
// vx, vy}], shots, step, rec, dry}. A worm's (x, y) is where its feet are, whole numbers at rest; it is
// about 16 tall. Speeds are per step. `rec`, when given, collects each step's picture for the view.
import { W, H, solid, carve, addHole } from "./land.js";
import { WEAPONS } from "./weapons.js";

export const DT = 20, STEPS = 1000 / DT;
export const G = .12, MAX_SPEED = 14, WIND = .004, MAX_WIND = 10;
export const SAFE_FALL = 5.4, FALL_HURT = 9;      // landing faster than this hurts, by this much per speed
export const BODY = 8;                            // how far above its feet a worm's middle is
const HIT = 9, TOP_SPEED = 11, CLIMB = 4, OUT = 500, MAX_STEPS = 2500;
const JUMP = [2, -2.9], FLIP = [-.9, -4];         // forward and up, facing right

// The directions a shot can take: DIRS of them round the circle, numbered from the right and up over the
// top. Built from the half-angle formulas, so with nothing but Math.sqrt.
export const DIRS = 1024;
const TABLE = (() => {
  let c = 0, s = 1;                                 // a quarter turn, halved down to one step
  for (let n = 4; n < DIRS; n *= 2) { const h = Math.sqrt((1 + c) / 2); s = s / (2 * h); c = h; }
  const out = [[1, 0]];
  for (let i = 1; i < DIRS / 4; i++) {
    const [x, y] = out[i - 1], u = x * c - y * s, v = x * s + y * c, d = Math.sqrt(u * u + v * v);
    out.push([u / d, v / d]);
  }
  for (let i = 0; i < DIRS * 3 / 4; i++) out.push([-out[i][1], out[i][0]]);
  return out.map(([x, y]) => [x, -y]);              // y runs down
})();
export const dirOf = a => TABLE[(a % DIRS + DIRS) % DIRS];
export const mirror = a => ((DIRS / 2 - a) % DIRS + DIRS) % DIRS;

export const [IDLE, LEFT, RIGHT, HOP, BACKFLIP, TURN] = [0, 1, 2, 3, 4, 5];   // what a step of a walk can hold

export function world(g, m, rec = null) {
  return {
    m, holes: g.holes, water: g.water, wind: g.wind, shots: [], step: 0, rec,
    worms: g.worms.flatMap((team, t) => team.map((b, i) => ({ team: t, i, x: b.x, y: b.y, hp: b.hp, f: b.f, air: false, vx: 0, vy: 0, calm: false, gone: b.hp <= 0 }))),
  };
}
export const wormAt = (w, team, i) => w.worms.find(b => b.team === team && b.i === i);
const event = (w, e) => { if (w.rec) w.rec.events.push({ at: w.rec.frames.length, ...e }); };
function shoot(w, s) { w.shots.push({ age: 0, clear: false, wait: 0, ...s }); }
// Keeps this step's picture.
function snap(w) {
  w.step++;
  if (w.rec) w.rec.frames.push({ worms: w.worms.map(b => [b.x, b.y, b.gone ? 0 : b.hp, b.f, b.air, b.gone]), shots: w.shots.filter(s => s.wait <= 0).map(s => ({ pic: s.pic, x: s.x, y: s.y, vx: s.vx, vy: s.vy, left: s.fuse ? s.fuse - s.age : 0 })) });
}

// ---- Worms ----------------------------------------------------------------------------------------

function hurt(w, b, n) {
  n = Math.min(b.hp, Math.round(n));
  if (n <= 0) return;
  b.hp -= n;
  event(w, { k: "hurt", team: b.team, i: b.i, n, x: b.x, y: b.y });
}
function drown(w, b) {
  b.hp = 0; b.gone = true; b.air = false;
  event(w, { k: "splash", x: b.x, y: w.water, worm: true });
}
// Off the ground. `calm`: of its own accord (a jump), so it lands on its feet instead of tumbling.
function launch(b, vx, vy, calm) {
  if (!b.air) b.vx = b.vy = 0;
  b.air = true; b.calm = calm;
  b.vx += vx; b.vy += vy;
}

// One step along the ground; steeper than CLIMB per cell is a wall, a deeper drop is a fall.
function walk(w, b, dir) {
  b.f = dir;
  const x = b.x + dir;
  let y = b.y;
  for (let k = 0; k < CLIMB && solid(w.m, x, y); k++) y--;
  if (solid(w.m, x, y) || solid(w.m, x, y - 9) || solid(w.m, x, y - 14)) return;
  for (let k = 0; k < CLIMB && !solid(w.m, x, y + 1); k++) y++;
  b.x = x;
  if (solid(w.m, x, y + 1)) b.y = y;
  else launch(b, dir, 0, true);
}

// Feet, head, middle and sides: a move is stopped by the first to enter the earth (one that was already
// in it, a side against a slope, doesn't count).
const POINTS = [[0, 0], [0, -14], [0, -9], [-5, -8], [5, -8]];
const enters = (m, [px, py], x, y, nx, ny) => solid(m, nx + px, ny + py) && !solid(m, x + px, y + py);

function fly(w, b) {
  b.vy = Math.min(TOP_SPEED, b.vy + G);
  const n = Math.ceil(Math.max(1, Math.abs(b.vx), Math.abs(b.vy)));
  for (let k = 0; k < n && b.air; k++) {
    const nx = b.x + b.vx / n;
    if (POINTS.slice(1).some(p => enters(w.m, p, b.x, b.y, nx, b.y))) { if (!b.calm) b.vx *= -.4; }
    else if (enters(w.m, POINTS[0], b.x, b.y, nx, b.y)) {
      // Feet against a slope: up it if it's gentle.
      let up = 1;
      while (up <= CLIMB && solid(w.m, nx, b.y - up)) up++;
      if (up <= CLIMB) { b.x = nx; b.y -= up; } else if (!b.calm) b.vx *= -.4;
    } else b.x = nx;
    const ny = b.y + b.vy / n;
    if (b.vy > 0 && enters(w.m, POINTS[0], b.x, b.y, b.x, ny)) { touchDown(w, b); break; }
    if (b.vy < 0 && (enters(w.m, POINTS[1], b.x, b.y, b.x, ny) || enters(w.m, POINTS[2], b.x, b.y, b.x, ny))) { b.vy *= -.3; break; }
    b.y = ny;
    if (b.y >= w.water || b.y > H) return drown(w, b);
  }
}

function touchDown(w, b) {
  if (b.vy > SAFE_FALL) hurt(w, b, (b.vy - SAFE_FALL) * FALL_HURT + 3);
  if (!b.calm && (b.vy > 1.6 || Math.abs(b.vx) > .8)) { b.vy *= -.35; b.vx *= .65; return; }
  // Its feet were in a free cell and would have gone into the earth right below it.
  b.x = Math.floor(b.x); b.y = Math.floor(b.y);
  b.air = false; b.vx = b.vy = 0;
}

// One step of a worm that does as it's told.
export function stepWorm(w, b, code) {
  if (!b.air) {
    if (code === LEFT || code === RIGHT) walk(w, b, code === LEFT ? -1 : 1);
    else if (code === HOP) launch(b, JUMP[0] * b.f, JUMP[1], true);
    else if (code === BACKFLIP) launch(b, FLIP[0] * b.f, FLIP[1], true);
    else if (code === TURN) b.f = -b.f;
  }
  if (b.air) fly(w, b);
  else if (b.y >= w.water) drown(w, b);
}

// Plays a walk, [what, how many steps, …], and lets the worm come to rest. Stops where it gets hurt.
export function stroll(w, b, walk) {
  const hp = b.hp, from = w.step;
  for (let i = 0; i < walk.length; i += 2) for (let k = 0; k < walk[i + 1] && b.hp === hp; k++) { stepWorm(w, b, walk[i]); snap(w); }
  while (b.air && w.step - from < MAX_STEPS) { stepWorm(w, b, IDLE); snap(w); }
  rest(b);
  return b.hp === hp;
}
function rest(b) { b.x = Math.floor(b.x); b.y = Math.floor(b.y); b.air = false; b.vx = b.vy = 0; }

// ---- Blasts ---------------------------------------------------------------------------------------

// Things at (x, y) go off: a crater, and worms hurt and thrown the more the nearer they are.
// In a `dry` world (the computer trying shots out) they only leave a note of where that was.
export const force = (d, r) => Math.max(0, Math.min(1, (1 - d / (r + 16)) * 1.25));
export function blast(w, x, y, spec) {
  const cx = Math.floor(x), cy = Math.floor(y), { r, dmg, push } = spec;
  if (w.dry) { w.dry.push([cx, cy, spec]); return; }
  if (carve(w.m, cx, cy, r)) w.holes = addHole(w.holes, cx, cy, r);
  event(w, { k: "boom", x: cx, y: cy, r });
  for (const b of w.worms) {
    if (b.gone) continue;
    const dx = b.x - cx, dy = b.y - BODY - cy, d = Math.sqrt(dx * dx + dy * dy), k = force(d, r);
    if (k <= 0) continue;
    const ux = d > .5 ? dx / d : 0, uy = d > .5 ? dy / d : -1;
    launch(b, ux * push * k, (uy * .8 - .45) * push * k, false);
    hurt(w, b, dmg * k);
  }
  // Whoever has lost the ground under them falls.
  for (const b of w.worms) if (!b.gone && !b.air && !solid(w.m, b.x, b.y + 1)) launch(b, 0, 0, false);
}

// ---- Shots ----------------------------------------------------------------------------------------

const touching = (b, x, y) => { const dx = b.x - x, dy = b.y - BODY - y; return dx * dx + dy * dy < HIT * HIT; };
// The worm a shot has run into. It passes its own shooter until it has left them once.
function struck(w, s) {
  let own = false;
  for (const b of w.worms) {
    if (b.gone || !touching(b, s.x, s.y)) continue;
    if (b === s.by && !s.clear) { own = true; continue; }
    return b;
  }
  if (!own) s.clear = true;
  return null;
}

// Which way is out of the earth at (x, y), from the cells around it.
const RING = [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2], [-5, 0], [5, 0], [0, -5], [0, 5]];
function normal(m, x, y) {
  let nx = 0, ny = 0;
  for (const [dx, dy] of RING) if (solid(m, x + dx, y + dy)) { nx -= dx; ny -= dy; }
  const d = Math.sqrt(nx * nx + ny * ny);
  return d ? [nx / d, ny / d] : null;
}

function goOff(w, s) {
  blast(w, s.x, s.y, s.spec);
  const sp = s.spec.split;
  if (sp) for (const [vx, vy] of sp.v) shoot(w, { spec: sp, pic: sp.pic, x: s.x, y: s.y - 3, vx, vy });
}

// One step of a shot; false once it's gone.
function stepShot(w, s) {
  if (s.wait > 0) { s.wait--; return true; }
  if (s.fuse && s.age >= s.fuse) { goOff(w, s); return false; }
  s.age++;
  s.vy += G;
  if (s.spec.wind) s.vx += w.wind * WIND;
  const n = Math.ceil(Math.max(1, Math.abs(s.vx), Math.abs(s.vy)));
  for (let k = 0; k < n; k++) {
    const nx = s.x + s.vx / n, ny = s.y + s.vy / n;
    if (solid(w.m, nx, ny)) {
      if (!s.fuse) { goOff(w, s); return false; }
      const u = normal(w.m, nx, ny), e = s.spec.bounce;
      if (!u) { s.vx *= -e; s.vy *= -e; break; }
      const vn = s.vx * u[0] + s.vy * u[1];
      if (vn < 0) { s.vx = (s.vx - vn * u[0]) * .85 - e * vn * u[0]; s.vy = (s.vy - vn * u[1]) * .85 - e * vn * u[1]; }
      else { s.x += u[0]; s.y += u[1]; }
      break;
    }
    s.x = nx; s.y = ny;
    if (!s.fuse && struck(w, s)) { goOff(w, s); return false; }
    if (s.y >= w.water) { event(w, { k: "splash", x: s.x, y: w.water }); return false; }
  }
  return s.x > -OUT && s.x < W + OUT;
}

// How each kind of weapon is used: by worm b, with the shot a as the rules have checked it (dir: a unit
// vector, power 0..1, fuse in seconds, x and y a spot on the map). Dropped ones wait for the retreat.
export const LAUNCH = {
  throw(w, b, spec, a) {
    const v = MAX_SPEED * a.power;
    shoot(w, { spec, pic: spec.pic || a.w, by: b, x: b.x, y: b.y - 9, vx: a.dir[0] * v, vy: a.dir[1] * v, ...(spec.fuse && { fuse: a.fuse * STEPS }) });
  },
  ray(w, b, spec, a) {
    const s = { x: b.x, y: b.y - 9, by: b, clear: false }, x0 = s.x, y0 = s.y;
    let hit = null, land = false;
    while (!hit && !land && s.x > -50 && s.x < W + 50 && s.y > -400 && s.y < w.water) {
      s.x += a.dir[0]; s.y += a.dir[1];
      hit = struck(w, s);
      land = solid(w.m, s.x, s.y);
    }
    event(w, { k: "ray", x: x0, y: y0, x2: s.x, y2: s.y });
    if (hit) { launch(hit, a.dir[0] * spec.push, a.dir[1] * spec.push - 1.2, false); hurt(w, hit, spec.dmg); }
    else if (land) blast(w, s.x, s.y, { ...spec, dmg: 0, push: 0 });
  },
  bat(w, b, spec, a) {
    event(w, { k: "swing", team: b.team, i: b.i, dx: a.dir[0], dy: a.dir[1] });
    for (const o of w.worms) {
      const dx = o.x - b.x, dy = o.y - b.y;
      if (o === b || o.gone || dx * b.f < -4 || dx * dx + dy * dy > spec.reach * spec.reach) continue;
      launch(o, a.dir[0] * spec.push, a.dir[1] * spec.push - 1.5, false);
      hurt(w, o, spec.dmg);
    }
  },
  drop() {},
  strike(w, b, spec, a) {
    for (let k = 0; k < spec.count; k++) shoot(w, { spec, pic: spec.pic, wait: k * 6, x: a.x + (k - (spec.count - 1) / 2) * spec.gap * b.f - 150 * b.f, y: -120, vx: 2.4 * b.f, vy: 4 });
  },
  teleport(w, b, spec, a) {
    event(w, { k: "puff", x: b.x, y: b.y - BODY });
    b.x = a.x; b.y = a.y;
    event(w, { k: "puff", x: b.x, y: b.y - BODY });
    if (!solid(w.m, b.x, b.y + 1)) launch(b, 0, 0, true);
  },
};
export const fits = (m, x, y) => {
  for (let py = -15; py <= 0; py++) for (let px = -4; px <= 4; px++) if (solid(m, x + px, y + py)) return false;
  return true;
};
export function use(w, b, a) {
  if (a.dir && a.dir[0]) b.f = a.dir[0] < 0 ? -1 : 1;
  LAUNCH[WEAPONS[a.w].kind](w, b, WEAPONS[a.w], a);
}

function fire(w) {
  const shots = w.shots;
  w.shots = [];
  const left = shots.filter(s => stepShot(w, s));
  w.shots = [...left, ...w.shots];
}
// Where a shot would go off, [[x, y, what went off]], changing nothing (a dry world).
export function trace(w, b, a) {
  w.dry = []; w.shots = [];
  use(w, b, a);
  for (let n = 0; w.shots.length && n < MAX_STEPS; n++) fire(w);
  return w.dry;
}
// The way the first thing to fly would go, whether shot or worm knocked away, on a copy, so changing nothing:
// `path` [[x, y], …] up to where it goes off or comes down (empty if nothing flies), and whether that's
// `out`, off the map.
export function flight(w, b, a) {
  const c = { ...w, dry: [], shots: [], rec: { frames: [], events: [] }, worms: w.worms.map(o => ({ ...o })) }, path = [];
  use(c, c.worms[w.worms.indexOf(b)], a);
  const ray = c.rec.events.find(e => e.k === "ray"), shot = c.shots[0], hit = !ray && !shot && c.worms.find(o => o.air);
  if (ray) path.push([ray.x, ray.y], [ray.x2, ray.y2]);
  const keep = o => path.push([o.x, o.y]);
  if (shot) for (keep(shot); c.shots.includes(shot) && path.length < MAX_STEPS; keep(shot)) fire(c);
  if (hit) for (keep(hit); hit.air && path.length < MAX_STEPS; keep(hit)) fly(c, hit);
  const [x, y] = path[path.length - 1] || [0, 0];
  return { path, out: x <= -50 || x >= W + 50 || y <= -400 };
}

// Runs everything on until all is still. Worms out of health then go pop, one after another, which may
// set off more.
const POP = { r: 18, dmg: 12, push: 3 }, POP_WAIT = 18;
export function settle(w) {
  let wait = 0;
  for (const from = w.step; w.step - from < MAX_STEPS;) {
    const busy = w.shots.length || w.worms.some(b => b.air);
    if (!busy) {
      const dead = w.worms.find(b => !b.gone && b.hp <= 0);
      if (!dead) break;
      if (++wait > POP_WAIT) { wait = 0; dead.gone = true; blast(w, dead.x, dead.y - 5, POP); }
    }
    fire(w);
    for (const b of w.worms) if (b.air) fly(w, b);
    snap(w);
  }
  w.shots = [];
  for (const b of w.worms) { if (b.hp <= 0) b.gone = true; rest(b); }
}

// The sea has risen: whoever it has reached is gone.
export function flood(w, water) {
  w.water = water;
  event(w, { k: "rise" });
  for (const b of w.worms) if (!b.gone && b.y >= water) drown(w, b);
}
