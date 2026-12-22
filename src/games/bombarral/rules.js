// Bombarral's rules: a battle in a small walled grid. Players lay bombs that burst in a cross, break
// blocks for the power-ups inside, and the last one standing takes the round.
//
// Networking: like Mortágua's arena, the grid is simulated in fixed steps of DT ms from the state's
// time g.t, and what players do is a queue of control changes (g.inputs: which way they walk, a bomb
// laid), each stamped with the host's time it happened. An action only adds to the queue; the host
// folds the simulation in every couple of seconds (tick), always FOLD_LAG behind its clock, and every
// device runs on from the folded state with the changes it has, its own at once (view.js). That suits
// this game better than Air Hockey's live channel, where each device vouches for its own mallet: here
// everyone's place decides what a bomb does (who blocks a kick, who dies first), so all of it has to
// come out of the one state, and sending only changes of direction is little traffic for any number
// of players. A blast a late change would have dodged is worked out again when the change arrives.
//
// Positions are whole numbers (a cell is CELL across), as are speeds in units per step, so every device
// gets the same answer; randomness is drawn from the seed and the time. Times are in ms.
//
// The pace follows the 1980s console original (16-pixel cells, 60 frames a second): a walk of 3/4
// pixel a frame, a fuse of 160 frames, and flames for about 36.
import { MAPS } from "./maps.js";
import { scope } from "../../i18n.js";

const { t: tx, tr, msg } = scope("bombarral");

export const DT = 20, CELL = 1600, GW = 13, GH = 11;
export const FUSE_MS = 2660, FLAME_MS = 600;
const WALK_V = 90, SPEED_V = 10;               // units a step: 45 of the original's pixels a second, and more per speed-up
const KICK_V = 200;                            // how fast a kicked bomb slides
const CORNER = CELL * 0.2;                     // this far past a pillar's middle, turning towards it slides round its corner
const WANT_MS = 160;                           // a bomb asked for a moment early is laid as soon as it can be
export const START_MS = 2000, OVER_MS = 2600;  // before a round starts, and after it's decided
export const DROP_MS = 220, SHADOW_MS = 1100;  // sudden death: ms between falling blocks, and how long their shadow shows first
const FOLD_LAG = 1000, FOLD_EVERY = 2000;
const EARLY = 500, LATE = FOLD_LAG - 100;      // how far a control change's time may be from the host's clock
const MAX_INPUTS = 400;

// The four ways to walk, clockwise from east (y grows downwards).
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
// What a cell holds: nothing, a pillar (or a block fallen in sudden death), a block to break, or one
// breaking (it blocks until the flames are gone, then shows what it hid).
export const FREE = 0, STONE = 1, SOFT = 2, BREAKING = 3;

// Power-ups: each adds 1 to a player's `stat`, up to `max`; `weight` is how often it turns up. A new
// one is an entry here, its picture in art.js and, for a new stat, where it starts in BASE.
export const POWERS = {
  bomb: { name: msg("Extra bomb"), stat: "bombs", max: 8, weight: 4 },
  flame: { name: msg("Longer flame"), stat: "range", max: 8, weight: 4 },
  speed: { name: msg("Speed"), stat: "speed", max: 5, weight: 3 },
  kick: { name: msg("Kick"), stat: "kick", max: 1, weight: 1.5 },
};
export const POWER_KEYS = Object.keys(POWERS);
export const BASE = { bombs: 1, range: 2, speed: 0, kick: 0 };

// Where players start, in seat order: opposite corners first, then the middles of the long sides. The
// game seats as many as there are places.
export const SPAWNS = [[0, 0], [12, 10], [12, 0], [0, 10], [6, 0], [6, 10]];

// The computer's levels, weakest first.
//   look     how often (ms) it looks round again: how late it reacts
//   margin   ms it keeps between itself and a blast
//   idle     how often it dawdles instead of doing something
//   hunt     how much it wants to be near the others and bomb them
//   chains   sees that one bomb sets off another
//   trap     looks for bombs that leave someone no way out
//   wary     how far (cells) it goes out of its way to not stand in a dead end itself
export const LEVELS = [
  { id: "easy", name: "Easy", look: 420, margin: 60, idle: 0.5, hunt: 0.2, chains: false, trap: false, wary: 0 },
  { id: "medium", name: "Medium", look: 260, margin: 80, idle: 0.25, hunt: 0.5, chains: true, trap: false, wary: 0, def: true },
  { id: "hard", name: "Hard", look: 100, margin: 140, idle: 0, hunt: 1, chains: true, trap: true, wary: 2 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

export const ROUNDS = [1, 2, 3, 5], SECS = [60, 90, 120, 180];
// The lobby keeps settings as numbers, so the arena is picked by its place in the list.
export const SETTINGS = [
  { key: "map", label: "Arena", def: 0, options: () => MAPS.map((m, i) => [i, tr(m.name)]), summary: v => tr((MAPS[v] || MAPS[0]).name) },
  { key: "rounds", label: "Rounds to win", def: 3, options: () => ROUNDS.map(n => [n, String(n)]), summary: n => tx("first to {n}", { n }) },
  { key: "secs", label: "Round length", def: 120, options: () => SECS.map(n => [n, tx("{n} min", { n: n / 60 })]), summary: v => tx("{n} min rounds", { n: v / 60 }) },
];

const clone = g => JSON.parse(JSON.stringify(g));
export const snap = t => Math.floor(t / DT) * DT;

// A number in 0..1 that every device draws the same from the seed, the time and k.
function draw(seed, t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9) ^ seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- The grid -----------------------------------------------------------------------------------

// Cells are numbered row by row.
const inside = (x, y) => x >= 0 && y >= 0 && x < GW && y < GH;
const coord = v => Math.floor(v / CELL);
export const centre = n => n * CELL + CELL / 2;
export const cellOf = b => coord(b.y) * GW + coord(b.x);
// The cell next to c in direction d, or -1 off the grid.
function beside(c, d) {
  const x = c % GW + DIRS[d][0], y = Math.floor(c / GW) + DIRS[d][1];
  return inside(x, y) ? y * GW + x : -1;
}
const isPillar = c => c % GW % 2 === 1 && Math.floor(c / GW) % 2 === 1;

// The order blocks fall in: round the rim and on inwards, pillars left out.
export const SPIRAL = (() => {
  const out = [], seen = new Set();
  let c = 0, d = 0;
  while (seen.size < GW * GH) {
    seen.add(c);
    if (!isPillar(c)) out.push(c);
    let n = beside(c, d);
    if (n < 0 || seen.has(n)) { d = (d + 1) % 4; n = beside(c, d); }
    c = n;
  }
  return out;
})();

// A bomb holds the cell it's in and, sliding, the one it's sliding into (`to`).
const bombAt = (s, c) => s.bombs.find(b => b.to === c || cellOf(b) === c);
const open = (s, c) => c >= 0 && s.cells[c] === FREE && !bombAt(s, c);

// The cells a bomb at c reaches with flames `range` long: stopped by stone, ending in the first block to
// break. Each is {c, d (the way it points, -1 in the middle), end}.
export function blast(cells, c, range) {
  const out = [{ c, d: -1, end: false }];
  for (let d = 0; d < 4; d++) {
    for (let k = 1, n = beside(c, d); k <= range && n >= 0 && cells[n] !== STONE; k++, n = beside(n, d)) {
      const last = k === range || cells[n] !== FREE;
      out.push({ c: n, d, end: last });
      if (last) break;
    }
  }
  return out;
}

// ---- A new game ---------------------------------------------------------------------------------

// Players with `ai` ({level}) are computer seats from the lobby; one player alone gets a computer too.
export function newGame(players, settings, now) {
  const all = players.slice(0, SPAWNS.length).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const s = {
    map: (MAPS[settings.map] || MAPS[0]).id, seed: Math.floor(now) % 2147483647, t: snap(now),
    rounds: ROUNDS.includes(+settings.rounds) ? +settings.rounds : 3,
    secs: SECS.includes(+settings.secs) ? +settings.secs : 120,
    players: all,
    robot: all.map(p => !!(p.ai || p.computer)),
    level: all.map(p => levelOf(p.ai && p.ai.level).id),
    wins: all.map(() => 0), round: 0, p: all.map(() => ({ d: -1, e: -1, id: 0 })),
    inputs: [], done: false, winner: -1,
  };
  startRound(s);
  return s;
}

export const mapOf = id => MAPS.find(m => m.id === id) || MAPS[0];

// Deals the next round: fresh blocks, everyone at a corner (moving round one each round) with nothing.
// What a player is holding down carries over.
function startRound(s) {
  const map = mapOf(s.map), n = s.p.length, clear = new Set();
  s.round++;
  s.goAt = s.t + START_MS;
  s.suddenAt = s.goAt + s.secs * 1000;
  s.fallen = 0;                                // how many blocks of SPIRAL have fallen
  s.overAt = 0; s.won = -1;                    // when the round makes way for the next, and who took it (-1 a draw)
  s.bombs = []; s.flames = []; s.items = []; s.breaking = [];
  s.p = s.p.map((p, i) => {
    const [x, y] = SPAWNS[(i + s.round - 1) % n], c = y * GW + x;
    clear.add(c);
    for (let d = 0; d < 4; d++) clear.add(beside(c, d));
    return { x: centre(x), y: centre(y), face: 1, alive: true, deadAt: 0, ...BASE, d: s.robot[i] ? -1 : p.d, e: s.robot[i] ? -1 : p.e, id: p.id, want: 0 };
  });
  const from = s.seed + s.round * 7919, total = POWER_KEYS.reduce((a, k) => a + POWERS[k].weight, 0);
  s.hidden = {};                               // cell -> the power-up under its block
  s.cells = Array.from({ length: GW * GH }, (_, c) => {
    if (isPillar(c)) return STONE;
    if (clear.has(c) || draw(from, c, 1) >= map.soft) return FREE;
    if (draw(from, c, 2) < map.loot) {
      let r = draw(from, c, 3) * total;
      s.hidden[c] = POWER_KEYS.find(k => (r -= POWERS[k].weight) < 0) || POWER_KEYS[0];
    }
    return SOFT;
  });
}

// ---- One step -----------------------------------------------------------------------------------

function step(s) {
  while (s.inputs.length && s.inputs[0].at <= s.t) applyInput(s, s.inputs.shift());
  if (s.t >= s.goAt) {
    s.p.forEach((p, i) => { if (p.alive) { if (s.robot[i]) robot(s, i); walk(s, p); layBomb(s, p, i); } });
    for (const b of s.bombs) slideBomb(s, b);
    burnOut(s);
    explode(s);
    if (!s.overAt) { burnPlayers(s); fall(s); }
    pickUp(s);
    if (!s.overAt) checkRound(s);
    else if (s.t >= s.overAt) {
      const top = s.wins.findIndex(w => w >= s.rounds);
      if (top >= 0) { s.done = true; s.winner = top; } else startRound(s);
    }
  }
  s.t += DT;
}

function applyInput(s, a) {
  const p = s.p[a.s];
  if (s.robot[a.s]) return;
  p.d = a.d; p.e = a.e; p.id = a.id;
  if (a.b && s.t >= s.goAt) p.want = s.t + WANT_MS;
}

export const speedOf = p => WALK_V + SPEED_V * p.speed;

// Walks a player one step the way they hold, or, when that's blocked, the other way they hold (`e`), so
// holding both takes the next corner.
function walk(s, p) {
  if (p.d < 0) return;
  if (go(s, p, p.d)) p.face = p.d;
  else if (p.e >= 0 && go(s, p, p.e)) p.face = p.e;
  else p.face = p.d;
}

// Moves p one step in direction d; false if it can't. Players keep to the lines between cell centres:
// one standing between two cells first slides onto the line it wants to take, to the nearer cell if
// that leads on, else round the corner to the other one.
function go(s, p, d) {
  const [dx, dy] = DIRS[d], along = dx ? "x" : "y", across = dx ? "y" : "x", way = dx + dy, x0 = p.x, y0 = p.y;
  const leads = c => { const n = beside(c, d); return open(s, n) || (p.kick > 0 && n >= 0 && !!bombAt(s, n)); };
  let v = speedOf(p);
  const off = p[across] - centre(coord(p[across]));
  if (off) {
    const c = cellOf(p), side = Math.sign(off), next = beside(c, dx ? (side > 0 ? 1 : 3) : (side > 0 ? 0 : 2));
    let to = 0;
    if (!leads(c)) {
      if (Math.abs(off) < CORNER || !open(s, next) || !leads(next)) return false;
      to = side * CELL;
    }
    const m = Math.min(Math.abs(to - off), v);
    p[across] += Math.sign(to - off) * m;
    v -= m;
  }
  if (v > 0) {
    let past = (p[along] - centre(coord(p[along]))) * way;     // how far past the cell's centre
    if (past < 0) { const m = Math.min(-past, v); p[along] += way * m; past += m; v -= m; }
    if (v > 0) {
      const n = beside(cellOf(p), d), b = n >= 0 && bombAt(s, n);
      if (open(s, n)) p[along] += way * v;
      else if (b && p.kick && past === 0 && b.d < 0 && canSlide(s, b, d)) b.d = d;
    }
  }
  return p.x !== x0 || p.y !== y0;
}

function layBomb(s, p, i) {
  if (s.t >= p.want || s.overAt) return;
  const c = cellOf(p);
  if (bombAt(s, c) || s.cells[c] !== FREE || s.bombs.filter(b => b.o === i).length >= p.bombs) return;
  // The bomb holds its cell against anyone coming in; whoever stands there can still walk off.
  s.bombs.push({ x: centre(c % GW), y: centre(Math.floor(c / GW)), to: c, d: -1, o: i, r: p.range, at: s.t + FUSE_MS });
  p.want = 0;
}

const canSlide = (s, b, d) => { const n = beside(b.to, d); return open(s, n) && !s.p.some(p => p.alive && cellOf(p) === n); };
// A kicked bomb slides from cell to cell until something is in the way.
function slideBomb(s, b) {
  if (b.d < 0) return;
  const [dx, dy] = DIRS[b.d], tx = centre(b.to % GW), ty = centre(Math.floor(b.to / GW));
  let left = Math.abs(tx - b.x) + Math.abs(ty - b.y), v = KICK_V;
  if (left <= v) {
    b.x = tx; b.y = ty; v -= left;
    if (!canSlide(s, b, b.d)) { b.d = -1; return; }
    b.to = beside(b.to, b.d);
  }
  b.x += dx * v; b.y += dy * v;
}

// Flames die down; blocks they broke are gone and show what they hid.
function burnOut(s) {
  s.flames = s.flames.filter(f => f.until > s.t);
  s.breaking = s.breaking.filter(b => {
    if (b.until > s.t) return true;
    if (s.cells[b.c] === BREAKING) {
      s.cells[b.c] = FREE;
      if (s.hidden[b.c]) s.items.push({ c: b.c, k: s.hidden[b.c] });
    }
    delete s.hidden[b.c];
    return false;
  });
}

// Bombs go off when their fuse is out or flames touch them, setting off others in the same step. All of
// them burst against the blocks as they stood, so two blasts can end in the same one.
function explode(s) {
  const lit = b => b.at <= s.t || s.flames.some(f => f.c === cellOf(b)), broken = new Set();
  for (let b; (b = s.bombs.find(lit));) {
    s.bombs.splice(s.bombs.indexOf(b), 1);
    for (const f of blast(s.cells, cellOf(b), b.r)) {
      s.flames.push({ ...f, until: s.t + FLAME_MS });
      if (s.cells[f.c] === SOFT) broken.add(f.c);
      s.items = s.items.filter(it => it.c !== f.c);
    }
  }
  for (const c of broken) { s.cells[c] = BREAKING; s.breaking.push({ c, until: s.t + FLAME_MS }); }
}

function die(s, p) { p.alive = false; p.deadAt = s.t; p.want = 0; }
function burnPlayers(s) {
  for (const p of s.p) if (p.alive && s.flames.some(f => f.c === cellOf(p))) die(s, p);
}

// Sudden death: once time is up, blocks fall one after another and crush whatever is under them.
export const fallAt = (s, k) => s.suddenAt + k * DROP_MS;
function fall(s) {
  while (s.fallen < SPIRAL.length && fallAt(s, s.fallen) <= s.t) {
    const c = SPIRAL[s.fallen++];
    s.cells[c] = STONE;
    delete s.hidden[c];
    s.items = s.items.filter(it => it.c !== c);
    s.bombs = s.bombs.filter(b => b.to !== c && cellOf(b) !== c);
    for (const p of s.p) if (p.alive && cellOf(p) === c) die(s, p);
  }
}

function pickUp(s) {
  for (const p of s.p) {
    const it = p.alive && s.items.find(q => q.c === cellOf(p));
    if (!it) continue;
    const w = POWERS[it.k];
    p[w.stat] = Math.min(w.max, p[w.stat] + 1);
    s.items.splice(s.items.indexOf(it), 1);
  }
}

// The last one standing takes the round; if the last ones fell in the same step nobody does.
function checkRound(s) {
  const up = s.p.flatMap((p, i) => p.alive ? [i] : []);
  if (up.length > 1) return;
  s.won = up.length ? up[0] : -1;
  if (s.won >= 0) s.wins[s.won]++;
  s.overAt = s.t + OVER_MS;
}

// ---- Computer players ---------------------------------------------------------------------------
//
// A computer thinks every `look` ms: it works out when each cell will burn (hazards), which cells it can
// walk to without being caught (reach), and picks one: the nearest safe one when its own will burn,
// else the best of power-ups to fetch and places to bomb from. It only goes for a bomb it can get away
// from. In between it follows the way it picked, cell by cell.

const FORESEE_FALL = 2600;                     // how long before a block falls it keeps off the cell

// When each cell is deadly: a list of [from, to] per cell, or undefined for a safe one. `extra` is a bomb
// that isn't laid yet ({to, r, at}).
export function hazards(s, chains = true, extra = null) {
  const hz = new Array(GW * GH), add = (c, from, to) => { (hz[c] ||= []).push([from, to]); };
  const bombs = [...s.bombs, ...(extra ? [extra] : [])].map(b => ({ c: b.to, at: b.at, cells: blast(s.cells, b.to, b.r) }));
  // A bomb in reach of an earlier one goes off with it: from the earliest on, so one pass settles it.
  if (chains) for (const left = [...bombs]; left.length;) {
    left.sort((a, b) => a.at - b.at);
    const a = left.shift();
    for (const b of left) if (b.at > a.at && a.cells.some(f => f.c === b.c)) b.at = a.at;
  }
  for (const f of s.flames) add(f.c, s.t, f.until);
  for (const b of bombs) for (const f of b.cells) add(f.c, b.at, b.at + FLAME_MS);
  for (let k = s.fallen; k < SPIRAL.length && fallAt(s, k) < s.t + FORESEE_FALL; k++) add(SPIRAL[k], fallAt(s, k), Infinity);
  return hz;
}
// Whether someone who gets to cell c at time t can stay there.
const safe = (hz, c, t) => !hz[c] || hz[c].every(([, to]) => to < t);

// The cells someone at `start` from time t can walk to, `ms` a cell, without being in one while it burns
// (give or take `margin`): {list: cells nearest first, at: when they get there, from: the cell before}.
function reach(s, start, t, ms, hz, margin) {
  const at = new Array(GW * GH), from = new Array(GW * GH), list = [start];
  at[start] = t;
  for (let k = 0; k < list.length; k++) for (let d = 0; d < 4; d++) {
    const c = list[k], n = beside(c, d);
    if (n < 0 || at[n] !== undefined || !open(s, n)) continue;
    const when = at[c] + ms, a = when - ms / 2 - margin, b = when + ms / 2 + margin;
    if (hz[n] && hz[n].some(([lo, hi]) => a < hi && b > lo)) continue;
    at[n] = when; from[n] = c; list.push(n);
  }
  return { list, at, from };
}
function wayTo(r, c) {
  const out = [];
  for (; r.from[c] !== undefined; c = r.from[c]) out.unshift(c);
  return out;
}
const cellMs = p => CELL / speedOf(p) * DT;
// How long until p stands on its cell's centre.
const settle = p => (Math.abs(p.x - centre(coord(p.x))) + Math.abs(p.y - centre(coord(p.y)))) / speedOf(p) * DT;
const apart = (a, b) => Math.abs(a % GW - b % GW) + Math.abs(Math.floor(a / GW) - Math.floor(b / GW));

// The way out for p after laying a bomb at c at time t: a list of cells, or null if there is none.
function escape(s, p, lv, c, t) {
  const hz = hazards(s, true, { to: c, r: p.range, at: t + FUSE_MS });
  const r = reach(s, c, t + lv.look, cellMs(p), hz, lv.margin), to = refuge(s, r, hz, lv, cellMs(p), c);
  return to < 0 ? null : wayTo(r, to);
}
// The nearest cell in reach that's safe to stay in (not `but`), a dead end counting as `wary` cells
// further; -1 if there is none.
function refuge(s, r, hz, lv, ms, but = -1) {
  let to = -1, best = Infinity;
  for (const c of r.list) {
    if (c === but || !safe(hz, c, r.at[c])) continue;
    const far = r.at[c] / ms + corner(s, c) * lv.wary;
    if (far < best) { best = far; to = c; }
  }
  return to;
}
// Whether there's at most one way out of cell c.
const corner = (s, c) => [0, 1, 2, 3].filter(d => open(s, beside(c, d))).length < 2;

// How many cells q could still save itself in if there were a bomb at c, slow to react as people are.
function waysOut(s, q, c, hz) {
  const bomb = { to: c, x: centre(c % GW), y: centre(Math.floor(c / GW)) };
  s.bombs.push(bomb);
  const r = reach(s, cellOf(q), s.t + settle(q) + 250, cellMs(q), hz, 50);
  s.bombs.pop();
  return r.list.filter(n => safe(hz, n, r.at[n])).length;
}

function think(s, p, i, lv) {
  const here = cellOf(p), hz = hazards(s, lv.chains), ms = cellMs(p), r = reach(s, here, s.t + settle(p), ms, hz, lv.margin);
  if (hz[here]) {
    // Its cell will burn: to the nearest cell that won't, or failing that the one that burns last.
    let to = refuge(s, r, hz, lv, ms);
    if (to < 0) to = r.list.reduce((a, c) => Math.min(...hz[c].map(h => h[0])) > Math.min(...hz[a].map(h => h[0])) ? c : a, here);
    p.goal = -1;
    return wayTo(r, to);
  }
  if (s.t < s.suddenAt && draw(s.seed, s.t, 10 + i) < lv.idle) { p.lookAt = s.t + 2 * lv.look; return []; }
  const rivals = s.p.filter((q, j) => j !== i && q.alive), ready = s.bombs.filter(b => b.o === i).length < p.bombs;
  const late = s.t > s.suddenAt - 6000, hunt = late ? 1 : lv.hunt;   // near the end everyone goes for the others
  const goals = [];
  for (const c of r.list) {
    if (!safe(hz, c, r.at[c])) continue;
    const base = (c === p.goal ? 1.5 : 0) - (r.at[c] - s.t) / ms - hunt * 0.4 * Math.min(...rivals.map(q => apart(c, cellOf(q))))
      + (late ? SPIRAL.indexOf(c) * 0.15 : 0) - corner(s, c) * lv.wary;
    const it = s.items.find(q => q.c === c), w = it && POWERS[it.k];
    goals.push({ c, bomb: false, v: base + (w && p[w.stat] < w.max ? 14 : 0) });
    if (bombAt(s, c)) continue;
    const cells = blast(s.cells, c, p.range), soft = cells.filter(f => s.cells[f.c] === SOFT).length;
    const hit = rivals.filter(q => cells.some(f => f.c === cellOf(q)));
    let v = Math.min(soft, 3) * 4 + hit.length * 12 * hunt;
    // It would burn a power-up lying there.
    if (s.items.some(q => cells.some(f => f.c === q.c))) v -= 10;
    // The fewer safe cells it would leave someone near, the better the bomb.
    if (lv.trap && ready) {
      const near = rivals.filter(q => apart(cellOf(q), c) <= p.range + 1);
      const hz2 = near.length ? hazards(s, true, { to: c, r: p.range, at: r.at[c] + FUSE_MS }) : null;
      for (const q of near) {
        const left = waysOut(s, q, c, hz2);
        v += left ? 12 / left : 40;
      }
    }
    if (v <= 0) continue;
    goals.push({ c, bomb: true, v: base + (ready ? v : v * 0.5) });
  }
  goals.sort((a, b) => b.v - a.v || a.c - b.c);
  for (const g of goals.slice(0, 12)) {
    if (g.bomb) {
      const out = escape(s, p, lv, g.c, r.at[g.c]);
      if (!out) continue;
      if (g.c === here && ready) { p.want = s.t + DT; p.goal = -1; return out; }
    }
    p.goal = g.c;
    return wayTo(r, g.c);
  }
  return [];
}

function robot(s, i) {
  const p = s.p[i];
  if (s.t >= (p.lookAt || 0)) {
    const lv = levelOf(s.level[i]);
    p.lookAt = s.t + lv.look;
    p.way = think(s, p, i, lv);
  }
  const way = p.way, v = speedOf(p), here = cellOf(p);
  p.d = p.e = -1;
  // On (or within a step of) the next cell's centre, on to the one after.
  const dx = p.x - centre(here % GW), dy = p.y - centre(Math.floor(here / GW));
  if (way[0] === here && Math.abs(dx) + Math.abs(dy) <= v) way.shift();
  if (!way.length) { if (Math.abs(dx) + Math.abs(dy) > v) way.push(here); else return; }
  if (way[0] === here) { p.d = dx ? (dx > 0 ? 2 : 0) : (dy > 0 ? 3 : 1); return; }
  const d = [0, 1, 2, 3].find(k => beside(here, k) === way[0]);
  if (d === undefined) { p.way = []; p.lookAt = 0; return; }
  // Nobody walks into a fire that's burning.
  const hot = c => s.flames.some(f => f.c === c);
  if (hot(here) || !hot(way[0])) p.d = d;
}

// ---- Running the grid on ------------------------------------------------------------------------

// Runs s (changed in place) on to time `to`, or until the game ends.
export function stepTo(s, to) {
  while (s.t + DT <= to && !s.done) step(s);
  return s;
}
// The grid at time `to`, with `extra` control changes (this device's, not yet back from the host) mixed in.
export function advance(g, to, extra = []) {
  const s = clone(g);
  if (extra.length) {
    const have = new Set(s.inputs.map(a => a.s + ":" + a.id));
    for (const a of extra) if (a.at >= s.t && !have.has(a.s + ":" + a.id)) s.inputs.push({ ...a });
    s.inputs.sort(byTime);
  }
  return stepTo(s, to);
}
const byTime = (a, b) => a.at - b.at || a.s - b.s || a.id - b.id;
const isWay = d => Number.isInteger(d) && d >= -1 && d < 4;

// Actions:
//   {t: "in", at, id, d, e, b}  that seat's controls from time `at`: walk way d (-1 stands), or way e when d
//                               is blocked, and with b lay a bomb now; id counts up per seat
//   {t: "robot"}                the computer takes that seat over
//   {t: "sync"}                 run the grid on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (a.t !== "in" || g.robot[seat] || !Number.isInteger(a.id) || !Number.isFinite(a.at)) return null;
  if (!isWay(a.d) || !isWay(a.e) || typeof a.b !== "boolean") return null;
  const at = snap(a.at);
  if (at < g.t || at < now - LATE || at > now + EARLY || g.inputs.length >= MAX_INPUTS) return null;
  if (a.id <= g.p[seat].id || g.inputs.some(b => b.s === seat && b.id >= a.id)) return null;
  const s = clone(g);
  s.inputs.push({ s: seat, id: a.id, at, d: a.d, e: a.e, b: a.b });
  s.inputs.sort(byTime);
  return s;
}

// The host folds the simulation in every couple of seconds, FOLD_LAG behind its clock.
export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  return to - g.t < FOLD_EVERY ? null : advance(g, to);
}

function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now - FOLD_LAG)));
  s.robot[seat] = true;
  s.inputs = s.inputs.filter(a => a.s !== seat);
  s.level[seat] = levelOf().id;
  Object.assign(s.p[seat], { d: -1, e: -1 });
  return s;
}

// A player who leaves hands their place to the computer, who fights the match out.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
