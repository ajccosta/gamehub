// Telhado's physics: two wobbly bodies, their shots and the rooftop, moved in place one step at a time.
//
// Every device that holds the same state must work out the very same fight (../../shared.js), so it's only
// + - * /, Math.sqrt and rounding: the browsers' own sin and cos may differ in the last bit.
//
// A body is stiff: a foot circle and a head circle, F and T from its middle x, y, tilted by `a` (clockwise)
// and spinning at `w`. On its feet it sways like a bottom-heavy toy, and it jumps the way it leans; that is
// the whole art of walking here.
import { ROOFS, WEAPONS, TWISTS, PHYSICS, POT, W, H, byId } from "./tables.js";

export const DT = 5;            // ms per step
const dt = DT / 1000;
export const F = 8, T = 8, FR = 5;          // foot and head distance from the middle, the foot's radius
const INERTIA = 48;             // of a body of mass 1
const SWAY = 5.6, SWING = .17, STIR = 2.6;   // the sway's rate (rad/s), half its size, how fast it settles into it
const PIVOT = INERTIA + (F + FR) * (F + FR); // inertia about the soles
const MAX_TORQUE = 17000;
const COYOTE = 90, BUFFER = 130;    // a jump still counts this long after leaving the roof, or before landing
const SIDE = 1.35;              // a jump goes this much further sideways than the lean says
export const DOWN = -1.15, UP = 1.45, SHOULDER = 2.5, REACH = 13;  // the arm: hanging, highest, where it starts, how long
const DRAG = .55;               // how the air slows a body's flight sideways
const MAX_V = 520, MAX_W = 14;
export const FX_MS = 900;       // how long something that happened stays in the state, for the view
export const DEAD_Y = H + 26;   // below this a body has fallen
export const CRUMBLE_AT = 18000, CRUMBLE = 11;  // from then on the roofs crumble from the ends, this fast

const PI = 3.141592653589793;
export function sin(x) {
  x -= Math.round(x / (2 * PI)) * 2 * PI;
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110)))));
}
export const cos = x => sin(x + PI / 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v, n) => Math.round(v * n) / n;

// A number in 0..1 that every device draws the same from a and b.
export function draw(a, b) {
  let h = Math.imul((a % 1e9) ^ Math.imul(b + 1, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x9e3779b1);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const roofOf = s => byId(ROOFS, s.roof);
export const weaponOf = s => byId(WEAPONS, s.weapon);
export const physicsOf = s => ({ ...PHYSICS, ...byId(TWISTS, s.twist) });

// The roof's boxes as they are now, each with its speed and how far it has moved (dx, dy); ends that have crumbled are gone.
export function boxesOf(s) {
  const ms = s.t - s.from, half = W / 2 - Math.max(0, ms - CRUMBLE_AT) / 1000 * CRUMBLE, out = [];
  for (const b of roofOf(s).boxes) {
    let { x, y, w } = b, vx = 0, vy = 0, dx = 0, dy = 0;
    if (b.move) {
      const k = 2 * PI / b.move.ms, sn = sin(ms * k), v = cos(ms * k) * k * 1000;
      dx = (b.move.dx || 0) * sn; x += dx; vx = (b.move.dx || 0) * v;
      dy = (b.move.dy || 0) * sn; y += dy; vy = (b.move.dy || 0) * v;
    }
    if (half < W / 2) { const l = Math.max(x, W / 2 - half), r = Math.min(x + w, W / 2 + half); if (r - l < 1) continue; x = l; w = r - l; }
    out.push({ x, y, w, h: b.h, vx, vy, bounce: b.bounce || 0, dx, dy, look: b });
  }
  return out;
}
// How high the roof is at x: the y of the first thing below, or null over a gap.
export function groundAt(boxes, x) {
  let y = null;
  for (const b of boxes) if (x > b.x && x < b.x + b.w && (y === null || b.y < y)) y = b.y;
  return y;
}
// Which way the wind blows, -1..1: it turns every few seconds.
export const windOf = s => sin((s.t - s.from) / 1000 * 1.1 + s.gust);

export const body = (x, y, face) => ({ x, y, vx: 0, vy: 0, a: -face * .1, w: 0, arm: DOWN, face, j: 0, f: 0, want: 0, stood: 0, jumps: 0, load: 0 });

export function fx(s, k, x, y, more) {
  s.fx.push({ k, at: s.t, x: round(x, 10), y: round(y, 10), ...more });
}

// Knocks body p at the point rx, ry from its middle.
function knock(p, rx, ry, jx, jy, twist = 1) {
  p.vx += jx; p.vy += jy;
  p.w = clamp(p.w + (rx * jy - ry * jx) / INERTIA * twist, -MAX_W, MAX_W);
}

// The circle of radius r at x, y against box b: how deep it is in, and the way out; null if clear.
function meet(x, y, r, b) {
  const qx = clamp(x, b.x, b.x + b.w), qy = clamp(y, b.y, b.y + b.h);
  const dx = x - qx, dy = y - qy, q = dx * dx + dy * dy;
  if (q >= r * r) return null;
  if (q > 1e-9) { const d = Math.sqrt(q); return { nx: dx / d, ny: dy / d, deep: r - d, qx, qy }; }
  const up = y - b.y, left = x - b.x, right = b.x + b.w - x;
  return up <= left && up <= right ? { nx: 0, ny: -1, deep: up + r, qx: x, qy: y }
    : left < right ? { nx: -1, ny: 0, deep: left + r, qx: x, qy: y } : { nx: 1, ny: 0, deep: right + r, qx: x, qy: y };
}

// One of a body's circles, ox, oy from its middle, against the roof. True if it stands on something.
function land(s, p, seat, ox, oy, r, boxes, ph, foot) {
  let stands = false;
  for (const b of boxes) {
    const m = meet(p.x + ox, p.y + oy, r, b);
    if (!m) continue;
    p.x += m.nx * m.deep; p.y += m.ny * m.deep;
    const rx = ox - m.nx * r, ry = oy - m.ny * r;
    const vx = p.vx - p.w * ry - b.vx, vy = p.vy + p.w * rx - b.vy, vn = vx * m.nx + vy * m.ny;
    if (m.ny < -.5) {
      stands = true;
      if (foot && vn < -90) fx(s, b.bounce ? "spring" : "land", p.x + rx, p.y + ry, { s: seat });
    }
    if (vn >= 0) continue;
    const c = rx * m.ny - ry * m.nx, e = vn < -60 ? Math.max(b.bounce, foot ? 0 : .25) : 0;
    const jn = -(1 + e) * vn / (1 + c * c / INERTIA);
    const tx = -m.ny, ty = m.nx, vt = vx * tx + vy * ty, ct = rx * ty - ry * tx;
    const jt = clamp(-vt / (1 + ct * ct / INERTIA), -ph.grip * jn, ph.grip * jn);
    knock(p, rx, ry, m.nx * jn + tx * jt, m.ny * jn + ty * jt);
  }
  return stands;
}

// Where body p's shoulder and muzzle are, and which way the arm points.
export function armOf(p) {
  const sa = sin(p.a), ca = cos(p.a), dx = p.face * cos(p.arm), dy = -sin(p.arm);
  const ux = dx * ca - dy * sa, uy = dx * sa + dy * ca, x = p.x + sa * SHOULDER, y = p.y - ca * SHOULDER;
  return { x, y, ux, uy, mx: x + ux * REACH, my: y + uy * REACH };
}

export function fire(s, seat, w, ph) {
  const p = s.bodies[seat], m = armOf(p), n = w.pellets || 1;
  for (let i = 0; i < n; i++) {
    const k = (i - (n - 1) / 2) * (w.spread || 0), c = cos(k), q = sin(k);
    s.shots.push({ n: s.count++, s: seat, k: w.id, x: m.mx, y: m.my, vx: (m.ux * c - m.uy * q) * w.speed, vy: (m.ux * q + m.uy * c) * w.speed, b: w.bounces || 0, at: s.t });
  }
  knock(p, m.x - p.x, m.y - p.y, -m.ux * w.recoil * ph.recoil, -m.uy * w.recoil * ph.recoil, .5);
  fx(s, "shot", m.mx, m.my, { s: seat, w: w.id, a: round(m.ux, 100), b: round(m.uy, 100) });
}

// A step of body p by itself: jumping, the arm, moving, standing.
function moveBody(s, seat, boxes, ph, w) {
  const p = s.bodies[seat], on = s.t - p.stood <= COYOTE && p.stood > 0, live = s.t >= s.go;
  if (live && p.want >= s.t && (on || p.jumps > 0)) {
    const lean = sin(p.a), up = cos(p.a);
    p.vx = (on ? p.vx * .4 : p.vx * .3) + lean * ph.jump * SIDE;
    p.vy = Math.min(p.vy * .3, 0) - Math.max(up, .45) * ph.jump;
    p.w += lean * 2;
    p.jumps = on ? ph.jumps - 1 : p.jumps - 1;
    p.want = 0; p.stood = 0;
    fx(s, "jump", p.x - lean * F, p.y + up * F, { s: seat });
  }
  if (p.burst && s.t >= p.burst.at) { fire(s, seat, w, ph); if (--p.burst.n) p.burst.at = s.t + w.burst.ms; else delete p.burst; }
  if (live && p.f && s.t >= p.load) p.arm = Math.min(UP, p.arm + w.rise * dt);
  else p.arm = Math.max(DOWN, p.arm - 6 * dt);
  const them = s.bodies[1 - seat];
  if (!p.f && Math.abs(them.x - p.x) > 4 && them.y < DEAD_Y) p.face = them.x > p.x ? 1 : -1;

  p.vy += ph.gravity * dt;
  if (ph.wind && live) p.vx += windOf(s) * ph.wind * dt * (on ? .3 : 1);
  if (on) {
    // On its feet: gravity made up for, then a sway that neither dies nor grows.
    const q = p.a / SWING;
    const pull = -SWAY * SWAY * p.a + STIR * (1 - q * q) * p.w;
    p.w += clamp(pull * PIVOT - ph.gravity * (F + FR) * sin(p.a), -MAX_TORQUE, MAX_TORQUE) / (ph.grip < .5 ? PIVOT * .5 : INERTIA) * dt;
  } else { p.w += (-p.a * 7 - p.w * 1.6) * dt; p.vx -= p.vx * DRAG * dt; }
  const v = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
  if (v > MAX_V) { p.vx *= MAX_V / v; p.vy *= MAX_V / v; }
  p.w = clamp(p.w, -MAX_W, MAX_W);
  p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt;
  if (p.a > PI) p.a -= 2 * PI; else if (p.a < -PI) p.a += 2 * PI;

  const sa = sin(p.a), ca = cos(p.a);
  const foot = land(s, p, seat, -sa * F, ca * F, FR, boxes, ph, true);
  const head = land(s, p, seat, sa * T, -ca * T, ph.head, boxes, ph, false);
  // Just after a jump the feet are still at the roof: that's not standing.
  if ((foot || head) && p.vy > -60) { p.stood = s.t; p.jumps = ph.jumps - 1; }
}

// The two bodies bump into each other: their circles push apart.
function bump(s, ph) {
  const [p, q] = s.bodies, circles = b => { const sa = sin(b.a), ca = cos(b.a); return [[-sa * F, ca * F, FR], [sa * T, -ca * T, ph.head]]; };
  for (const [ax, ay, ar] of circles(p)) for (const [bx, by, br] of circles(q)) {
    const dx = q.x + bx - p.x - ax, dy = q.y + by - p.y - ay, d = Math.sqrt(dx * dx + dy * dy), deep = ar + br - d;
    if (deep <= 0 || d < 1e-9) continue;
    const nx = dx / d, ny = dy / d;
    p.x -= nx * deep / 2; p.y -= ny * deep / 2; q.x += nx * deep / 2; q.y += ny * deep / 2;
    const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
    if (vn < 0) { const j = -vn * .75; knock(p, ax, ay, -nx * j, -ny * j, .3); knock(q, bx, by, nx * j, ny * j, .3); }
  }
}

// Whether a shot of radius r at x, y is in body p: where from its middle, and if that's the head.
function struck(p, x, y, r, headR) {
  const sa = sin(p.a), ca = cos(p.a), dx = x - p.x, dy = y - p.y;
  const along = clamp(dx * sa - dy * ca, -F, T), near = along > 3;
  const ex = dx - sa * along, ey = dy + ca * along, reach = r + (near ? headR : FR);
  return ex * ex + ey * ey < reach * reach ? { rx: sa * along, ry: -ca * along, head: near } : null;
}

function blast(s, q, w) {
  fx(s, "blast", q.x, q.y, { r: w.blast.r });
  s.bodies.forEach((p, i) => {
    const dx = p.x - q.x, dy = p.y - q.y, d = Math.sqrt(dx * dx + dy * dy), k = 1 - (d - 8) / w.blast.r;
    if (k <= 0) return;
    const j = Math.min(1, k) * w.blast.push, u = d || 1;
    knock(p, 0, -4, dx / u * j, dy / u * j - j * .35, .5);
    fx(s, "hit", p.x, p.y, { s: i });
  });
}

// Everything in the air. A shot can't hit whoever made it until it has bounced.
function moveShots(s, boxes, ph) {
  s.shots = s.shots.filter(q => {
    const w = q.k === POT.id ? POT : byId(WEAPONS, q.k);
    q.vy += w.drop * dt * (ph.gravity / PHYSICS.gravity);
    if (ph.wind) q.vx += windOf(s) * ph.wind * .6 * dt;
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.x < -90 || q.x > W + 90 || q.y > DEAD_Y || q.y < -400 || (w.life && s.t - q.at > w.life)) return false;
    for (const i of [0, 1]) {
      if (i === q.s && q.b === (w.bounces || 0)) continue;
      const p = s.bodies[i], m = struck(p, q.x, q.y, w.r, ph.head);
      if (!m) continue;
      if (w.blast) { blast(s, q, w); return false; }
      const v = Math.sqrt(q.vx * q.vx + q.vy * q.vy) || 1, j = w.push * ph.push * (m.head ? 1.25 : 1);
      knock(p, m.rx, m.ry, q.vx / v * j, q.vy / v * j - w.lift, .35);
      fx(s, "hit", q.x, q.y, { s: i, ...(m.head && { head: 1 }) });
      return false;
    }
    for (const b of boxes) {
      const m = meet(q.x, q.y, w.r, b);
      if (!m) continue;
      if (w.blast) { blast(s, q, w); return false; }
      if (!(q.b > 0)) { fx(s, "chip", q.x, q.y, { w: q.k }); return false; }
      q.b--;
      q.x += m.nx * m.deep; q.y += m.ny * m.deep;
      const vn = q.vx * m.nx + q.vy * m.ny;
      if (vn < 0) { q.vx -= 1.85 * vn * m.nx; q.vy -= 1.85 * vn * m.ny; }
      fx(s, "bounce", q.x, q.y);
    }
    return true;
  });
}

// One step of the fight.
export function move(s) {
  const boxes = boxesOf(s), ph = physicsOf(s), w = weaponOf(s);
  if (s.fx.length && s.t - s.fx[0].at > FX_MS) s.fx = s.fx.filter(e => s.t - e.at <= FX_MS);
  for (const i of [0, 1]) moveBody(s, i, boxes, ph, w);
  bump(s, ph);
  if (ph.pots && s.t >= s.go && (s.t - s.from) % ph.pots === 0) {
    s.shots.push({ n: s.count++, s: -1, k: POT.id, x: 40 + draw(s.seed + s.round, s.t - s.from) * (W - 80), y: -12, vx: 0, vy: POT.speed, b: 0, at: s.t });
  }
  moveShots(s, boxes, ph);
}

// What a player's buttons do: j and f are whether jump and shoot are held.
export function press(s, seat, j, f) {
  const p = s.bodies[seat], live = s.t >= s.go;
  if (j && !p.j) p.want = s.t + BUFFER;
  if (!f && p.f && live && s.t >= p.load && p.arm > DOWN + .05) {
    const w = weaponOf(s);
    fire(s, seat, w, physicsOf(s));
    p.load = s.t + w.reload;
    if (w.burst) p.burst = { n: w.burst.n - 1, at: s.t + w.burst.ms };
  }
  p.j = j; p.f = f;
}
