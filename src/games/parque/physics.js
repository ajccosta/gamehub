// How a car drives and what it hits. Positions are metres, speeds metres a second. A car is
// {x, y (its middle), a (the way it faces), v (backwards below 0), steer (-1..1, where the wheel is),
// stall (seconds left standing after a bump)}. The back wheels follow the front ones round, like a real
// car's, so backing into a bay works the way it does on the road; everything else is tuned to be quick.
import { CARS } from "./cars.js";

export const TOL = .15;                        // how far over the line a parked car may stand
export const STALL_S = 1;                      // a bump stops the car this long
const STEP = 1 / 120, BRAKE = 19, COAST = 6.5, REVERSE = .6, TURN_RATE = 6.5, BACK_RATE = 9;
const BUMP_V = 2.2;                            // slower than this is a touch, and costs nothing
const SKIN = .05;                              // paint that may be scraped before it counts

export const wheelbase = car => car.len * .58;
export const spawn = lot => ({ x: lot.entry.x, y: lot.entry.y, a: lot.entry.a, v: 2.5, steer: 0, stall: 0 });

export function corners(car, s, grow = 0) {
  const c = Math.cos(s.a), n = Math.sin(s.a), l = car.len / 2 + grow, w = car.wid / 2 + grow;
  return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([p, q]) => [s.x + p * c - q * n, s.y + p * n + q * c]);
}
const rect = r => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];

// Two convex shapes overlap unless some side of one has the other wholly beyond it.
export function overlap(A, B) {
  for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length], nx = y2 - y1, ny = x1 - x2;
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const [x, y] of P) { const d = x * nx + y * ny; p0 = Math.min(p0, d); p1 = Math.max(p1, d); }
    for (const [x, y] of Q) { const d = x * nx + y * ny; q0 = Math.min(q0, d); q1 = Math.max(q1, d); }
    if (p1 <= q0 || q1 <= p0) return false;
  }
  return true;
}

// What stands in the way in a car park with these cars parked ([{type, x, y, a} or null, …] by bay).
export function obstacles(lot, parked) {
  return [...lot.beds.map(rect), ...lot.pillars.map(rect), ...parked.filter(Boolean).map(p => corners(CARS[p.type], p))];
}
export function hits(lot, blocks, car, s, skin = SKIN) {
  const me = corners(car, s, -skin);
  return me.some(([x, y]) => x < 0 || y < 0 || x > lot.w || y > lot.h) || blocks.some(b => overlap(me, b));
}

export const fits = (car, bay) => car.len <= bay.len + 2 * TOL && car.wid <= bay.wid;
// The car stands inside the bay's lines, facing in or out.
export function inBay(car, s, bay, tol = TOL) {
  const c = Math.cos(bay.a), n = Math.sin(bay.a);
  return corners(car, s).every(([x, y]) => {
    const dx = x - bay.x, dy = y - bay.y;
    return Math.abs(dx * c + dy * n) <= bay.len / 2 + tol && Math.abs(dy * c - dx * n) <= bay.wid / 2 + tol;
  });
}

const towards = (v, to, by) => v < to ? Math.min(to, v + by) : Math.max(to, v - by);

// Drives on for `dt` seconds with the controls {steer: -1 (left)..1, gas: 0..1, brake: 0..1; the brake
// backs up once it stands}. Changes `s`; returns how many bumps there were.
export function drive(lot, blocks, car, s, input, dt) {
  let bumps = 0;
  const wb = wheelbase(car);
  for (let left = dt; left > 1e-6; left -= STEP) {
    const d = Math.min(STEP, left), was = { x: s.x, y: s.y, a: s.a };
    s.stall = Math.max(0, s.stall - d);
    const gas = s.stall ? 0 : input.gas, brake = s.stall ? 0 : input.brake;
    if (gas && !brake) s.v = s.v < 0 ? towards(s.v, 0, BRAKE * d) : towards(s.v, car.top * gas, (s.v > car.top * gas ? COAST : car.pull) * d);
    else if (brake) s.v = s.v > 0 ? towards(s.v, 0, BRAKE * d) : towards(s.v, -car.top * REVERSE * brake, car.pull * d);
    else s.v = towards(s.v, 0, COAST * d);
    s.steer = towards(s.steer, input.steer, (Math.abs(input.steer) < Math.abs(s.steer) || input.steer * s.steer < 0 ? BACK_RATE : TURN_RATE) * d);
    if (!s.v) continue;
    // The faster it goes the less the wheels turn, so it can be held straight.
    const lock = car.lock * (1 - .4 * Math.min(1, Math.abs(s.v) / 9)), turn = s.v * Math.tan(s.steer * lock) / wb * d;
    const bx = s.x - Math.cos(s.a) * wb / 2, by = s.y - Math.sin(s.a) * wb / 2, mid = s.a + turn / 2;
    s.a += turn;
    s.x = bx + Math.cos(mid) * s.v * d + Math.cos(s.a) * wb / 2;
    s.y = by + Math.sin(mid) * s.v * d + Math.sin(s.a) * wb / 2;
    if (hits(lot, blocks, car, s)) {
      Object.assign(s, was);
      if (Math.abs(s.v) > BUMP_V) { bumps++; s.stall = STALL_S; s.v *= -.35; } else s.v = 0;
    }
  }
  return bumps;
}
