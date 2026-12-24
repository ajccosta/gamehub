// Parque das Nações: everyone has the same car park and the same cars coming in, one after another, and
// parks as many as they can before time runs out. Most cars wins; level, whoever got there first.
//
// Each floor's cars suit its bays exactly, so a floor can be filled to the last bay. A small car left in
// a big bay means a van later finds no room and is turned away, which costs time. When a floor's cars
// have all come, the player goes up to the next, empty one.
//
// Networking: nobody's car can touch another player's, so each device drives its own (view.js) and it
// answers at once, host or not. The state only hears of a car when it's parked: {t: "park", f, i (which
// car), b (bay), x, y, a, at (host's time), bumps}. The host checks that it stands inside a free bay it
// fits, clear of the others, and that it could have got there by then. How a car is getting along on
// the way goes over the live channel, only to be looked at. Times are in ms.
import { CARS, CAR_KEYS, PAINTS } from "./cars.js";
import { LOTS, lotOf } from "./lots.js";
import { fits, inBay, corners, overlap, TOL, STALL_S } from "./physics.js";
import { plan, levelOf } from "./ai.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("parque");

export const COUNT_MS = 3500;                  // the countdown before the first car
export const NEXT_MS = 300, AWAY_MS = 3000, LIFT_MS = 1500;   // until the next car, for each one turned away, for going up a floor
export const GRACE_MS = 1000;                  // a car parked in the last moment may take this long to be heard of
const LATE = 4000, EARLY = 300;                // how far a report's time may be from the host's clock
const SHRINK = .3;                             // cars both a little over their lines aren't in each other's way
export const MAX_PLAYERS = 6, SECS = [60, 90, 120, 180], MIXED = LOTS.length;

// The lobby keeps settings as numbers, so the car park is picked by its place in the list.
const lotName = v => v === MIXED ? tx("A new one each floor") : tr((LOTS[v] || LOTS[0]).name);
export const SETTINGS = [
  { key: "lot", label: "Car park", def: 0, options: () => [...LOTS.map((l, i) => i), MIXED].map(v => [v, lotName(v)]), summary: v => lotName(v) },
  { key: "secs", label: "Time", def: 90, options: () => SECS.map(n => [n, tx("{n} s", { n })]), summary: n => tx("{n} s", { n }) },
];

const clone = g => JSON.parse(JSON.stringify(g));
// A number in 0..1 that every device draws the same from the seed and up to three others.
export function draw(seed, a = 0, b = 0, c = 0) {
  let h = seed | 0;
  for (const v of [a, b, c]) { h = Math.imul(h ^ (v + 0x9e3779b9), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16; }
  return (h >>> 0) / 4294967296;
}

export const lotAt = (g, floor) => lotOf(g.lot === MIXED ? (floor + g.seed) % LOTS.length : g.lot);
// The cars that come to a floor, in order: one for each bay, of the size that suits it.
const decks = new Map();
export function deck(g, floor) {
  const key = `${g.seed}/${g.lot}/${floor}`;
  if (!decks.has(key)) {
    if (decks.size > 40) decks.clear();
    const cars = lotAt(g, floor).bays.map((bay, i) => {
      const kinds = CAR_KEYS.filter(k => CARS[k].bay === bay.size);
      let r = draw(g.seed, floor, i, 1) * kinds.reduce((n, k) => n + CARS[k].weight, 0);
      return { type: kinds.find(k => (r -= CARS[k].weight) < 0) || kinds[0], paint: PAINTS[Math.floor(draw(g.seed, floor, i, 2) * PAINTS.length)], o: draw(g.seed, floor, i, 3) };
    });
    decks.set(key, cars.sort((p, q) => p.o - q.o).map(({ type, paint }) => ({ type, paint })));
  }
  return decks.get(key);
}
export const carOf = (g, p) => deck(g, p.f)[p.i];

// Players with `ai` ({level}) are computer seats from the lobby; one player alone gets a computer too.
export function newGame(players, settings, now) {
  const all = players.slice(0, MAX_PLAYERS).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const lot = +settings.lot, secs = SECS.includes(+settings.secs) ? +settings.secs : 90, start = Math.floor(now) + COUNT_MS;
  return {
    seed: Math.floor(now) % 2147483647, lot: Number.isInteger(lot) && lot >= 0 && lot <= MIXED ? lot : 0,
    secs, start, end: start + secs * 1000, players: all,
    robot: all.map(p => !!(p.ai || p.computer)), level: all.map(p => levelOf(p.ai && p.ai.level).id),
    // f, i: the floor and which of its cars; from: when it may set off; n cars parked, the last one at `last`.
    p: all.map(() => ({ f: 0, i: 0, from: start, n: 0, last: 0, bumps: 0, away: 0, bays: [], plan: null })),
    done: false,
  };
}

// A car is parked: changes player `p`. The view uses it too, so the next car needn't wait for the host.
export function parked(g, p, { b, x, y, a, at, bumps }) {
  const { type, paint } = carOf(g, p), lot = lotAt(g, p.f);
  while (p.bays.length <= b) p.bays.push(null);
  p.bays[b] = { type, paint, x, y, a };
  Object.assign(p, { n: p.n + 1, last: at, bumps: p.bumps + bumps, from: at + NEXT_MS, i: p.i + 1, plan: null });
  const cars = deck(g, p.f), room = c => lot.bays.some((bay, i) => !p.bays[i] && fits(CARS[c.type], bay));
  while (p.i < cars.length && !room(cars[p.i])) { p.i++; p.away++; p.from += AWAY_MS; }
  if (p.i >= cars.length) Object.assign(p, { f: p.f + 1, i: 0, bays: [], from: p.from + LIFT_MS });
}

// The least time a car could take to a bay: flat out in a straight line, plus what its bumps cost.
export function quickest(lot, b, type, bumps) {
  const bay = lot.bays[b], car = CARS[type];
  return Math.max(0, Math.hypot(bay.x - lot.entry.x, bay.y - lot.entry.y) - 1) / car.top * 1000 + bumps * STALL_S * 900;
}

function park(g, seat, a, now) {
  const p = g.p[seat], num = [a.x, a.y, a.a, a.at];
  if (g.robot[seat] || g.players[seat].out || a.f !== p.f || a.i !== p.i || !num.every(Number.isFinite)) return null;
  if (!Number.isInteger(a.bumps) || a.bumps < 0 || a.bumps > 200) return null;
  const lot = lotAt(g, p.f), bay = Number.isInteger(a.b) && lot.bays[a.b], { type } = carOf(g, p), car = CARS[type];
  if (!bay || p.bays[a.b] || !fits(car, bay) || !inBay(car, a, bay, TOL + .02)) return null;
  const me = corners(car, a, -SHRINK);
  if (p.bays.some(o => o && overlap(me, corners(CARS[o.type], o)))) return null;
  const at = Math.floor(Math.min(a.at, now));
  if (a.at > now + EARLY || at < now - LATE || at > g.end || at < p.from + quickest(lot, a.b, type, a.bumps) - EARLY) return null;
  const s = clone(g);
  parked(s, s.p[seat], { ...a, at });
  return s;
}

// Computers park what they've brought in by now and set off with the next, and time runs out.
export function tick(g, now) {
  if (g.done) return null;
  const s = clone(g), to = Math.min(now, g.end);
  let moved = false;
  s.p.forEach((p, i) => {
    if (!s.robot[i] || s.players[i].out) return;
    for (;;) {
      const lot = lotAt(s, p.f), { type } = carOf(s, p);
      if (!p.plan) { p.plan = plan(lot, p.bays, type, s.level[i], p.from, k => draw(s.seed, p.f * 100 + p.i, i, k)); moved = true; }
      const at = p.plan.at + p.plan.ms, bay = lot.bays[p.plan.b];
      if (at > to) break;
      parked(s, p, { b: p.plan.b, x: bay.x, y: bay.y, a: bay.a, at, bumps: p.plan.bump ? 1 : 0 });
    }
  });
  if (now >= g.end + GRACE_MS) s.done = moved = true;
  return moved ? s : null;
}

export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "park") return park(g, seat, a, now);
  // Never refused, even with nothing due: the preview deals a new game after a run of refusals.
  if (a.t === "sync") return tick(g, now) || g;
  // The hover preview's players are computers (demo.js).
  if (a.t === "robot" && !g.robot[seat]) { const s = clone(g); s.robot[seat] = true; return tick(s, now) || s; }
  return null;
}

export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  const s = clone(g);
  s.players[seat].out = true;
  if (s.players.filter(p => !p.out).length < 2) s.done = true;
  return s;
}

// Best first: cars, then who had them first. Those who left go last.
const better = (g, i, j) => !!g.players[i].out - !!g.players[j].out || g.p[j].n - g.p[i].n || g.p[i].last - g.p[j].last;
export const ranking = g => g.p.map((p, i) => i).sort((i, j) => better(g, i, j) || i - j);
export function winners(g) {
  const order = ranking(g), top = order.filter(i => !better(g, i, order[0]));
  return g.p[order[0]].n || g.players.some(p => p.out) ? top : [];
}
