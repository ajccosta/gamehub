// Minhocas' strongest computer player. It knows what a person at the board knows (never the winds to
// come) and tries things out in the rules' own simulation, in rounds that each look closer at less:
//   1. where its worm could walk or jump to in time (roam);
//   2. from the best spread of those spots, where a fan of throws would go off on the land as it is
//      (scan), and what's in reach of everything else (CLOSE), by a rough guess of the harm (guess);
//   3. the most promising played to the end on a copy of the land (outcome), and the leaders nudged
//      one notch of aim and power at a time (polish);
//   4. for the last few, where to walk to afterwards and what the next foes could do about it (stand).
// The harm, the danger and the weapon spent are weighed by weights.js, which is trained by playing.
// The work is counted, not timed, so a game goes the same on every machine.
import { nextSeed } from "../bodies.js";
import { WEAPONS, WEAPON_KEYS } from "./weapons.js";
import { W, H, landOf, solid, dice, stands } from "./land.js";
import { world, wormAt, stepWorm, use, settle, blast, force, fits, dirOf, BODY, DIRS, IDLE, LEFT, RIGHT, HOP, BACKFLIP, TURN, STEPS, DT, G, WIND, MAX_SPEED } from "./sim.js";
import { ammoOf, legsLeft, shotOf, SUDDEN, RISE, MAX_LEGS } from "./rules.js";

// How much of each round to do.
export const EFFORT = { stroll: 450, spots: 14, close: [20, 9], far: [40, 16], tries: 110, polish: 10, rounds: 2, last: 8, danger: [22, 9] };

const BLOB = 24;                                  // throws going off this near each other count as the same idea
const HARMLESS = -1e6;
const mod = a => (a % DIRS + DIRS) % DIRS;
const clampP = p => Math.max(1, Math.min(100, p));

// ---- Where throws go ------------------------------------------------------------------------------

const RING = [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2], [-5, 0], [5, 0], [0, -5], [0, 5]];
const OUT = 500, HIT2 = 81, MAX_STEPS = 2500;

// Which blocks of 16 × 16 have nothing in them or next to them: no earth, and no worms. A step there can't
// touch anything.
const LOG = 4, BW = Math.ceil(W / 16), BH = Math.ceil(H / 16);
function openLand(m) {
  const full = new Uint8Array(BW * BH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x += 2) if (m[y * W + x] || m[y * W + x + 1]) full[(y >> LOG) * BW + (x >> LOG)] = 1;
  const near = new Uint8Array(BW * BH);
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) if (full[y * BW + x]) mark(near, x, y);
  return near;
}
function mark(near, bx, by) {
  for (let y = Math.max(0, by - 1); y <= Math.min(BH - 1, by + 1); y++) for (let x = Math.max(0, bx - 1); x <= Math.min(BW - 1, bx + 1); x++) near[y * BW + x] = 1;
}
// The same with w's worms; `land` may be from before some craters.
export function openOf(w, land = openLand(w.m)) {
  const near = land.slice();
  for (const b of w.worms) if (!b.gone) for (const dx of [-9, 9]) for (const dy of [-9, 9]) mark(near, Math.max(0, b.x + dx) >> LOG, Math.max(0, b.y - BODY + dy) >> LOG);
  return near;
}

// sim.js trace() for one thing thrown, several times as fast (a test holds the two together): calls
// boom(fuse, x, y) where it goes off, for a fused one once for each fuse it's still about for.
function lob(w, near, x, y, vx, vy, spec, by, fuses, boom) {
  const m = w.m, worms = w.worms, wind = spec.wind ? w.wind * WIND : 0, e = spec.bounce, water = w.water;
  let clear = false, next = 0;
  for (let age = 0; age < MAX_STEPS; age++) {
    if (fuses && age === fuses[next] * STEPS) { boom(fuses[next], x, y); if (++next === fuses.length) return; }
    vy += G; vx += wind;
    const ax = vx < 0 ? -vx : vx, ay = vy < 0 ? -vy : vy, n = Math.ceil(Math.max(1, ax, ay));
    if (n <= 16 && (y < -16 || x < -16 || x >= W + 16 || (x >= 0 && x < W && y >= 0 && y < H && !near[(y >> LOG) * BW + (x >> LOG)]))) {
      const sx = vx / n, sy = vy / n;
      for (let k = 0; k < n; k++) { x += sx; y += sy; }
      clear = true;
      if (y >= water || x <= -OUT || x >= W + OUT) return;
      continue;
    }
    for (let k = 0; k < n; k++) {
      const nx = x + vx / n, ny = y + vy / n;
      if (nx >= 0 && nx < W && ny >= 0 && ny < H && m[Math.floor(ny) * W + Math.floor(nx)] === 1) {
        if (!fuses) { boom(0, x, y); return; }
        let ux = 0, uy = 0;
        for (let r = 0; r < 12; r++) if (solid(m, nx + RING[r][0], ny + RING[r][1])) { ux -= RING[r][0]; uy -= RING[r][1]; }
        const d = Math.sqrt(ux * ux + uy * uy);
        if (!d) { vx *= -e; vy *= -e; break; }
        ux /= d; uy /= d;
        const vn = vx * ux + vy * uy;
        if (vn < 0) { vx = (vx - vn * ux) * .85 - e * vn * ux; vy = (vy - vn * uy) * .85 - e * vn * uy; }
        else { x += ux; y += uy; }
        break;
      }
      x = nx; y = ny;
      if (!fuses) {
        let own = false;
        for (let i = 0; i < worms.length; i++) {
          const b = worms[i];
          if (b.gone) continue;
          const dx = b.x - x, dy = b.y - BODY - y;
          if (dx * dx + dy * dy >= HIT2) continue;
          if (b === by && !clear) { own = true; continue; }
          boom(0, x, y); return;
        }
        if (!own) clear = true;
      }
      if (y >= water) return;
    }
    if (x <= -OUT || x >= W + OUT) return;
  }
}
// The same for weapon k from worm b: each(fuse, x, y).
export function lobs(w, near, b, k, a, p, fuses, each) {
  const spec = WEAPONS[k], d = dirOf(a), v = MAX_SPEED * (p / 100);
  lob(w, near, b.x, b.y - 9, d[0] * v, d[1] * v, spec, b, spec.fuse ? fuses : null, (f, x, y) => each(f, Math.floor(x), Math.floor(y)));
}

// ---- What things are worth ------------------------------------------------------------------------

// Losing n health, to the seat, on a worm that had hp.
const worth = (P, mine, hp, n) => mine ? -P.own * Math.min(hp, n) - (n >= hp ? P.lose : 0) : Math.min(hp, n) + (n >= hp ? P.kill : 0);

// What a thrown weapon does, roughly: one that bursts into more is taken for a single wide blast.
const wide = spec => spec.split ? { r: 55, dmg: spec.dmg + spec.split.dmg } : spec;
// A guess at what a blast at (x, y) would do to the seat's score, with a little for landing close.
function guess(P, w, seat, x, y, s) {
  let v = 0, near = 2000;
  for (const b of w.worms) {
    if (b.gone) continue;
    const dx = b.x - x, dy = b.y - BODY - y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < s.r + 16) v += worth(P, b.team === seat, b.hp, s.dmg * force(d, s.r));
    if (b.team !== seat && d < near) near = d;
  }
  return v - near / 50;
}

// How things turned out for the seat in w, a world run on from g.
function tally(P, g, seat, w) {
  let v = 0, mine = 0, others = 0;
  for (const b of w.worms) {
    const hp = g.worms[b.team][b.i].hp, left = b.gone ? 0 : b.hp;
    if (hp <= 0) continue;
    if (left > 0) b.team === seat ? mine++ : others++;
    if (left < hp) v += worth(P, b.team === seat, hp, hp - left);
  }
  if (!others) v += mine ? 1000 : 300;
  else if (!mine) v -= 1000;
  return v;
}

// ---- Walking --------------------------------------------------------------------------------------

const PACE = 16;
const MOVES = [[LEFT, PACE], [RIGHT, PACE], [HOP, 1], [BACKFLIP, 1], [TURN, 1]];
// Every spot b can get to unhurt within `legs` steps, nearest first: [{x, y, f, legs, from, move, idle}].
function roam(w, b, legs, most = 160) {
  const t = { ...w, rec: null }, first = { x: b.x, y: b.y, f: b.f, legs: 0, pieces: 0, from: null };
  const cell = s => (s.x >> 3) * 4096 + (s.y >> 3) * 2 + (s.f > 0 ? 1 : 0), seen = new Set([cell(first)]), out = [first];
  for (let i = 0; i < out.length && out.length < most; i++) {
    const s = out[i];
    if (s.pieces + 2 > MAX_LEGS) continue;
    for (const [code, n] of MOVES) {
      const c = { ...b, x: s.x, y: s.y, f: s.f, air: false, vx: 0, vy: 0, calm: false };
      let k = 0, idle = 0;
      while (k < n && c.hp === b.hp) { stepWorm(t, c, code); k++; }
      while (c.air && c.hp === b.hp && idle < 400) { stepWorm(t, c, IDLE); idle++; }
      if (c.hp !== b.hp || c.air || c.gone) continue;
      const to = { x: Math.floor(c.x), y: Math.floor(c.y), f: c.f, legs: s.legs + n + idle, pieces: s.pieces + 2, from: s, move: [code, n], idle }, id = cell(to);
      if (to.legs > legs || seen.has(id)) continue;
      seen.add(id); out.push(to);
    }
  }
  return out;
}
// The walk to a spot of roam's.
function walkTo(s) {
  const steps = [];
  for (; s.from; s = s.from) steps.push([...s.move, ...(s.idle ? [IDLE, s.idle] : [])]);
  const out = [];
  for (const move of steps.reverse()) for (let i = 0; i < move.length; i += 2) {
    if (out.length && out[out.length - 2] === move[i] && (move[i] === LEFT || move[i] === RIGHT)) out[out.length - 1] += move[i + 1];
    else out.push(move[i], move[i + 1]);
  }
  return out;
}
const putAt = (b, s) => { b.x = s.x; b.y = s.y; b.f = s.f; };

// ---- Danger ---------------------------------------------------------------------------------------

// The worms that play before the seat does again, from what everyone can see.
function nextFoes(g, seat, w) {
  const out = [], P = g.players.length;
  for (let k = 1; k < P; k++) {
    const s = (seat + k) % P, team = w.worms.filter(b => b.team === s);
    for (let j = 1; j <= team.length; j++) { const b = team[(g.cur[s] + j) % team.length]; if (!b.gone) { out.push(b); break; } }
  }
  return out;
}
// Where worm b could make its plain weapons go off, in still air: the wind to come is anyone's guess.
function reach(w, land, b, [da, dp]) {
  const still = { ...w, wind: 0 }, near = openOf(w, land), out = [];
  for (let a = -100; a < DIRS / 2 + 100; a += da) for (let p = 100; p > 20; p -= dp) for (const k of ["bazooka", "grenade"])
    lobs(still, near, b, k, mod(a), p, [2, 3], (_, x, y) => out.push(x, y));
  return out;
}
// Dangers, worked out once for each place a foe may stand.
function dangers(g, seat, land, effort) {
  const known = new Map();
  return w => nextFoes(g, seat, w).map(b => {
    const key = `${b.team}/${b.x}/${b.y}`;
    if (!known.has(key)) known.set(key, reach(w, land, b, effort));
    return [b, known.get(key)];
  });
}

const PLAIN = WEAPONS.bazooka;
// The worst the foes in `lurking` could do to the seat's worms, with `me` where it is.
function threat(P, g, seat, mine, lurking) {
  let sum = 0;
  for (const [foe, booms] of lurking) {
    let worst = 0;
    for (let i = 0; i < booms.length; i += 2) {
      let v = 0;
      for (const b of mine) {
        const dx = b.x - booms[i], dy = b.y - BODY - booms[i + 1], d2 = dx * dx + dy * dy;
        if (d2 >= 3600) continue;
        v -= worth(P, true, b.hp, PLAIN.dmg * force(Math.sqrt(d2), PLAIN.r));
      }
      if (v > worst) worst = v;
    }
    // Up close there are worse things than a rocket.
    for (const b of mine) {
      const d = Math.abs(b.x - foe.x) + Math.abs(b.y - foe.y);
      if (d < 150) worst = Math.max(worst, -worth(P, true, b.hp, ammoOf(g, foe.team, "dynamite") ? 75 : 50) * (1 - d / 300));
    }
    sum += worst;
  }
  return sum / Math.max(1, lurking.length);
}

// What's good or bad about where b stands, whoever is about.
function place(P, g, w, b, foes) {
  let near = 2000, v = 0;
  for (const o of foes) { const dx = o.x - b.x, dy = o.y - b.y; near = Math.min(near, Math.sqrt(dx * dx + dy * dy)); }
  v -= P.near * near / 100;
  const up = w.water - b.y;
  if (g.round >= SUDDEN - 2) v -= P.flood * Math.max(0, 1 - up / (RISE * g.players.length * 5));
  // Water within a knock's reach either way, at its own height or below.
  let shore = 0;
  for (const d of [-90, -45, 45, 90]) { const x = b.x + d; let y = b.y; while (y < w.water && !solid(w.m, x, y)) y += 6; if (y >= w.water) shore++; }
  return v - P.shore * shore / 4;
}

// The best spot for `me` to be when the turn is over, out of those it can still get to.
function stand(P, g, seat, w, me, spots, lurking) {
  const foes = w.worms.filter(b => !b.gone && b.team !== seat), mine = w.worms.filter(b => !b.gone && b.team === seat), was = { x: me.x, y: me.y, f: me.f };
  let best = spots[0], top = -Infinity;
  for (const s of spots) {
    putAt(me, s);
    const v = place(P, g, w, me, foes) - P.threat * threat(P, g, seat, mine, lurking) - s.legs / 1000;
    if (v > top) { top = v; best = s; }
  }
  putAt(me, was);
  return [top, best];
}

// ---- Trying things out ----------------------------------------------------------------------------

const retreatLegs = k => Math.floor(WEAPONS[k].retreat / DT);

// Plays a = {spot, w, a?, p?, f?, x?, y?} to the end on a copy; returns the world after it.
function run(g, seat, m, a) {
  const w = world(g, m.slice()), me = wormAt(w, seat, g.cur[seat]);
  putAt(me, a.spot);
  use(w, me, shotOf(a));
  if (WEAPONS[a.w].kind === "drop") {
    const at = [me.x, me.y - 3];
    putAt(me, furthest(roam(w, me, retreatLegs(a.w), 90), at));
    blast(w, ...at, WEAPONS[a.w]);
  }
  settle(w);
  return [w, me];
}
const furthest = (spots, [x, y]) => {
  let best = spots[0], far = -1;
  for (const s of spots) { const dx = s.x - x, dy = s.y - BODY - y, d = Math.min(130, Math.sqrt(dx * dx + dy * dy)); if (d > far) { far = d; best = s; } }
  return best;
};
const spent = (P, a, g) => g.using ? 0 : P[a.w] || 0;

// Things to try with the weapons that aren't thrown, by how they're used: (add, k, spots, foes, w, me).
const CLOSE = {
  ray(add, k, { spots, foes }) {
    for (const s of spots.slice(0, 60)) for (const b of foes) {
      const dx = b.x - s.x, dy = s.y - 1 - b.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 700) add({ spot: s, w: k, a: mod(Math.round(Math.atan2(dy, dx) / 2 / Math.PI * DIRS)) }, 30 - d / 40);
    }
  },
  bat(add, k, { spots, foes }) {
    for (const s of spots) for (const b of foes) {
      const dx = b.x - s.x, dy = b.y - s.y;
      if (dx * dx + dy * dy < WEAPONS[k].reach * WEAPONS[k].reach) for (const up of [30, 80, 130, 190]) {
        if (dx >= -3) add({ spot: s, w: k, a: up }, 45);
        if (dx <= 3) add({ spot: s, w: k, a: DIRS / 2 - up }, 45);
      }
    }
  },
  // Working out the run for cover takes a while: only the few best spots.
  drop(add, k, { spots, w, seat, P }) {
    const good = spots.map(s => [guess(P, w, seat, s.x, s.y - 3, WEAPONS[k]) - s.legs / 100, s]).filter(e => e[0] > 20).sort((a, b) => b[0] - a[0]);
    for (const [v, s] of good.filter(([, s], i) => !good.slice(0, i).some(([, o]) => Math.abs(o.x - s.x) + Math.abs(o.y - s.y) < 14)).slice(0, 5)) add({ spot: s, w: k }, v + 40);
  },
  strike(add, k, { spots, foes }) {
    const turned = spots.find(s => s.f !== spots[0].f);
    for (const s of [spots[0], turned]) if (s) for (const b of foes) for (const d of [-40, -20, 0, 20, 40]) add({ spot: s, w: k, x: Math.max(0, Math.min(W - 1, b.x + d)), y: Math.max(0, Math.min(H - 1, b.y)) }, 40 - Math.abs(d) / 10);
  },
  teleport() {},
};

// The spots to look from: b's own, then ones well apart, those nearer the foes sooner.
function spread(spots, foes, n) {
  const out = [spots[0]], far = s => Math.min(...foes.map(b => Math.abs(b.x - s.x) + Math.abs(b.y - s.y)));
  for (const gap of [70, 35]) for (const s of spots.map(s => [far(s) + s.legs / 4, s]).sort((a, b) => a[0] - b[0]).map(e => e[1]))
    if (out.length < n && out.every(o => Math.abs(o.x - s.x) + Math.abs(o.y - s.y) >= gap)) out.push(s);
  return out;
}

export function think(g, seat, P, E = EFFORT) {
  const m = landOf(g), w = world(g, m), me = wormAt(w, seat, g.cur[seat]), foes = w.worms.filter(b => !b.gone && b.team !== seat);
  const land = openLand(m), lurk = dangers(g, seat, land, E.danger), end = (spot, extra) => ({ t: "end", walk: walkTo(spot), show: true, ...extra });
  if (!foes.length) return { t: "end", walk: [] };
  if (g.phase === "retreat") {
    let spots = roam(w, me, Math.min(legsLeft(g), retreatLegs(g.using)));
    // Its own dynamite is still to go off: judge the spots by the land and the worms it will leave.
    if (g.charge) {
      const at = [g.charge[0], g.charge[1] - 3], clear = spots.filter(s => { const dx = s.x - at[0], dy = s.y - BODY - at[1]; return dx * dx + dy * dy > 92 * 92; });
      if (!clear.length) return end(furthest(spots, at));
      spots = clear;
    }
    return end(stand(P, g, seat, w, me, spots, lurk(w))[1]);
  }
  const rand = dice(nextSeed(g.seed + g.n * 97 + 1));
  const spots = roam(w, me, Math.min(E.stroll, legsLeft(g))), ideas = new Map();
  const add = (a, v) => { const id = `${a.w}/${a.spot.x}/${a.spot.y}/${a.spot.f}/${a.a}/${a.x}`; ideas.set(id, [v - spent(P, a, g), a]); };
  const can = k => g.using ? g.using === k : ammoOf(g, seat, k) !== 0;
  for (const k of WEAPON_KEYS) if (can(k) && CLOSE[WEAPONS[k].kind]) CLOSE[WEAPONS[k].kind](add, k, { spots, foes, w, seat, P });
  const here = { x: me.x, y: me.y, f: me.f }, throws = WEAPON_KEYS.filter(k => can(k) && WEAPONS[k].kind === "throw"), looks = Object.fromEntries(throws.map(k => [k, wide(WEAPONS[k])]));
  const open = openOf(w, land);
  if (throws.length) spread(spots, foes, E.spots).forEach((spot, i) => {
    const [da, dp] = i ? E.far : E.close, off = Math.floor(rand() * da);
    putAt(me, spot);
    for (const k of throws) for (let a = -100 + off; a < DIRS / 2 + 100; a += da) for (let p = 100; p > 12; p -= dp) lobs(w, open, me, k, mod(a), p, [1, 2, 3, 4], (f, x, y) => {
      const v = guess(P, w, seat, x, y, looks[k]) - spent(P, { w: k }, g) - spot.legs / 500, id = `${k}/${Math.round(x / BLOB)}/${Math.round(y / BLOB)}/${i && 1}`, old = ideas.get(id);
      if (!old || v > old[0]) ideas.set(id, [v, { spot, w: k, a: mod(a), p, ...(f && { f }) }]);
    });
  });
  putAt(me, here);

  // Played out for real, best guesses first; at least the best few of each weapon.
  const sorted = [...ideas.values()].sort((a, b) => b[0] - a[0]), per = {}, list = [];
  sorted.forEach((e, i) => { const n = per[e[1].w] = (per[e[1].w] || 0) + 1; if (i < E.tries || n <= 8) list.push(e[1]); });
  const tried = new Map(), idOf = a => `${a.w}/${a.spot.x}/${a.spot.y}/${a.spot.f}/${a.a}/${a.p}/${a.f}/${a.x}`;
  const value = a => {
    const id = idOf(a);
    if (tried.has(id)) return tried.get(id)[0];
    const [after, b] = run(g, seat, m, a);
    let v = tally(P, g, seat, after) - spent(P, a, g) - a.spot.legs / 500;
    // How close it came, for when nothing hits.
    if (b.gone) v -= 5;
    tried.set(id, [v, a]);
    return v;
  };
  for (const a of list) value(a);
  // The leaders, a notch at a time while it helps.
  const best = n => [...tried.values()].sort((a, b) => b[0] - a[0]).slice(0, n);
  for (const size of [[6, 3], [2, 1]].slice(0, E.rounds)) for (const [v0, a0] of best(E.polish)) {
    if (a0.a === undefined && a0.x === undefined) continue;
    let v = v0, a = a0;
    for (const [da, dp] of [[size[0], 0], [-size[0], 0], [0, size[1]], [0, -size[1]]]) {
      if (dp && !a.p) continue;
      const b = a.x !== undefined ? { ...a, x: Math.max(0, Math.min(W - 1, a.x + da * 2)) } : { ...a, a: mod(a.a + da), ...(a.p && { p: clampP(a.p + dp) }) }, u = value(b);
      if (u > v) { v = u; a = b; }
    }
  }

  // The last few, with what comes after them.
  let pick = null, top = -Infinity;
  for (const [v, a] of best(E.last)) {
    const [after, b] = run(g, seat, m, a);
    let u = v;
    if (!b.gone && after.worms.some(o => !o.gone && o.team !== seat)) {
      const to = WEAPONS[a.w].kind === "drop" ? [{ x: b.x, y: b.y, f: b.f, legs: 0 }] : roam(after, b, retreatLegs(a.w), 60);
      u += stand(P, g, seat, after, b, to, lurk(after))[0];
      if (WEAPONS[a.w].shots && !g.using) u += second(P, g, seat, after, b, a.w);
    }
    if (u > top) { top = u; pick = a; }
  }
  // Or nothing at all: a walk to somewhere better, or a teleport.
  if (!g.using) {
    const [v, spot] = stand(P, g, seat, w, me, spots, lurk(w));
    if (v > top) { top = v; pick = { spot, end: true }; }
    if (can("teleport")) for (const spot of havens(m, g, rand)) {
      const u = stand(P, g, seat, w, me, [spot], lurk(w))[0] - P.teleport;
      if (u > top) { top = u; pick = { spot: spots[0], w: "teleport", x: spot.x, y: spot.y }; }
    }
  }
  if (!pick || pick.end) return end(pick ? pick.spot : spots[0]);
  const { spot, ...a } = pick;
  return { t: "fire", walk: walkTo(spot), ...a, show: true };
}

// What a turn's second shot might add, from where the first left everyone.
function second(P, g, seat, w, me, k) {
  let best = 0;
  for (const b of w.worms) {
    if (b.gone || b.team === seat) continue;
    const dx = b.x - me.x, dy = me.y - 1 - b.y, d = Math.sqrt(dx * dx + dy * dy);
    let clear = d < 700;
    for (let i = 12; clear && i < d - 9; i += 3) if (solid(w.m, me.x + dx * i / d, me.y - 9 - dy * i / d)) clear = false;
    if (clear) best = Math.max(best, worth(P, false, b.hp, WEAPONS[k].dmg));
  }
  return best;
}

// Places to teleport to, all over the map.
function havens(m, g, rand) {
  const out = [];
  for (let x = 70 + Math.floor(rand() * 30); x < W - 70; x += 45) for (let y = 40; y < g.water - 40; y++) if (stands(m, x, y) && fits(m, x, y)) { out.push({ x, y, f: 1, legs: 0 }); y += 60; }
  return out;
}
