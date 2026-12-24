// The computer players. They don't steer: each picks a bay and drives the route there (route.js) at its
// own pace, which every device works out from the plan in the state: {b, at (when it sets off), ms
// (how long it takes), bump (it hits something on the way)}.
import { CARS } from "./cars.js";
import { fits, STALL_S } from "./physics.js";
import { route, along } from "./route.js";

// Weakest first: `speed` in metres a second, `think` ms before setting off, how often it bumps, and
// `waste`, how often it takes the first bay it sees rather than the smallest one that will do.
export const LEVELS = [
  { id: "easy", name: "Easy", speed: 3, think: 1700, bump: .3, waste: .5 },
  { id: "medium", name: "Medium", speed: 4.2, think: 1000, bump: .15, waste: .15, def: true },
  { id: "hard", name: "Hard", speed: 5.6, think: 450, bump: .04, waste: 0 },
];
export const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);
export const ai = { levels: LEVELS };

// `rnd(k)` gives a number in 0..1 that's the same on every device.
export function plan(lot, parked, type, level, at, rnd) {
  const car = CARS[type], l = levelOf(level);
  const free = lot.bays.map((bay, b) => b).filter(b => !parked[b] && fits(car, lot.bays[b]));
  const far = b => route(lot, b, type, car).len, room = b => lot.bays[b].len;
  const pick = rnd(1) < l.waste ? free[Math.floor(rnd(2) * free.length)] : free.sort((p, q) => room(p) - room(q) || far(p) - far(q))[0];
  const bump = rnd(3) < l.bump;
  return { b: pick, at, ms: Math.round(l.think * (.6 + .8 * rnd(4)) + far(pick) / l.speed * 1000 * (.92 + .16 * rnd(5)) + 500 + (bump ? STALL_S * 1000 : 0)), bump };
}

// Where a car on its plan is at a time. It starts and stops gently, and stands still after a bump.
export function poseOf(lot, type, p, level, now) {
  const r = route(lot, p.b, type, CARS[type]), go = r.len / levelOf(level).speed * 1000 + 500, stop = p.bump ? STALL_S * 1000 : 0;
  let t = now - (p.at + Math.max(0, p.ms - stop - go));
  const hit = go * .55, stalled = p.bump && t > hit && t < hit + stop;
  if (p.bump && t > hit) t = Math.max(hit, t - stop);
  const u = Math.max(0, Math.min(1, t / go)), e = .15;
  // Up to speed over the first `e` of the time and down again over the last.
  const k = u < e ? u * u / (2 * e) : u > 1 - e ? 1 - e - (1 - u) * (1 - u) / (2 * e) : u - e / 2;
  return { ...along(r, k / (1 - e)), stalled };
}
