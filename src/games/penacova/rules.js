// Penacova: badminton seen from the side, one against one, as pure functions over plain JSON.
//
// The match runs in steps of DT milliseconds and comes out the same on every device: only + - * / and
// square roots, chance from a seed kept in the state. The state is the match a moment ago (`t`) and the
// players' control changes since (`inputs`); every device runs it on to now, and the host folds the
// oldest second or so in (tick). What makes the game is the shuttle: it leaves the racket fast, the air
// takes most of that at once, and then it drops almost straight down. A swing takes the racket over the
// head, so *when* it meets the shuttle decides where it goes: early a lob, later a drive, late a smash.
//
// Lengths are in units of about 2 cm, heights go up from the floor, speeds are per second.
import { scope } from "../../i18n.js";
import { COURTS, courtOf } from "./courts.js";

const { t: tx, tr, msg } = scope("penacova");

export const DT = 20;
const SUB = 4, H = DT / SUB / 1000;            // the shuttle moves in four smaller steps, H seconds each
const FOLD_LAG = 1000, FOLD_EVERY = 1000;
export const EARLY = 500, LATE = FOLD_LAG - 100;   // how far a control change's time may be from the host's clock
const MAX_INPUTS = 400, FX_MS = 700;
const PICK_MS = 45000, READY_MS = 2200, POINT_MS = 1600, NEXT_MS = 3500, SERVE_MS = 12000;

// ---- The court ----------------------------------------------------------------------------------

export const W = 580, NET = W / 2, NET_H = 80;
const CORD = 9;                                // the shuttle hitting this much below the top rolls over it
const MARGIN = 15, NET_GAP = 48;               // how near the walls and the net a player's middle gets
export const SERVE_GAP = 145;                  // the server stays this far from the net
const START = 117;                             // where players begin, from their own wall

export const side = seat => seat ? -1 : 1;     // the way a seat faces
// The place `d` in front of the wall behind a seat.
const fromWall = (seat, d) => seat ? W - d : d;
const ownSide = (seat, x) => seat ? x > NET : x < NET;

// ---- The shuttle --------------------------------------------------------------------------------

export const GRAVITY = 1200;
const AIR = 0.98937;                           // the share of its speed the shuttle keeps through H seconds

// Moves shuttle b by H seconds on a court: "floor", "net", "cord" or "wall" when it touches one.
export function fly(b, court, wind = 0) {
  b.vy = (b.vy - GRAVITY * H) * AIR;
  b.vx = wind + (b.vx - wind) * AIR;
  const x = b.x, y = b.y;
  b.x += b.vx * H; b.y += b.vy * H;
  let what = null;
  if ((x < NET) !== (b.x < NET)) {
    const at = y + (b.y - y) * (NET - x) / (b.x - x), way = b.vx < 0 ? -1 : 1;
    if (at < NET_H - CORD) { b.x = NET - way * 2; b.vx *= -.1; b.vy *= .1; what = "net"; }
    else if (at < NET_H) { b.y = NET_H + 1; b.vx = way * Math.max(60, Math.abs(b.vx) * .3); b.vy = Math.max(110, Math.abs(b.vy) * .3); what = "cord"; }
  }
  if (b.x < 0 || b.x > W) { b.x = b.x < 0 ? 0 : W; b.vx *= -court.bounce; what = "wall"; }
  if (b.y <= 0) { b.y = 0; what = "floor"; }
  return what;
}

// ---- The swings ---------------------------------------------------------------------------------

// Where the racket's head is through a swing, in front of the feet and above them, and what it does to
// a shuttle it meets there: [ms, x, height, way forward, way up, speed]. A hit replaces the shuttle's
// own speed. `len` is how long the player is busy with it.
export const HEAD = 30;                        // the racket reaches this far around its head's middle
export const SWINGS = {
  over: { len: 440, keys: [
    [0, -26, 112, .500, .866, 1530], [35, -6, 123, .788, .616, 1530], [70, 18, 125, .966, .259, 1530],
    [100, 39, 117, .993, -.122, 1560], [117, 49, 110, .951, -.309, 1800], [134, 57, 102, .866, -.500, 1800],
    [150, 63, 92, .755, -.656, 1800], [185, 69, 69, .454, -.891, 1700]] },
  under: { len: 310, keys: [
    [0, -42, 34, .743, .669, 1580], [35, -38, 28, .743, .669, 1580], [70, -4, 20, .695, .719, 1580],
    [100, 32, 30, .643, .766, 1580], [135, 64, 48, .559, .829, 1540]] },
  serve: { len: 380, keys: [
    [0, -42, 34, .643, .766, 1500], [100, 36, 28, .643, .766, 1500], [140, 60, 50, .643, .766, 1500]] },
};
const SERVE_AT = 100;                          // ms into the serve when the shuttle leaves
const SOFT = .6, SOFT_SERVE = .66;            // a soft shot's share of the speed
const AIRBORNE = .9;                           // an underhand shot in the air is weaker
const LOW = 76;                                // the shuttle lower than this in LOW_MS: the swing comes from below
const LOW_MS = 70;

// The racket `ms` into a swing: {x, y, ux, uy, v}, between the table's rows.
export function racketAt(kind, ms) {
  const { keys } = SWINGS[kind];
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < ms) i++;
  const a = keys[i - 1], b = keys[i], k = Math.max(0, Math.min(1, (ms - a[0]) / (b[0] - a[0]))), mid = j => a[j] + (b[j] - a[j]) * k;
  const ux = mid(3), uy = mid(4), n = Math.sqrt(ux * ux + uy * uy);
  return { x: mid(1), y: mid(2), ux: ux / n, uy: uy / n, v: mid(5) };
}
export const lastKey = kind => SWINGS[kind].keys[SWINGS[kind].keys.length - 1][0];

// ---- The players --------------------------------------------------------------------------------

export const RUN = 225, JUMP = 400;
// Everything a character is good or bad at multiplies the common number: running, jumping, hitting hard,
// how far the racket reaches and how quick a swing is. What they look like is in art.js, by the same id.
export const STATS = { speed: msg("Speed"), jump: msg("Jump"), power: msg("Strength"), reach: msg("Reach"), swing: msg("Swing") };
export const CHARACTERS = [
  { id: "nel", name: "Nel", about: msg("Good at everything, best at nothing."), speed: 1, jump: 1, power: 1, reach: 1, swing: 1 },
  { id: "mimi", name: "Mimi", about: msg("Light on the feet, with a softer hit."), speed: 1.14, jump: 1.1, power: .95, reach: 1, swing: 1 },
  { id: "tojo", name: "Tojó", about: msg("Hits like a door slamming, and takes a while to get there."), speed: .9, jump: .92, power: 1.12, reach: 1, swing: 1 },
  { id: "zita", name: "Zita", about: msg("Would jump over the net if you allowed it."), speed: .92, jump: 1.24, power: 1, reach: 1, swing: 1 },
  { id: "rolo", name: "Rolo", about: msg("Quick for that size, but stays near the ground."), speed: 1.08, jump: .88, power: 1.06, reach: 1, swing: 1 },
  { id: "lurdes", name: "Lurdes", about: msg("Seventy-eight years old. Hardly runs, reaches everything."), speed: .88, jump: .9, power: 1, reach: 1.2, swing: 1 },
  { id: "chispa", name: "Chispa", about: msg("The fastest legs on the river, and the weakest arm."), speed: 1.24, jump: 1, power: .9, reach: .96, swing: 1 },
  { id: "lata", name: "Lata", about: msg("A robot made of tins. Its swing is over before yours starts."), speed: .96, jump: .95, power: .98, reach: 1, swing: 1.28 },
];
export const charOf = i => CHARACTERS[i] || CHARACTERS[0];

// The controls a player holds, as one number. A soft shot is `swing` and `soft` together.
export const KEYS = { left: 1, right: 2, jump: 4, soft: 8, swing: 16 };
const ALL_KEYS = 31, BUFFER = 100;             // a press a little too early still counts, for BUFFER ms

// ---- Levels and settings ------------------------------------------------------------------------

// Computer players: `react` ms before they answer a shot, how far off they stand (`err`) and swing
// (`slip` ms), and how many shots they weigh up before choosing one.
export const LEVELS = [
  { id: "easy", name: "Easy", react: 330, err: 26, slip: 50, think: 1 },
  { id: "steady", name: "Steady", react: 260, err: 18, slip: 36, think: 3, def: true },
  { id: "sharp", name: "Sharp", react: 180, err: 11, slip: 22, think: 5 },
  { id: "champion", name: "Champion", react: 90, err: 4, slip: 6, think: 14 },
];
const levelIx = id => { const i = LEVELS.findIndex(l => l.id === id); return i >= 0 ? i : LEVELS.findIndex(l => l.def); };

export const MODES = [msg("One match"), msg("Cup")];
export const ROUNDS = [msg("Quarter-final"), msg("Semi-final"), msg("Final")];
export const POINTS = [5, 7, 11, 15];
export const SETTINGS = [
  { key: "court", label: "Court", def: 0, options: () => COURTS.map((c, i) => [i, tr(c.name)]), summary: v => tr(courtOf(v).name) },
  { key: "points", label: "Points", def: 7, options: () => POINTS.map(n => [n, tx("First to {n}", { n })]), summary: n => tx("first to {n}", { n }) },
  { key: "mode", label: "Alone", hint: "A cup is for one player: three matches against ever better computer players.", def: 0,
    options: () => MODES.map((m, i) => [i, tr(m)]), summary: v => tr(MODES[v] || MODES[0]) },
];

const clone = g => JSON.parse(JSON.stringify(g));
export const snap = (t, k = DT) => Math.floor(t / k) * k;

// The next number in 0..1 of the game's own chance.
function roll(s) {
  let h = Math.imul(++s.rolls ^ s.seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x9e3779b1);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// ---- A new game ---------------------------------------------------------------------------------

// Phases: "pick" (everyone chooses a character; the clock stands still), then for every match "ready",
// and for every point "serve", "rally", "point"; "next" between two matches of a cup.
export function newGame(players, settings, now) {
  const all = players.map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const robot = all.map(p => !!(p.ai || p.computer)), t = snap(now);
  const s = {
    court: courtOf(settings.court).id, points: POINTS.includes(+settings.points) ? +settings.points : 7,
    seed: Math.floor(now) % 2147483647, rolls: 0, t, players: all, robot,
    level: all.map(p => levelIx(p.ai && p.ai.level)),
    c: [0, 0], ok: robot.slice(), phase: "pick", until: t + PICK_MS,
    server: 0, score: [0, 0], wind: 0, b: null, p: [player(0), player(1)],
    // A cup is for one person: the other seat plays every opponent.
    cup: +settings.mode === 1 && robot.filter(r => !r).length === 1 ? { round: 0, me: robot.indexOf(false), from: all.some(p => p.ai) ? levelIx(all.find(p => p.ai).ai.level) : 0, foes: [] } : null,
    longest: 0, inputs: [], last: [0, 0], fx: [], done: false, winners: [],
  };
  robot.forEach((r, i) => { if (r) s.c[i] = Math.floor(roll(s) * CHARACTERS.length); });
  if (s.robot[1] && s.robot[0] && s.c[0] === s.c[1]) s.c[1] = (s.c[1] + 1) % CHARACTERS.length;
  return begin(s, now);
}

function player(seat) {
  return { x: fromWall(seat, START), y: 0, vy: 0, k: 0, jump: 0, press: 0, sw: null, plan: null, go: 0 };
}

// Starts the first match once everybody has a character.
function begin(s, now) {
  if (s.phase !== "pick" || !s.ok.every(Boolean)) return s;
  s.t = snap(now);
  if (s.cup) {
    const left = CHARACTERS.map((_, i) => i).filter(i => i !== s.c[s.cup.me]);
    while (s.cup.foes.length < ROUNDS.length) s.cup.foes.push(left.splice(Math.floor(roll(s) * left.length), 1)[0]);
  }
  match(s);
  return s;
}
function match(s) {
  if (s.cup) {
    const foe = 1 - s.cup.me;
    s.c[foe] = s.cup.foes[s.cup.round];
    s.level[foe] = Math.min(LEVELS.length - 1, s.cup.from + s.cup.round);
  }
  s.score = [0, 0];
  s.server = 0;
  s.p = s.p.map((p, i) => ({ ...player(i), k: p.k }));
  s.phase = "ready"; s.until = s.t + READY_MS;
  hand(s);
}
// The shuttle in the server's hand, and the wind for the point.
function hand(s) {
  const c = courtOf(s.court);
  s.b = { x: 0, y: 0, vx: 0, vy: 0, by: -1, hits: 0, at: s.t };
  s.wind = c.wind ? Math.round((roll(s) * 2 - 1) * c.wind) : 0;
  s.p.forEach(p => { p.plan = null; });
  held(s);
}
function held(s) {
  const p = s.p[s.server];
  s.b.x = p.x + side(s.server) * 22; s.b.y = p.y + 44;
}

// ---- One step -----------------------------------------------------------------------------------

function step(s) {
  const t = s.t;
  while (s.inputs.length && s.inputs[0].at <= t) { const a = s.inputs.shift(); if (!s.robot[a.s]) press(s, a.s, a.k); }
  s.robot.forEach((r, i) => { if (r) press(s, i, robot(s, i)); });
  s.p.forEach((p, i) => move(s, p, i));
  if (s.phase === "serve" && !s.p[s.server].sw && t >= s.until) swing(s, s.server);
  if (s.phase === "ready" || s.phase === "serve") held(s);
  else for (let k = 0; k < SUB; k++) {
    if (s.phase === "rally") s.p.forEach((_, i) => meet(s, i, t + k * DT / SUB));
    shuttle(s, t);
  }
  if (s.phase === "serve") release(s, t);
  s.fx = s.fx.filter(e => t - e.at < FX_MS);
  s.t += DT;
  if (s.t < s.until) return;
  if (s.phase === "ready") { s.phase = "serve"; s.until = s.t + SERVE_MS; }
  else if (s.phase === "point") afterPoint(s);
  else if (s.phase === "next") { s.cup.round++; match(s); }
}

const fx = (s, k, more) => s.fx.push({ k, at: s.t, ...more });

// New controls for a seat. Jumps and swings start when pressed, not while held.
function press(s, seat, k) {
  const p = s.p[seat], fresh = k & ~p.k;
  p.k = k;
  if (fresh & KEYS.jump) p.jump = s.t + BUFFER;
  if (fresh & KEYS.swing) p.press = s.t + BUFFER;
}

export const bounds = seat => seat ? [NET + NET_GAP, W - MARGIN] : [MARGIN, NET - NET_GAP];

function move(s, p, seat) {
  const c = charOf(s.c[seat]), v = RUN * c.speed * DT / 1000, serving = (s.phase === "serve" || s.phase === "ready") && s.server === seat;
  if (s.phase === "ready") { p.go = 0; p.jump = p.press = 0; }
  else {
    p.go = (p.k & KEYS.right ? 1 : 0) - (p.k & KEYS.left ? 1 : 0);
    const line = NET - side(seat) * SERVE_GAP, over = serving ? (p.x - line) * side(seat) : 0;
    // A server too near the net first walks back behind the line.
    if (over > 0) { p.go = -side(seat); p.x += p.go * Math.min(v, over); }
    else {
      let [lo, hi] = bounds(seat);
      if (serving) { if (seat) lo = line; else hi = line; }
      const x = Math.max(lo, Math.min(hi, p.x + p.go * v));
      if (x === p.x) p.go = 0;
      p.x = x;
    }
    if (p.y === 0 && s.t < p.jump) { p.vy = JUMP * c.jump; p.jump = 0; fx(s, "jump", { seat }); }
    if (!p.sw && s.t < p.press && !(serving && over > 0)) swing(s, seat);
  }
  if (p.y > 0 || p.vy > 0) {
    p.y += p.vy * DT / 1000; p.vy -= GRAVITY * DT / 1000;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }
  }
  if (p.sw && (s.t - p.sw.at) * c.swing >= SWINGS[p.sw.kind].len) p.sw = null;
}

// Starts a swing: over the head or, for a low shuttle, from below.
function swing(s, seat) {
  const p = s.p[seat], kind = s.phase === "serve" && s.server === seat ? "serve" : s.phase === "rally" && low(s.b, p.y) ? "under" : "over";
  p.press = 0;
  p.sw = { kind, at: s.t, soft: !!(p.k & KEYS.soft), hit: false };
  fx(s, "swing", { seat });
}
const low = (b, feet) => b.y + Math.min(b.vy, 0) * LOW_MS / 1000 - feet < LOW;

// Where a seat's racket is `ms` into its swing.
const head = (c, seat, x, y, r) => ({ x: x + side(seat) * r.x * c.reach, y: y + 60 + (r.y - 60) * c.reach });
// What a racket does to a shuttle it meets.
function send(c, seat, kind, r, soft, inAir) {
  const v = r.v * c.power * (soft ? SOFT : 1) * (kind === "under" && inAir ? AIRBORNE : 1);
  return { vx: side(seat) * r.ux * v, vy: r.uy * v };
}

function meet(s, seat, at) {
  const p = s.p[seat], w = p.sw, b = s.b;
  if (!w || w.hit || w.kind === "serve" || b.by === seat || !ownSide(seat, b.x)) return;
  const c = charOf(s.c[seat]), ms = (at - w.at) * c.swing;
  if (ms > lastKey(w.kind)) return;
  const r = racketAt(w.kind, ms), h = head(c, seat, p.x, p.y, r), dx = b.x - h.x, dy = b.y - h.y;
  if (dx * dx + dy * dy > HEAD * HEAD) return;
  w.hit = true;
  hit(s, seat, send(c, seat, w.kind, r, w.soft, p.y > 0));
}
function hit(s, seat, v) {
  Object.assign(s.b, v, { by: seat, hits: s.b.hits + 1, at: s.t });
  s.longest = Math.max(s.longest, s.b.hits);
  const speed = Math.sqrt(v.vx * v.vx + v.vy * v.vy);
  fx(s, v.vy < -300 && speed > 1400 ? "smash" : "hit", { seat, n: `${s.score}/${s.b.hits}`, x: s.b.x, y: s.b.y, v: Math.round(speed) });
}
function release(s, t) {
  const p = s.p[s.server], w = p.sw, c = charOf(s.c[s.server]);
  if (!w || w.kind !== "serve" || (t + DT - w.at) * c.swing < SERVE_AT) return;
  const r = racketAt("serve", SERVE_AT), v = r.v * (w.soft ? SOFT_SERVE : 1) * (.95 + roll(s) * .08);
  s.b.x = p.x + side(s.server) * r.x; s.b.y = p.y + r.y;
  w.hit = true;
  s.phase = "rally"; s.until = s.t + 1e9;
  hit(s, s.server, { vx: side(s.server) * r.ux * v, vy: r.uy * v });
}

function shuttle(s, t) {
  const b = s.b;
  if (s.phase !== "rally" && b.y === 0 && b.vy === 0) return;
  const what = fly(b, courtOf(s.court), s.wind);
  if (what === "net" || what === "cord" || what === "wall") fx(s, what, { x: b.x, y: b.y, v: Math.round(Math.abs(b.vx)) });
  if (what !== "floor") return;
  if (s.phase === "rally") point(s, b.x < NET ? 1 : 0);
  // It hops once or twice and lies still.
  b.vx *= .4;
  b.vy = b.vy < -90 ? -b.vy * .35 : 0;
  if (!b.vy) b.vx = 0;
}

function point(s, seat) {
  s.score[seat]++;
  s.server = seat;
  s.phase = "point"; s.until = s.t + POINT_MS;
  fx(s, "point", { seat, x: s.b.x });
}
function afterPoint(s) {
  const w = s.score.findIndex(n => n >= s.points);
  if (w < 0) { s.phase = "serve"; s.until = s.t + SERVE_MS; hand(s); return; }
  if (s.cup && w === s.cup.me && s.cup.round < ROUNDS.length - 1) { s.phase = "next"; s.until = s.t + NEXT_MS; return; }
  s.done = true; s.winners = [w];
}

// ---- Computer players ---------------------------------------------------------------------------

// The controls the computer wants for its seat now. A moment after the other side hits, it looks where
// the shuttle will fly, weighs up a few ways to meet it, and keeps to the one it likes (its `plan`):
// where to stand, when to jump, when to swing. Worse players stand and swing a little off.
const HOME = 118;
function robot(s, seat) {
  const p = s.p[seat], lv = LEVELS[s.level[seat]], b = s.b, t = s.t;
  const to = x => Math.abs(x - p.x) < 5 ? 0 : x > p.x ? KEYS.right : KEYS.left;
  if (s.phase === "serve" && s.server === seat) {
    if (!p.plan) p.plan = { x: fromWall(seat, MARGIN + 10 + roll(s) * 115), press: t + 700 + snap(roll(s) * 900), soft: roll(s) < .25 };
    return t < p.plan.press ? to(p.plan.x) : KEYS.swing | (p.plan.soft ? KEYS.soft : 0);
  }
  if (s.phase !== "rally" || b.by === seat) { p.plan = null; return s.phase === "ready" ? 0 : to(fromWall(seat, HOME)); }
  if (!p.plan || p.plan.hits !== b.hits) {
    if (t - b.at < lv.react) return 0;
    p.plan = { hits: b.hits, ...choose(s, seat, lv) };
  }
  const q = p.plan;
  return to(q.x) | (q.jump && t >= q.jump && t < q.jump + 60 ? KEYS.jump : 0) | (t >= q.press && t < q.press + 60 ? KEYS.swing | (q.soft ? KEYS.soft : 0) : 0);
}

function choose(s, seat, lv) {
  const p = s.p[seat], c = charOf(s.c[seat]), court = courtOf(s.court), v = RUN * c.speed / 1000, [lo, hi] = bounds(seat);
  // Where the shuttle will be, every H seconds until it lands.
  const path = [{ ...s.b }];
  for (let b = { ...s.b }, i = 0; i < 700; i++) { const what = fly(b, court, s.wind); path.push({ ...b }); if (what === "floor") break; }
  const step = H * 1000, leap = JUMP * c.jump, up = leap / GRAVITY * 1000, top = leap * leap / GRAVITY / 2;
  const ways = [];
  let near = null;
  for (let i = 0; i < path.length; i += 6) {
    const b = path[i], ms = i * step;
    if (!ownSide(seat, b.x)) continue;
    for (const kind of ["over", "under"]) for (const key of SWINGS[kind].keys) {
      const h = head(c, seat, 0, 0, { x: key[1], y: key[2] }), x = b.x - h.x, feet = b.y - h.y, lead = key[0] / c.swing;
      if (ms < lead || x < lo - 12 || x > hi + 12) continue;
      const air = feet > top * .55 && feet < top + 12 && ms > up && kind === "over";
      if (!air && Math.abs(feet) > 16) continue;
      const late = Math.abs(x - p.x) / v - ms, way = { x: Math.max(lo, Math.min(hi, x)), press: s.t + snap(ms - lead), jump: air ? s.t + snap(ms - up) : 0 };
      if (late <= 0) ways.push(way);
      else if (!near || late < near.late) near = { ...way, late };
    }
  }
  let best = null;
  for (let n = 0; n < lv.think && ways.length; n++) {
    const way = { ...ways.splice(Math.floor(roll(s) * ways.length), 1)[0], soft: roll(s) < .3 };
    const worth = judge(s, seat, way, path, c, court);
    if (!best || worth > best.worth) best = { ...way, worth };
  }
  best = best || near || { x: Math.max(lo, Math.min(hi, path[path.length - 1].x - side(seat) * 25)), press: s.t + snap(Math.max(0, path.length * step - 170)), jump: 0 };
  const off = n => (roll(s) + roll(s) - 1) * n;
  return { x: best.x + off(lv.err), press: best.press + snap(off(lv.slip) + DT / 2), jump: best.jump, soft: !!best.soft };
}

// How hard a shot would be on the other side: the time they'd need to get there, less the time they'd
// have. A miss or a fault is worth nothing at all.
function judge(s, seat, way, path, c, court) {
  const from = Math.round((way.press - s.t) / 1000 / H), start = path[from], foe = s.p[1 - seat], leap = JUMP * c.jump;
  if (!start) return -99;
  const feet = ms => { const k = way.jump ? (ms - (way.jump - s.t)) / 1000 : 0; return k > 0 ? Math.max(0, leap * k - GRAVITY * k * k / 2) : 0; };
  const kind = low(start, feet(from * H * 1000)) ? "under" : "over";
  for (let i = from; i < path.length; i++) {
    const ms = (i - from) * H * 1000 * c.swing, y = feet(i * H * 1000);
    if (ms > lastKey(kind)) return -99;
    const r = racketAt(kind, ms), h = head(c, seat, way.x, y, r), dx = path[i].x - h.x, dy = path[i].y - h.y;
    if (dx * dx + dy * dy > HEAD * HEAD || !ownSide(seat, path[i].x)) continue;
    const b = { x: path[i].x, y: path[i].y, ...send(c, seat, kind, r, way.soft, y > 0) };
    let n = 0;
    while (n++ < 700 && fly(b, court, s.wind) !== "floor");
    return ownSide(seat, b.x) ? -50 : Math.abs(b.x - foe.x) / RUN - n * H;
  }
  return -99;
}

// ---- Running the match on -----------------------------------------------------------------------

// Runs s (changed in place) on to time `to`, or until the game ends.
export function stepTo(s, to) {
  if (s.phase === "pick") return s;
  while (s.t + DT <= to && !s.done) step(s);
  return s;
}
// The match at time `to`, with `extra` control changes (ones the host's state doesn't have yet) mixed in.
export function advance(g, to, extra = []) {
  const s = clone(g);
  for (const a of extra) if (lacks(g, a)) s.inputs.push({ ...a, at: Math.max(a.at, s.t) });
  if (extra.length) s.inputs.sort(byTime);
  return stepTo(s, to);
}
export const lacks = (g, a) => a.id > g.last[a.s];     // whether the host has yet to take control change `a`
const byTime = (a, b) => a.at - b.at || a.s - b.s || a.id - b.id;

// Actions:
//   {t: "pick", c}       that seat looks at character c; {t: "ready"} keeps the one it has
//   {t: "in", at, id, k} that seat's controls from time `at` (KEYS added up); id counts up per seat.
//                        Sent twice, it counts once
//   {t: "robot"}         the computer takes that seat over
//   {t: "sync"}          run the match on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "sync") return g.phase !== "pick" && snap(now) > g.t ? advance(g, snap(now)) : null;
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (g.robot[seat]) return null;
  if (a.t === "pick" || a.t === "ready") {
    if (g.phase !== "pick" || g.ok[seat] || (a.t === "pick" && !CHARACTERS[a.c])) return null;
    const s = clone(g);
    if (a.t === "pick") s.c[seat] = a.c; else s.ok[seat] = true;
    return begin(s, now);
  }
  if (a.t !== "in" || g.phase === "pick" || !Number.isInteger(a.id) || !Number.isFinite(a.at)) return null;
  if (!Number.isInteger(a.k) || a.k < 0 || a.k > ALL_KEYS || g.inputs.length >= MAX_INPUTS || a.id <= g.last[seat]) return null;
  // Too late or too early it moves to the nearest time that's open, and never before the seat's last one.
  const at = Math.max(Math.min(snap(a.at), snap(now + EARLY)), snap(now - LATE), g.t, ...g.inputs.filter(b => b.s === seat).map(b => b.at));
  const s = clone(g);
  s.last[seat] = a.id;
  s.inputs.push({ s: seat, id: a.id, at, k: a.k });
  s.inputs.sort(byTime);
  return s;
}

// The host folds the match in every second or so, FOLD_LAG behind its clock; whoever takes too long to
// pick a character plays the one they're looking at.
export function tick(g, now) {
  if (g.done) return null;
  if (g.phase === "pick") {
    if (now < g.until) return null;
    const s = clone(g);
    s.ok = [true, true];
    return begin(s, now);
  }
  const to = snap(now - FOLD_LAG);
  return to - g.t < FOLD_EVERY ? null : advance(g, to);
}

function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now - FOLD_LAG)));
  if (!s.ok[seat]) s.c[seat] = Math.floor(roll(s) * CHARACTERS.length);
  s.robot[seat] = s.ok[seat] = true;
  s.inputs = s.inputs.filter(a => a.s !== seat);
  return begin(s, now);
}

// A player who leaves hands their racket to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
