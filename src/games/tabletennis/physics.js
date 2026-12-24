// A table tennis ball: how it flies, and what the table, the net and a paddle do to it. Pure sums in
// metres, seconds and radians a second, in place on a ball {x, y, z, vx, vy, vz, wx, wy, wz}.
//
// x runs along the table from side 0's end to side 1's, y to the right as side 0 looks along it, z up
// from the table's top; (0, 0, 0) is under the middle of the net. The spin (wx, wy, wz) turns a point of
// the ball at r from its centre with cross(w, r), so wy > 0 is topspin on a ball flying towards +x.
// Only + - * / and Math.sqrt are used, which give the same bits on every device (../../shared.js).

import { scope } from "../../i18n.js";

const { msg } = scope("tabletennis");

export const TABLE = { L: 2.74, W: 1.525, H: .76, NET: .1525, NET_W: 1.83 };   // ITTF sizes
export const BALL = { R: .02, M: .0027 };
export const G = 9.81;
const AIR = .5 * 1.2 * 3.14159265 * BALL.R * BALL.R / BALL.M;   // half rho area / mass: 1/m
const DRAG = .4;
const SPIN_KEEP = .15;                     // share of the spin the air takes in a second

// What a ball meets. e: how much of the speed into it comes back; mu: its friction; grip: how much of the
// slide across it comes back the other way (rubber stretches and springs back, wood and paint don't).
export const TOP = { e: .88, mu: .25, grip: 0 };
// The rubbers a paddle can have, in the order the lobby offers them.
export const RUBBERS = [
  { id: "smooth", name: msg("Smooth"), e: .74, mu: .3, grip: 0 },
  { id: "allround", name: msg("All-round"), e: .78, mu: .8, grip: .25, def: true },
  { id: "grippy", name: msg("Grippy"), e: .82, mu: 1.3, grip: .5 },
];

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = a => Math.sqrt(dot(a, a));
export const unit = a => { const d = size(a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
export const speedOf = b => size([b.vx, b.vy, b.vz]);
export const spinOf = b => size([b.wx, b.wy, b.wz]);

// Gravity, drag and the Magnus force: what the ball's velocity changes by in a second.
export function pull(b) {
  const v = speedOf(b), w = spinOf(b), a = [0, 0, -G];
  if (v > 1e-6) {
    const d = AIR * DRAG * v;
    a[0] -= d * b.vx; a[1] -= d * b.vy; a[2] -= d * b.vz;
    if (w > 1e-6) {
      // Lift grows with the spin's surface speed against the ball's own, and levels off at a half.
      const s = BALL.R * w / v, lift = AIR * v * v * s / (2 * s + 1), m = cross([b.wx, b.wy, b.wz], [b.vx, b.vy, b.vz]), len = size(m);
      if (len > 1e-9) for (let i = 0; i < 3; i++) a[i] += lift * m[i] / (w * v);
    }
  }
  return a;
}
// Flies the ball on by `dt` seconds.
export function fly(b, dt) {
  const [ax, ay, az] = pull(b);
  b.x += b.vx * dt + ax * dt * dt / 2; b.y += b.vy * dt + ay * dt * dt / 2; b.z += b.vz * dt + az * dt * dt / 2;
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  const k = 1 - SPIN_KEEP * dt;
  b.wx *= k; b.wy *= k; b.wz *= k;
}

// The ball meets a surface whose outward normal is n (a unit vector, on the ball's side) and which moves
// at u. A ball is a thin shell (its inertia is 2/3 m r²), so a push of 2/5 of the slide at the point
// they touch stops that slide; friction gives that much, or slips when it can't. False if they part.
export function bounce(b, n, u, { e, mu, grip }) {
  const rel = [b.vx - u[0], b.vy - u[1], b.vz - u[2]], into = -dot(rel, n);
  if (into <= 0) return false;
  const arm = cross([b.wx, b.wy, b.wz], n);          // the surface of the ball there moves at -R * arm
  const slide = [0, 1, 2].map(i => rel[i] + into * n[i] - BALL.R * arm[i]), len = size(slide);
  const push = (1 + e) * into, rub = len < 1e-9 ? 0 : Math.min(mu * push, .4 * (1 + grip) * len) / len;
  const j = slide.map(c => -rub * c), turn = cross(n, j);   // per unit of mass; it acts at -R n
  b.vx += push * n[0] + j[0]; b.vy += push * n[1] + j[1]; b.vz += push * n[2] + j[2];
  const k = -1.5 / BALL.R;
  b.wx += k * turn[0]; b.wy += k * turn[1]; b.wz += k * turn[2];
  return true;
}

// Moves the ball on by dt with the table and the net in its way. Says what it met: "table", "net", "cord"
// (it brushed the top of the net and went over) or null.
const CORD = .012;                         // the net's top gives way: this far below it still goes over
export function step(b, dt) {
  const { x, z } = b, R = BALL.R;
  fly(b, dt);
  if (x < 0 !== b.x < 0 && Math.abs(b.y) < TABLE.NET_W / 2) {
    const k = x / (x - b.x), at = z + (b.z - z) * k;
    if (at > -TABLE.H && at < TABLE.NET + R) {
      if (at > TABLE.NET - CORD) { b.vx *= .75; b.vy *= .75; b.vz = Math.max(b.vz, 0) * .5 + .5; b.wx *= .5; b.wy *= .5; b.wz *= .5; return "cord"; }
      b.x = x < 0 ? -R / 2 : R / 2;
      b.vx *= -.08; b.vy *= .2; b.vz *= .3; b.wx *= .3; b.wy *= .3; b.wz *= .3;
      return "net";
    }
  }
  if (z >= R && b.z < R && Math.abs(b.x) <= TABLE.L / 2 && Math.abs(b.y) <= TABLE.W / 2) {
    b.z = 2 * R - b.z;
    bounce(b, [0, 0, 1], [0, 0, 0], TOP);
    return "table";
  }
  return null;
}

// A paddle whose face looks along n (either face: it is turned to the ball's side) and moves at v meets
// the ball. False if it moves away from the ball too fast to touch it.
export function strike(b, n, v, rubber) {
  const side = dot([b.vx - v[0], b.vy - v[1], b.vz - v[2]], n) <= 0 ? 1 : -1;
  return bounce(b, n.map(c => c * side), v, rubber);
}

// The velocity that takes a ball from p with spin w to land on the table at `to` {x, y} after about `T`
// seconds, and over the net if it lies between: when it doesn't clear it by `over`, a slower, higher ball
// is tried. Found by throwing it, seeing how far off it is, and correcting.
const TRIES = 7, ROUGH = .008;
export function throwTo(p, w, to, T, over = .04) {
  let v;
  for (let go = 0; ; go++) {
    v = [(to.x - p.x) / T, (to.y - p.y) / T, (BALL.R - p.z) / T + G * T / 2];
    let low = Infinity;
    for (let i = 0; i < 5; i++) {
      const b = { x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], wx: w[0], wy: w[1], wz: w[2] }, n = Math.ceil(T / ROUGH);
      low = Infinity;
      for (let k = 0; k < n; k++) { const x = b.x; fly(b, T / n); if (x < 0 !== b.x < 0) low = b.z; }
      v[0] += (to.x - b.x) / T; v[1] += (to.y - b.y) / T; v[2] += (BALL.R - b.z) / T;
    }
    if (low >= TABLE.NET + BALL.R + over || go === TRIES) return v;
    T *= 1.12;
  }
}
// Where the ball comes down to the table's level, thrown on past the net: {x, y, net: how high it crossed}.
export function landing(ball) {
  const b = { ...ball };
  let net = null;
  for (let t = 0; t < 3; t += ROUGH) {
    const { x, z } = b;
    fly(b, ROUGH);
    if (x < 0 !== b.x < 0) net = b.z;
    if (b.z < BALL.R && b.vz < 0 && z >= BALL.R || b.z < -TABLE.H) break;
  }
  return { x: b.x, y: b.y, net };
}
