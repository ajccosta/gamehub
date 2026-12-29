// Mortágua's rules: a top-down shooter where the players hold a walled arena against waves of the dead,
// as pure functions.
//
// The arena is simulated in fixed steps of DT ms from the state's time g.t, like Air Hockey's puck, so
// every device holding the same state works out the same arena at any later moment (only + - * / and
// Math.sqrt, and randomness drawn from the seed and the step's time). What players do is a queue of
// control changes (g.inputs: which way they run, whether the trigger is held, which weapon), each
// stamped with the host's time it happened: an action only adds to the queue, and the simulation
// applies each change at its time. The host folds the simulation in every couple of seconds (tick),
// always FOLD_LAG behind its clock, so a change that took a moment to arrive still lands where it
// happened, and every device re-runs from the folded state with the changes it has (view.js). One that
// took longer counts from the earliest moment still open: a player's last word is never thrown away.
// g.last holds each seat's newest change the host has taken, so devices know which it still lacks.
//
// Positions are in arena units (a tile is TILE); speeds in units per ms; times in ms.
import { TILE, MAPS, mapOf } from "./maps.js";
import { scope } from "../../i18n.js";

const { t: tx, tr, msg } = scope("mortagua");

export const DT = 20;
export const FLOW_MS = 200;                    // how often the dead look for the way to the players again
const FOLD_LAG = 1000, FOLD_EVERY = 2000;      // folds are multiples of FLOW_MS behind the clock
export const EARLY = 500, LATE = FOLD_LAG - 100;      // how far a control change's time may be from the host's clock
const MAX_INPUTS = 400;
const START_MS = 2500, WAVE_GAP = 4000, RESPAWN_MS = 5000, FX_MS = 600, DROP_MS = 15000, COMBO_MS = 3000;
export const PR = 4.5, FR = 4.5;               // player and foe radius
const RUN_V = 0.075, HP = 100, REGEN = HP / 30000;   // a player heals fully in half a minute
const STUN_MS = 250;                           // how long a hit player stands stunned
// What the dead leave behind: the share of drops that are ammo (the rest heal), and how often a kill
// drops ammo when the killer's earned guns have all run dry, so one of them can always be fed again.
const AMMO_SHARE = 0.7, DRY_DROP = 0.4;
const S = Math.SQRT1_2;
// The eight ways to face, clockwise from east (y grows downwards).
export const DIRS = [[1, 0], [S, S], [0, 1], [-S, S], [-1, 0], [-S, -S], [0, -1], [S, -S]];

// The dead, by kind: hit points, speed, how hard and how often they hit up close, points for a kill,
// how long a hit stuns them, how often a kill leaves a drop, and for devils the fireballs they throw:
// speed, damage, how far they see to throw, and a burst of `burst` thrown `gap` ms apart while
// standing still, every `every` ms.
export const FOES = {
  zombie: { hp: 60, v: 0.034, dmg: 10, every: 800, pts: 10, stun: 220, drop: 0.12 },
  devil: { hp: 200, v: 0.04, dmg: 18, every: 900, pts: 50, stun: 140, drop: 0.5, fire: { v: 0.16, dmg: 15, range: 180, burst: 3, gap: 220, every: 2600 } },
};

// Weapons, in the order they are earned. `kind` says what firing does:
//   hit    bullets that land at once along the way the player faces, `pellets` of them fanned out;
//          a `pierce` one goes on through everyone in its way, stopped only by walls and crates
//   shell  a projectile that bursts where it lands, hurting everything within `blast`; one with a
//          `fuse` flies over the dead and bursts when its `life` runs out (or at a wall)
//   place  puts something on the tile in front: crates block the way, barrels burst when shot; `flat`
//          ones are walked over and burst when one of the dead steps on them (`step`) or after `fuse` ms
// every: ms between shots; range: how far it reaches (what the computer goes by); ammo: given when
// earned and by an ammo box (Infinity for the pistol). Friendly fire: bullets and blasts hurt everyone.
export const WEAPONS = {
  pistol: { name: msg("Pistol"), kind: "hit", dmg: 22, every: 330, range: 200, ammo: Infinity },
  crate: { name: msg("Crates"), kind: "place", hp: 120, every: 400, ammo: 6 },
  uzi: { name: msg("Uzi"), kind: "hit", dmg: 14, every: 90, range: 210, ammo: 150 },
  shotgun: { name: msg("Shotgun"), kind: "hit", dmg: 18, every: 650, range: 120, pellets: 5, ammo: 40 },
  barrel: { name: msg("Barrels"), kind: "place", hp: 30, every: 400, ammo: 5, blast: 34, blastDmg: 140 },
  grenade: { name: msg("Grenades"), kind: "shell", every: 700, v: 0.14, life: 700, fuse: true, range: 100, blast: 34, blastDmg: 130, ammo: 10 },
  rocket: { name: msg("Rockets"), kind: "shell", dmg: 60, every: 900, v: 0.22, life: 1600, range: 300, blast: 30, blastDmg: 110, ammo: 12 },
  mine: { name: msg("Mines"), kind: "place", hp: 1, every: 400, flat: true, step: true, blast: 30, blastDmg: 150, ammo: 6 },
  railgun: { name: msg("Railgun"), kind: "hit", dmg: 120, every: 1100, range: 320, pierce: true, ammo: 10 },
  charge: { name: msg("Charge packs"), kind: "place", hp: 1, every: 600, flat: true, fuse: 2000, blast: 56, blastDmg: 260, ammo: 3 },
};
export const WEAPON_KEYS = Object.keys(WEAPONS);

// Runs of kills rank a player up: rank n takes a run of RANK_RUN + n kills (a long run climbs several
// at once). Each rank brings the next step: every other one a new weapon, the ones between an upgrade
// to a weapon already in hand, multiplying its stats. The weapons in no step are there from the start.
const RANK_RUN = 4;
export const RANKS = [
  { up: "pistol", every: 0.7 }, { weapon: "uzi" },
  { up: "crate", hp: 2, ammo: 2 }, { weapon: "shotgun" },
  { up: "uzi", dmg: 1.4 }, { weapon: "barrel" },
  { up: "shotgun", dmg: 1.4, range: 1.3 }, { weapon: "grenade" },
  { up: "barrel", blast: 1.4, ammo: 2 }, { weapon: "rocket" },
  { up: "grenade", ammo: 2, blast: 1.3 }, { weapon: "mine" },
  { up: "rocket", every: 0.6 }, { weapon: "railgun" },
  { up: "mine", blastDmg: 1.5, ammo: 2 }, { weapon: "charge" },
  { up: "railgun", every: 0.6, ammo: 2 },
];
export const START = WEAPON_KEYS.filter(k => !RANKS.some(r => r.weapon === k));
// How each upgraded stat reads on screen.
export const UPGRADES = { every: msg("faster"), dmg: msg("harder hitting"), range: msg("longer reach"), hp: msg("sturdier"), ammo: msg("more ammo"), blast: msg("bigger blast"), blastDmg: msg("stronger blast") };
// Weapon k as player p has it, upgrades and all.
export function gun(p, k) {
  const w = { ...WEAPONS[k] };
  for (const r of RANKS.slice(0, p ? p.rank : 0)) if (r.up === k) for (const stat in r) if (stat !== "up") w[stat] *= r[stat];
  return w;
}
// The shotgun's fan: cos and sin of -12, -6, 0, 6 and 12 degrees, written out so every device agrees.
const FAN = [[0.9781476007338057, -0.20791169081775934], [0.9945218953682733, -0.10452846326765347], [1, 0], [0.9945218953682733, 0.10452846326765347], [0.9781476007338057, 0.20791169081775934]];

// Waves: how many of the dead (a share of them devils) and how fast they come in.
const wave = n => ({ count: 6 + n * 4, devils: n < 3 ? 0 : Math.floor((n - 1) / 2), every: Math.max(300, 1100 - n * 80) });

export const MODES = { coop: msg("Together"), versus: msg("Against each other") };
export const FRAGS = [5, 10, 20];
export const LEVELS = [
  { id: "easy", name: "Easy", look: 400, aim: 14 },
  { id: "steady", name: "Steady", look: 200, aim: 8, def: true },
  { id: "sharp", name: "Sharp", look: 100, aim: 5 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

export const MODE_KEYS = Object.keys(MODES);
// The lobby keeps settings as numbers, so the arena and the mode are picked by their place in the list.
export const SETTINGS = [
  { key: "map", label: "Arena", def: 0, options: () => MAPS.map((m, i) => [i, tr(m.name)]), summary: v => tr((MAPS[v] || MAPS[0]).name) },
  { key: "mode", label: "Mode", def: 0, options: () => MODE_KEYS.map((k, i) => [i, tr(MODES[k])]), summary: v => tr(MODES[MODE_KEYS[v]] || MODES.coop) },
  { key: "frags", label: "Fight to", def: 10, options: () => FRAGS.map(n => [n, tx("{n} knockouts", { n })]), summary: n => tx("first to {n}", { n }), hidden: st => MODE_KEYS[st.mode] !== "versus" },
];

const clone = g => JSON.parse(JSON.stringify(g));
export const snap = (t, k = DT) => Math.floor(t / k) * k;
const hypot = (x, y) => Math.sqrt(x * x + y * y);

// A number in 0..1 that every device draws the same from the seed, the time and k.
function draw(seed, t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9) ^ seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- The arena ----------------------------------------------------------------------------------

// The map's grid, cached by id: walls, spawn gaps, start spots and its size.
const grids = new Map();
export function gridOf(id) {
  if (grids.has(id)) return grids.get(id);
  const m = mapOf(id), rows = m.rows, h = rows.length, w = rows[0].length;
  const g = { id: m.id, w, h, W: w * TILE, H: h * TILE, wall: new Uint8Array(w * h), spawns: [], starts: [] };
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (c === "#") g.wall[y * w + x] = 1;
    else if (c === "S") g.spawns.push(centreOf(x, y));
    else if (c === "P") g.starts.push(centreOf(x, y));
  }));
  grids.set(id, g);
  return g;
}
const centreOf = (x, y) => ({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 });
const tileAt = v => Math.floor(v / TILE);

// Whether tile (tx, ty) blocks: an arena wall, a placed crate or barrel, or off the map.
function blocked(s, grid, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) return true;
  return grid.wall[ty * grid.w + tx] === 1 || s.props.some(p => p.tx === tx && p.ty === ty && !WEAPONS[p.k].flat);
}
// Whether a body of radius r at (x, y) overlaps anything that blocks.
function hits(s, grid, x, y, r) {
  for (let ty = tileAt(y - r); ty <= tileAt(y + r - 1e-9); ty++)
    for (let tx = tileAt(x - r); tx <= tileAt(x + r - 1e-9); tx++) if (blocked(s, grid, tx, ty)) return true;
  return false;
}
// Moves body b of radius r by (dx, dy), one axis at a time, so it slides along what it bumps.
function slide(s, grid, b, r, dx, dy) {
  if (dx && !hits(s, grid, b.x + dx, b.y, r)) b.x += dx;
  if (dy && !hits(s, grid, b.x, b.y + dy, r)) b.y += dy;
}

// How many tiles each tile is from the nearest of `bodies` (the living players, for the dead), to walk
// down (a flow field): a breadth-first walk over tiles that don't block, never cutting a wall's corner.
function flowField(s, grid, bodies = s.p.filter(p => p.alive)) {
  const d = new Int16Array(grid.w * grid.h).fill(-1), q = [];
  for (const p of bodies) {
    const i = tileAt(p.y) * grid.w + tileAt(p.x);
    if (d[i] < 0) { d[i] = 0; q.push(i); }
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % grid.w, y = (i - x) / grid.w;
    for (const [dx, dy] of NEIGH) {
      const nx = x + dx, ny = y + dy, j = ny * grid.w + nx;
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h || d[j] >= 0) continue;
      if (blocked(s, grid, nx, ny) || (dx && dy && (blocked(s, grid, x + dx, y) || blocked(s, grid, x, y + dy)))) continue;
      d[j] = d[i] + 1; q.push(j);
    }
  }
  return d;
}
const NEIGH = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// The centre of the neighbouring tile one step down `flow` from (x, y), or null at the bottom or off it.
function downhill(flow, grid, x, y) {
  const tx = tileAt(x), ty = tileAt(y), here = flow[ty * grid.w + tx];
  let to = null, low = here < 0 ? Infinity : here;
  for (const [ox, oy] of NEIGH) {
    const nx = tx + ox, ny = ty + oy;
    if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
    const v = flow[ny * grid.w + nx];
    if (v >= 0 && v < low) { low = v; to = centreOf(nx, ny); }
  }
  return to;
}

// ---- A new game ---------------------------------------------------------------------------------

// Players with `ai` ({level}) are computer seats from the lobby; one player alone in a versus game
// gets a computer to fight.
export function newGame(players, settings, now) {
  const t = snap(now, FLOW_MS), map = (MAPS[settings.map] || MAPS[0]).id, grid = gridOf(map);
  const mode = MODE_KEYS[settings.mode] || "coop";
  const all = players.map(p => ({ ...p }));
  if (mode === "versus" && all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  return {
    map, mode, seed: Math.floor(now) % 2147483647, t,
    frags: FRAGS.includes(+settings.frags) ? +settings.frags : 10,
    players: all,
    robot: all.map(p => !!(p.ai || p.computer)),
    level: all.map(p => levelOf(p.ai && p.ai.level).id),
    p: all.map((_, i) => spawnPlayer(grid, i, t)),
    foes: [], shots: [], props: [], drops: [], fx: [],
    wave: { n: 0, left: 0, nextAt: t + START_MS, every: 0, devils: 0 },
    inputs: [], last: all.map(() => 0), kills: 0, done: false, winners: [],
  };
}

function spawnPlayer(grid, i, t) {
  const at = grid.starts[i % grid.starts.length];
  const ammo = {};
  for (const k of START) ammo[k] = WEAPONS[k].ammo === Infinity ? -1 : WEAPONS[k].ammo;
  return { x: at.x + Math.floor(i / grid.starts.length) * 6, y: at.y, dir: i % 2 ? 4 : 0, hp: HP, alive: true, backAt: 0,
    w: "pistol", ammo, cool: t, d: -1, f: false, combo: 0, comboAt: 0, rank: 0, kills: 0, frags: 0, score: 0, deaths: 0, inv: t + 1500 };
}

// ---- One step -----------------------------------------------------------------------------------

function step(s) {
  const grid = gridOf(s.map), t = s.t;
  if (t % FLOW_MS === 0 || !s._flow) Object.defineProperty(s, "_flow", { value: flowField(s, grid), configurable: true, writable: true });
  while (s.inputs.length && s.inputs[0].at <= t) applyInput(s, s.inputs.shift());
  s.p.forEach((p, i) => { if (s.robot[i] && p.alive) robot(s, grid, i); });
  s.p.forEach((p, i) => movePlayer(s, grid, p, i));
  for (const f of s.foes) moveFoe(s, grid, f);
  separate(s, grid);
  moveShots(s, grid);
  springProps(s, grid);
  spawnWave(s, grid);
  pickUp(s);
  s.p.forEach((p, i) => {
    if (!p.alive && p.backAt && t >= p.backAt) Object.assign(p, { ...spawnPlayer(grid, i, t), ammo: p.ammo, rank: p.rank, kills: p.kills, frags: p.frags, score: p.score, deaths: p.deaths, w: p.w });
    if (p.combo && t - p.comboAt > COMBO_MS) p.combo = 0;
  });
  s.fx = s.fx.filter(e => t - e.at < FX_MS);
  s.drops = s.drops.filter(d => t < d.until);
  s.t += DT;
  checkEnd(s);
}

function applyInput(s, a) {
  const p = s.p[a.s];
  if (!p || s.robot[a.s]) return;
  p.d = a.d; p.f = a.f;
  if (a.w && a.w in p.ammo) p.w = a.w;
}

// Running sets which way a player faces, except while the trigger is held: then they back off or
// sidestep still facing the same way.
function movePlayer(s, grid, p, i) {
  if (!p.alive) return;
  p.hp = Math.min(HP, p.hp + REGEN * DT);
  if (s.t < (p.stunUntil || 0)) return;
  if (p.d >= 0) {
    if (!p.f) p.dir = p.d;
    const [ux, uy] = DIRS[p.d];
    slide(s, grid, p, PR, ux * RUN_V * DT, uy * RUN_V * DT);
  }
  if (p.f && s.t >= p.cool) fire(s, grid, p, i);
}

function fire(s, grid, p, i) {
  const k = p.w, w = gun(p, k), left = p.ammo[k];
  if (left === 0 || left === undefined) return;
  const [ux, uy] = DIRS[p.dir];
  if (w.kind === "place") {
    const tx = tileAt(p.x + ux * TILE), ty = tileAt(p.y + uy * TILE);
    if (blocked(s, grid, tx, ty) || s.props.some(q => q.tx === tx && q.ty === ty)) return;
    if (!w.flat && [...s.p, ...s.foes].some(b => (b.alive !== false) && tileAt(b.x) === tx && tileAt(b.y) === ty)) return;
    s.props.push({ k, tx, ty, hp: w.hp, o: i, ...(w.fuse ? { at: s.t + w.fuse } : {}) });
  } else if (w.kind === "shell") {
    s.shots.push({ k, x: p.x, y: p.y - 4, vx: ux * w.v, vy: uy * w.v, o: i, life: w.life });
  } else {
    for (const [c, sn] of w.pellets ? FAN : [FAN[2]]) bullet(s, grid, p, i, ux * c - uy * sn, uy * c + ux * sn, w);
  }
  if (left > 0) p.ammo[k] = left - 1;
  p.cool = s.t + w.every;
}

// A bullet from player p along (ux, uy): the first foe, player (friend or not), crate or wall in its
// way within range takes it; a piercing one goes on through foes and players. Walked in small steps,
// which is plenty at these sizes.
function bullet(s, grid, p, i, ux, uy, w) {
  let x = p.x, y = p.y;
  const foes = new Set(), players = new Set();
  for (let d = 0; d < w.range; d += 3) {
    x = p.x + ux * d; y = p.y + uy * d;
    const tx = tileAt(x), ty = tileAt(y);
    if (blocked(s, grid, tx, ty)) {
      const prop = s.props.find(q => q.tx === tx && q.ty === ty && !WEAPONS[q.k].flat);
      if (prop) hurtProp(s, grid, prop, w.dmg, i);
      break;
    }
    const f = s.foes.find(f => f.hp > 0 && !foes.has(f) && hypot(f.x - x, f.y - y) < FR + 1);
    const j = s.p.findIndex((q, k) => k !== i && q.alive && !players.has(k) && hypot(q.x - x, q.y - y) < PR + 1);
    if (f) foes.add(f); else if (j >= 0) players.add(j);
    if ((f || j >= 0) && !w.pierce) break;
  }
  s.fx.push({ k: "shot", at: s.t, seat: i, x: p.x, y: p.y, x2: x, y2: y, w: p.w });
  for (const f of foes) hurtFoe(s, f, w.dmg, i);
  for (const j of players) hurtPlayer(s, j, w.dmg, i);
}

function hurtFoe(s, f, dmg, by) {
  if (f.hp <= 0) return;
  f.hp -= dmg;
  if (f.hp > 0) { f.stunUntil = s.t + FOES[f.k].stun; return; }
  s.kills++;
  s.fx.push({ k: "die", at: s.t, x: f.x, y: f.y, foe: f.k });
  // A drop now and then, more often from devils, mostly ammo; always ammo, and more often, when the
  // killer has nothing left to fire but the pistol.
  const p = s.p[by], dry = p && dryGuns(p), r = draw(s.seed, s.t, f.id);
  if (r < FOES[f.k].drop || (dry && r < DRY_DROP))
    s.drops.push({ k: dry || draw(s.seed, s.t, f.id + 7) < AMMO_SHARE ? "ammo" : "health", x: f.x, y: f.y, until: s.t + DROP_MS });
  if (!p) return;
  p.kills++;
  scored(s, by, FOES[f.k].pts);
}

// Player `by` knocked someone out: the run goes on, points multiplied by it, and a long enough run
// ranks them up.
function scored(s, by, pts) {
  const p = s.p[by];
  p.combo = s.t - p.comboAt <= COMBO_MS ? p.combo + 1 : 1;
  p.comboAt = s.t;
  p.score += pts * Math.min(p.combo, 10);
  while (p.rank < RANKS.length && p.combo >= RANK_RUN + p.rank + 1) {
    const r = RANKS[p.rank++];
    if (r.weapon) p.ammo[r.weapon] = gun(p, r.weapon).ammo;
    s.fx.push({ k: "earn", at: s.t, rank: p.rank, w: r.weapon || r.up, up: !r.weapon, seat: by, x: p.x, y: p.y });
  }
}

// Whether player p has earned guns but none of them has a shot left.
function dryGuns(p) {
  const guns = WEAPON_KEYS.filter(k => !START.includes(k) && WEAPONS[k].kind !== "place" && k in p.ammo);
  return guns.length > 0 && guns.every(k => p.ammo[k] === 0);
}

function hurtPlayer(s, i, dmg, by = -1) {
  const p = s.p[i];
  if (!p.alive || s.t < p.inv) return;
  p.hp -= dmg;
  p.stunUntil = s.t + STUN_MS;
  s.fx.push({ k: "hurt", at: s.t, seat: i, x: p.x, y: p.y });
  if (p.hp > 0) return;
  p.alive = false; p.hp = 0; p.deaths++; p.f = false;
  // The fallen come back after a while: together, if anyone is still standing; fighting, sooner.
  p.backAt = s.t + (s.mode === "coop" ? RESPAWN_MS : RESPAWN_MS / 2);
  // Knocking out a friend earns nothing.
  if (by >= 0 && by !== i && s.mode === "versus") { s.p[by].frags++; scored(s, by, 100); }
  s.fx.push({ k: "fall", at: s.t, seat: i, x: p.x, y: p.y });
}

function hurtProp(s, grid, q, dmg, by) {
  q.hp -= dmg;
  if (q.hp > 0) return;
  s.props.splice(s.props.indexOf(q), 1);
  const w = gun(s.p[q.o], q.k);
  if (w.blast) burst(s, grid, q.tx * TILE + TILE / 2, q.ty * TILE + TILE / 2, w, by);
}

// Mines go off when one of the dead (or, fighting, someone else) steps on them; charge packs when
// their time is up.
function springProps(s, grid) {
  for (const q of [...s.props]) {
    const w = WEAPONS[q.k], x = q.tx * TILE + TILE / 2, y = q.ty * TILE + TILE / 2;
    const on = b => hypot(b.x - x, b.y - y) < TILE / 2 + FR;
    const go = (w.fuse && s.t >= q.at) || (w.step && (s.foes.some(f => f.hp > 0 && on(f)) || (s.mode === "versus" && s.p.some((p, j) => j !== q.o && p.alive && on(p)))));
    if (go && s.props.includes(q)) hurtProp(s, grid, q, q.hp, q.o);
  }
}

// An explosion at (x, y): everything within `blast` takes blastDmg (less further out), and barrels go up too.
function burst(s, grid, x, y, w, by) {
  s.fx.push({ k: "boom", at: s.t, x, y, r: w.blast });
  const near = (bx, by2) => { const d = hypot(bx - x, by2 - y); return d < w.blast ? w.blastDmg * (1 - d / w.blast / 2) : 0; };
  for (const f of s.foes) { const dmg = near(f.x, f.y); if (dmg) hurtFoe(s, f, dmg, by); }
  s.p.forEach((p, i) => { const dmg = near(p.x, p.y); if (dmg) hurtPlayer(s, i, dmg / 2, by); });
  for (const q of [...s.props]) { const dmg = near(q.tx * TILE + TILE / 2, q.ty * TILE + TILE / 2); if (dmg && s.props.includes(q)) hurtProp(s, grid, q, dmg, by); }
  s.foes = s.foes.filter(f => f.hp > 0);
}

// The dead walk down the flow field towards the nearest player, straight at them once close, and hit
// them up close; devils also throw fireballs at a player in their line of sight.
function moveFoe(s, grid, f) {
  if (f.hp <= 0 || s.t < (f.stunUntil || 0)) return;
  const kind = FOES[f.k], fb = kind.fire;
  let target = null, best = Infinity;
  for (const [i, p] of s.p.entries()) if (p.alive) { const d = hypot(p.x - f.x, p.y - f.y); if (d < best) { best = d; target = i; } }
  if (target === null) return;
  const p = s.p[target];
  // Throwing, a devil stands still until the whole burst is out.
  if (f.cast) {
    if (s.t >= f.castAt) {
      s.shots.push({ k: "fire", x: f.x, y: f.y - 6, vx: (p.x - f.x) / best * fb.v, vy: (p.y - f.y) / best * fb.v, o: -1, life: 2000 });
      f.left = p.x < f.x;
      f.cast--; f.castAt = s.t + fb.gap;
      if (!f.cast) f.fireAt = s.t + fb.every;
    }
    return;
  }
  let dx, dy;
  if (best < TILE * 1.5) { dx = p.x - f.x; dy = p.y - f.y; }
  else {
    const to = downhill(s._flow, grid, f.x, f.y) || p;
    dx = to.x - f.x; dy = to.y - f.y;
  }
  const d = hypot(dx, dy);
  if (d > 1e-9 && best > PR + FR) {
    slide(s, grid, f, FR, dx / d * kind.v * DT, dy / d * kind.v * DT);
    f.left = dx < 0;
  }
  if (best < PR + FR + 3 && s.t >= f.cool) { hurtPlayer(s, target, kind.dmg); f.cool = s.t + kind.every; }
  if (fb && best < fb.range && s.t >= (f.fireAt || 0) && clear(s, grid, f, p)) { f.cast = fb.burst; f.castAt = s.t + fb.gap; }
}

// Whether nothing blocks the straight line from a to b.
function clear(s, grid, a, b) {
  const d = hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 6);
  for (let k = 1; k < n; k++) if (blocked(s, grid, tileAt(a.x + (b.x - a.x) * k / n), tileAt(a.y + (b.y - a.y) * k / n))) return false;
  return true;
}

// The dead push each other apart so a crowd spreads out instead of stacking.
function separate(s, grid) {
  const fs = s.foes;
  for (let a = 0; a < fs.length; a++) for (let b = a + 1; b < fs.length; b++) {
    const A = fs[a], B = fs[b], dx = B.x - A.x, dy = B.y - A.y, d = hypot(dx, dy);
    if (d >= FR * 2 || d < 1e-9) continue;
    const push = (FR * 2 - d) / 2, nx = dx / d * push, ny = dy / d * push;
    slide(s, grid, A, FR, -nx, -ny); slide(s, grid, B, FR, nx, ny);
  }
}

function moveShots(s, grid) {
  const keep = [];
  for (const b of s.shots) {
    b.x += b.vx * DT; b.y += b.vy * DT; b.life -= DT;
    const tx = tileAt(b.x), ty = tileAt(b.y);
    let gone = b.life <= 0;
    if (b.k === "fire") {
      const i = s.p.findIndex(p => p.alive && hypot(p.x - b.x, p.y - 6 - b.y) < PR + 2);
      if (i >= 0) { hurtPlayer(s, i, FOES.devil.fire.dmg); gone = true; }
      else if (blocked(s, grid, tx, ty)) { const q = s.props.find(q => q.tx === tx && q.ty === ty); if (q) hurtProp(s, grid, q, FOES.devil.fire.dmg, -1); gone = true; }
    } else {
      // A rocket bursts on the first body it meets, friend or not; a grenade flies on over them.
      const w = gun(s.p[b.o], b.k), f = !w.fuse && s.foes.find(f => f.hp > 0 && hypot(f.x - b.x, f.y - 5 - b.y) < FR + 2);
      const someone = !w.fuse && s.p.some((p, i) => i !== b.o && p.alive && hypot(p.x - b.x, p.y - 6 - b.y) < PR + 2);
      if (f || someone || blocked(s, grid, tx, ty) || gone) {
        if (f) hurtFoe(s, f, w.dmg, b.o);
        burst(s, grid, b.x, b.y, w, b.o);
        gone = true;
      }
    }
    if (!gone) keep.push(b);
  }
  s.shots = keep;
  s.foes = s.foes.filter(f => f.hp > 0);
}

// Between waves a pause, then the next one walks in through the gaps, one every `every` ms.
function spawnWave(s, grid) {
  const w = s.wave;
  if (s.t < w.nextAt) return;
  if (!w.left) {
    if (s.foes.length) return;
    w.n++;
    const spec = wave(w.n);
    Object.assign(w, { left: spec.count, devils: spec.devils, every: spec.every, nextAt: s.t + (w.n === 1 ? 0 : WAVE_GAP) });
    s.fx.push({ k: "wave", at: w.nextAt, n: w.n });
    return;
  }
  const at = grid.spawns[Math.floor(draw(s.seed, s.t, 1) * grid.spawns.length)];
  if (s.foes.some(f => hypot(f.x - at.x, f.y - at.y) < FR * 2)) return;
  const devil = w.devils > 0 && draw(s.seed, s.t, 2) * w.left < w.devils;
  if (devil) w.devils--;
  const k = devil ? "devil" : "zombie", id = (s.nextId = (s.nextId || 0) + 1);
  s.foes.push({ k, id, x: at.x, y: at.y, hp: FOES[k].hp + w.n * (devil ? 20 : 6), cool: 0 });
  w.left--;
  w.nextAt = s.t + w.every;
}

function pickUp(s) {
  for (const p of s.p) if (p.alive) for (const d of [...s.drops]) {
    if (hypot(p.x - d.x, p.y - d.y) > PR + 6) continue;
    if (d.k === "health") { if (p.hp >= HP) continue; p.hp = Math.min(HP, p.hp + 40); }
    else for (const k in p.ammo) if (p.ammo[k] >= 0) p.ammo[k] += Math.ceil(gun(p, k).ammo / 2);
    s.drops.splice(s.drops.indexOf(d), 1);
    s.fx.push({ k: "pick", at: s.t, x: d.x, y: d.y, item: d.k });
  }
}

// Together, the game ends when everyone is down at once; fighting, when someone has knocked the
// others out `frags` times.
function checkEnd(s) {
  if (s.mode === "coop") {
    if (s.p.every(p => !p.alive)) { s.done = true; s.winners = []; }
  } else {
    const top = s.p.findIndex(p => p.frags >= s.frags);
    if (top >= 0) { s.done = true; s.winners = [top]; }
  }
}

// ---- Computer players ---------------------------------------------------------------------------

// Which of the eight ways points closest to (dx, dy), without trigonometry.
export function dirOf(dx, dy) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ay < ax * 0.4142) return dx >= 0 ? 0 : 4;
  if (ax < ay * 0.4142) return dy >= 0 ? 2 : 6;
  return dx >= 0 ? (dy >= 0 ? 1 : 7) : (dy >= 0 ? 3 : 5);
}

// A computer player looks round every `look` ms: it turns to the nearest of the dead (or, fighting, the
// nearest player) it can see and fires when they're lined up, backing off from anything too close
// and otherwise hunting the other players (fighting) or heading for a drop.
function robot(s, grid, i) {
  const p = s.p[i], lv = levelOf(s.level[i]);
  if (s.t < (p.lookAt || 0)) return;
  p.lookAt = s.t + lv.look;
  const targets = [...s.foes, ...(s.mode === "versus" ? s.p.filter((q, j) => j !== i && q.alive) : [])];
  let near = null, best = Infinity;
  // Fighting, the other players count as nearer than they are: they're the ones to beat.
  for (const f of targets) { const d = hypot(f.x - p.x, f.y - p.y) * ("alive" in f ? 0.5 : 1); if (d < best && clear(s, grid, p, f)) { best = d; near = f; } }
  if (near) best = hypot(near.x - p.x, near.y - p.y);
  // The best gun it has ammo for, crates and barrels aside, and nothing that bursts too close to it.
  const guns = WEAPON_KEYS.filter(k => WEAPONS[k].kind !== "place" && p.ammo[k] && (!WEAPONS[k].blast || best > WEAPONS[k].blast * 1.5));
  p.w = guns[guns.length - 1] || "pistol";
  if (!near) {
    // Nobody in sight: fighting, it goes looking for the others round the walls; otherwise it fetches
    // a drop or holds its ground.
    const rivals = s.mode === "versus" ? s.p.filter((q, j) => j !== i && q.alive) : [];
    const to = rivals.length ? downhill(flowField(s, grid, rivals), grid, p.x, p.y) : s.drops[0];
    p.d = to ? dirOf(to.x - p.x, to.y - p.y) : -1; p.f = false;
    return;
  }
  const dx = near.x - p.x, dy = near.y - p.y, want = dirOf(dx, dy), [ux, uy] = DIRS[want];
  // Turning takes one step's run that way, then it looks again at once.
  if (p.dir !== want) { p.f = false; p.d = want; p.lookAt = s.t + DT; return; }
  // Facing them, it holds the trigger (so it keeps facing) and backs off from anything close, else
  // sidesteps to line them up, else closes in from afar.
  const side = dy * ux - dx * uy;            // how far off the line it fires along, and to which side
  // It holds fire while a friend stands in the way.
  const friendInWay = s.mode === "coop" && s.p.some((q, j) => j !== i && q.alive && (q.x - p.x) * ux + (q.y - p.y) * uy > 0
    && (q.x - p.x) * ux + (q.y - p.y) * uy < best && Math.abs((q.y - p.y) * ux - (q.x - p.x) * uy) < PR + 3);
  p.f = best < WEAPONS[p.w].range && !friendInWay;
  p.d = best < TILE * 3 ? (want + 4) % 8 : Math.abs(side) > lv.aim ? (want + (side > 0 ? 2 : 6)) % 8 : best > TILE * 8 ? want : -1;
}

// ---- Running the arena on -----------------------------------------------------------------------

// Runs s (changed in place) on to time `to`, or until the game ends.
export function stepTo(s, to) {
  while (s.t + DT <= to && !s.done) step(s);
  return s;
}
// The arena at time `to`, with `extra` control changes (ones the host's state doesn't have yet) mixed in.
export function advance(g, to, extra = []) {
  const s = clone(g);
  for (const a of extra) if (lacks(g, a)) s.inputs.push({ ...a, at: Math.max(a.at, s.t) });
  if (extra.length) s.inputs.sort(byTime);
  return stepTo(s, to);
}
// Whether the host has yet to take control change `a`. (States from before g.last only show the queue.)
export const lacks = (g, a) => g.last ? a.id > g.last[a.s] : a.at >= g.t && !g.inputs.some(b => b.s === a.s && b.id === a.id);
const byTime = (a, b) => a.at - b.at || a.s - b.s || a.id - b.id;

// Actions:
//   {t: "in", at, id, d, f, w}  that seat's controls from time `at`: run way d (-1 stands), trigger f
//                               held, weapon w; id counts up per seat. Sent twice, it counts once
//   {t: "robot"}                the computer takes that seat over
//   {t: "sync"}                 run the arena on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "sync") { const to = snap(now, FLOW_MS); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (a.t !== "in" || g.robot[seat] || !Number.isInteger(a.id) || !Number.isFinite(a.at)) return null;
  if (!(Number.isInteger(a.d) && a.d >= -1 && a.d < 8) || typeof a.f !== "boolean" || (a.w != null && !Object.hasOwn(WEAPONS, a.w))) return null;
  if (g.inputs.length >= MAX_INPUTS || (g.last && a.id <= g.last[seat])) return null;
  const mine = g.inputs.filter(b => b.s === seat);
  if (mine.some(b => b.id >= a.id)) return null;
  // Too late or too early it moves to the nearest time that's open, and never before the seat's last one.
  const at = Math.max(Math.min(snap(a.at), snap(now + EARLY)), snap(now - LATE), g.t, ...mine.map(b => b.at));
  const s = clone(g);
  if (s.last) s.last[seat] = a.id;
  s.inputs.push({ s: seat, id: a.id, at, d: a.d, f: a.f, w: a.w || null });
  s.inputs.sort(byTime);
  return s;
}

// The host folds the simulation in every couple of seconds, FOLD_LAG behind its clock.
export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG, FLOW_MS);
  if (to - g.t < FOLD_EVERY) return null;
  return advance(g, to);
}

function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now - FOLD_LAG, FLOW_MS)));
  s.robot[seat] = true;
  s.inputs = s.inputs.filter(a => a.s !== seat);
  if (s.level) s.level[seat] = levelOf().id;
  return s;
}

// A player who leaves hands their place to the computer, who keeps fighting for the others.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
