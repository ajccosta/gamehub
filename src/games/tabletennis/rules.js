// Table tennis with phones as paddles: the rally, the score and the computer player, as pure functions.
// ./TRY.md says how to try it on real phones and what to look at.
//
// The ball is simulated (physics.js) in fixed steps of DT ms from the state's time s.t. A phone follows its
// player's hand (hand.js), so it knows where their paddle is and sees for itself when the ball gets there
// (`meets`). It sends that moment with where the paddle was, how fast it went and which way it looked; that
// goes in the state's log and is taken in at its own time, so what the network does to it makes no
// difference (../../shared.js). Here the ball is hit if it was within the paddle's reach.
//
// A player serves by hand: the ball waits until they throw it up (a "hit" with `toss`), and they hit it as it
// comes down. One they don't hit is caught, to be thrown again; no point is lost. The computer serves by itself.
//
// Side 0 plays at x < 0 and side 1 at x > 0 (physics.js has the axes). A paddle's numbers are from its
// player's own point of view: forward to the net, right, up.
import { scope } from "../../i18n.js";
import { shared } from "../../shared.js";
import { TABLE, BALL, G, RUBBERS, fly, step as move, strike, throwTo, landing, speedOf, spinOf } from "./physics.js";

const { t, msg, tr } = scope("tabletennis");

export const DT = 2;
const EARLY = 500, LATE = 3000, FOLD_LAG = 1000, FOLD_EVERY = 3000;
const START_MS = 2500, POINT_MS = 1800;    // before the first serve, and between points
const TOSS_MS = 700;                       // the ball is held up this long before the computer serves
// A player's own throw.
//   up       m/s it leaves the hand with at the least and the most: a hand going up faster throws it higher. A high
//            throw gives longer to swing, and comes down faster, so it also takes more spin
//   lift     m/s it leaves the hand faster than the hand went up
//   ahead    it comes down this far (m) in front of where the paddle was
//   behind   but always between these two distances (m) behind the table's end
//   caught   the height (m) at which a ball nobody hit is caught again
//   swing    m/s the hand needs, forward or across (swingOf), to serve it
export const TOSS = { up: [4.4, 6.4], lift: 4, ahead: .12, behind: [.06, .6], caught: -.25, swing: .9 };
// The paddle in the game is where the hand was this long ago. Hearing of the hand takes about that long over a good
// connection, so the paddle can be drawn where it is in the game, and the ball leaving it on time. It is felt on every
// swing, so it is kept short: over a slower connection the big screen shows the game a little later instead (table.js).
export const FOLLOW = 40;
const HAND = 1.3;                          // the paddle goes this much further than the hand
export const HOME = { back: .3, up: .24 }; // the paddle with the hand in the middle: behind the table's end, above it
const SLOWING = .8;                        // a swing this much below its fastest is past it
const SERVE_PACE = .62;                   // a serve is swung at a ball that stands still: this much of its speed is kept
const SERVE_SOFT = 4;                      // m/s of the softest serve, where help has a `soft` at all
const LOW = .15;                           // m above the table from which a serve can still be made good
const DEEP = .45;                          // a phone may be this far off (m) about how deep the ball was met
const TOP_V = 22, TOP_W = 900;
const CLOCK_KEEP = 8;                      // the last things that happened, for the view's sounds and numbers
export const TARGETS = [5, 11, 21];

// How much the game helps, most first: one entry a level. How fast the ball leaves the paddle, and the spin it
// leaves with, are always the swing's own; help turns the ball up or down, and aside, towards where a ball of
// that speed and spin lands on the table. What no turn can land is hit too hard or too softly.
//   slope   how much of the way it is turned up or down to that: 0 leaves it all to the physics
//   line    how much of the way it is turned aside to that
//   serve   the same as slope, for a serve
//   soft    m/s a return leaves with at the very least, so that a paddle just held there gets the ball back
//   tame    how much of the way a return too fast to land is slowed to where it does
//   calm    the same as tame, for a serve
//   reach   how far (m) from the paddle's middle, across and up, it still hits the ball; a real one's is .08
//   lean    how much of the way from the hand to where the ball gets to the paddle goes there by itself
//   high    how far (m) above the paddle a thrown ball can still be served: more is more time to hit it
//   wide    the same as reach, for a serve: a hand that just threw is not where the phone thinks it is
export const HELPS = [
  { id: "lots", name: msg("Lots"), slope: 1, line: 1, serve: 1, soft: 4.4, tame: 1, calm: 1, reach: .3, lean: .5, high: .45, wide: .6 },
  { id: "some", name: msg("Some"), slope: .8, line: .85, serve: .95, soft: 4.2, tame: 0, calm: 1, reach: .25, lean: .45, high: .42, wide: .5, def: true },
  { id: "none", name: msg("None"), slope: 0, line: 0, serve: 0, soft: 0, tame: 0, calm: 0, reach: .15, lean: 0, high: .3, wide: .25 },
];
const EASIEST = "lots";                    // what a serve hit for the player goes by

// The computer's levels, weakest first.
//   fly     seconds its ball takes to the other side: less is faster
//   legs    m/s it moves along its end
//   wide    how far (m) from the middle it aims
//   slip    how often it puts one out
//   spin    rad/s of topspin it plays with
//   read    rad/s of spin on the ball it plays without trouble: more makes it miss more often (MISREAD)
export const LEVELS = [
  { id: "gentle", name: "Gentle", fly: .78, legs: .9, wide: .2, slip: .1, spin: 20, read: 90, def: true },
  { id: "steady", name: "Steady", fly: .66, legs: 1.3, wide: .4, slip: .06, spin: 60, read: 140 },
  { id: "sharp", name: "Sharp", fly: .54, legs: 1.8, wide: .55, slip: .04, spin: 130, read: 220 },
  { id: "pro", name: "Pro", fly: .44, legs: 2.6, wide: .62, slip: .02, spin: 220, read: 340 },
];
const MISREAD = 500;                       // rad/s over `read` at which it always misses
const pickOf = list => id => list.find(l => l.id === id) || list.find(l => l.def);
const levelOf = pickOf(LEVELS), rubberOf = pickOf(RUBBERS);
export const helpOf = pickOf(HELPS);

const choice = list => () => list.map(l => [l.id, tr(l.name)]);
export const SETTINGS = [
  { key: "target", label: "Points to win", def: 5, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "help", label: "Help keeping the ball on the table", def: HELPS.find(h => h.def).id, options: choice(HELPS), summary: v => t("help: {v}", { v: tr(helpOf(v).name).toLowerCase() }) },
  { key: "rubber", label: "Rubber", def: "allround", options: choice(RUBBERS), summary: v => tr(rubberOf(v).name).toLowerCase() },
];

const HALF = TABLE.L / 2;
export const snap = ms => Math.floor(ms / DT) * DT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dirOf = side => side === 0 ? 1 : -1;            // which way (in x) a side plays
// Where a player's paddle is with the hand at p.
export const place = (side, [f, r, u]) => { const d = dirOf(side); return [d * (f * HAND - HOME.back - HALF), d * r * HAND, HOME.up + u * HAND]; };
// And where the hand has to be for the paddle to be at (x, y, z).
export const reach = (side, { x, y, z }) => { const d = dirOf(side); return [(x * d + HOME.back + HALF) / HAND, y * d / HAND, (z - HOME.up) / HAND]; };
export const toTable = (side, [f, r, u]) => { const d = dirOf(side); return [d * f, d * r, u]; };

// A number in 0..1 that every device draws the same from the state's time and k.
function draw(ms, k) {
  let h = Math.imul((ms % 1e9) ^ Math.imul(k + 1, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Who serves: two each in turn, and one each from one point short of the end.
export function server(s) {
  const n = s.score[0] + s.score[1], late = (s.target - 1) * 2;
  return n < late ? Math.floor(n / 2) % 2 : n % 2;
}
const held = side => ({ x: -dirOf(side) * 1.55, y: dirOf(side) * .25, z: .3, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 });

export function newGame(players, settings, now) {
  const at = snap(now), all = players.slice(0, 2).map(p => ({ ...p })), robots = () => all.map(p => !!(p.ai || p.computer));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  return {
    players: all,
    target: TARGETS.includes(settings.target) ? settings.target : 5,
    help: helpOf(settings.help).id, rubber: rubberOf(settings.rubber).id,
    level: all.map(p => levelOf(p.ai && p.ai.level).id), robot: robots(),
    ready: robots(),                         // the first serve waits for everyone's phone
    t: at, ball: held(0), serveAt: at + START_MS,
    by: 0,          // who hit the ball last
    serve: true,    // it still has to bounce on their own side first
    up: 0,          // times it has bounced for the other side since
    tossed: false,  // the server threw it up and hasn't hit it yet
    dead: false,    // the point is over and the ball only rolls on
    rally: 0, bot: [0, 0],
    tally: [0, 1].map(() => ({ hit: 0, whiff: 0, none: 0 })),
    ev: [], score: [0, 0], done: false, winner: -1,
  };
}

const note = (s, k, seat, more) => { s.ev = [...s.ev, { k, seat, at: s.t, ...more }].slice(-CLOCK_KEEP); };

function point(s, winner, why) {
  const loser = 1 - winner;
  if (why === "missed" && !s.robot[loser] && !s.tried) s.tally[loser].none++;
  s.score[winner]++;
  s.dead = true;
  note(s, "point", winner, { why });
  const [a, b] = [s.score[winner], s.score[loser]];
  if (a >= s.target && a - b >= 2) { s.done = true; s.winner = winner; return; }
  s.serveAt = s.t + POINT_MS;
}

// Up on its side of the table and near its end.
function reachable(s, seat) {
  const b = s.ball;
  return !s.dead && !s.serve && s.t > s.serveAt && s.by !== seat && s.up === 1 && b.x * dirOf(seat) < 0 && Math.abs(b.x) < HALF + 1.3 && Math.abs(b.y) < 1.4 && b.z > -.5;
}
export const waiting = s => s.ready.includes(false);
// The ball is in a player's hand, for them to throw up.
export const holding = (s, seat) => !waiting(s) && !s.done && !s.dead && !s.tossed && s.serve && s.by === seat && !s.robot[seat] && s.t <= s.serveAt;
export const coming = (s, seat) => !s.dead && !s.tossed && s.t > s.serveAt && s.by !== seat;

// What was wrong with the shot that lost the point, first that fits: one entry a fault.
//   why     how the point ended
//   when    whether the shot, as its "hit" says, was that
export const FAULTS = [
  { why: "out", name: msg("Out: hit too hard"), when: e => e.v > 7.5 },
  { why: "out", name: msg("Out: too high or too wide"), when: () => true },
  { why: "net", name: msg("Net: hit too softly"), when: e => e.v < 4.5 },
  { why: "net", name: msg("Net: aimed too low"), when: () => true },
];
export function faultOf(s, p) {
  const e = s.ev.findLast(e => e.k === "hit" && e.seat !== p.seat && e.at <= p.at);
  return e && FAULTS.find(f => f.why === p.why && f.when(e)) || null;
}

// The spin of a hit in words, first that fits (`from`: rad/s of topspin at least).
export const SPINS = [
  { from: 60, name: msg("topspin") },
  { from: -60, name: msg("hardly any spin") },
  { from: -Infinity, name: msg("backspin") },
];
export const spinName = e => SPINS.find(o => (e.top || 0) >= o.from).name;

function struck(s, seat, more) {
  const b = s.ball, cap = (keys, v, top) => { if (v > top) for (const k of keys) b[k] *= top / v; };
  cap(["vx", "vy", "vz"], speedOf(b), TOP_V); cap(["wx", "wy", "wz"], spinOf(b), TOP_W);
  s.serve = s.tossed; s.tossed = false;                      // a serve still has to bounce on this side
  s.by = seat; s.up = 0; s.rally++; s.tried = false;
  // `top`: how much of its spin is topspin, less than 0 for backspin.
  note(s, "hit", seat, { v: Number(speedOf(b).toFixed(1)), w: Math.round(spinOf(b)), top: Math.round(b.wy * dirOf(seat)), ...more });
}

// The slope (up for each along) for a ball of this speed and spin, from where it is towards `d`, to land well inside
// the other half, or if that is under the net or out of its reach, the lowest that clears it.
// { slope, good: it lands, at: where a ball comes down }
const SLOPES = [-1.2, .8], SAFE = HALF * .68, CLEAR = TABLE.NET + BALL.R + .06;
function returnSlope(b, d) {
  const at = m => { const q = { ...b }; turn(q, m); return landing(q); };
  const over = to => to.net !== null && to.net >= CLEAR, lowest = ok => {
    let [lo, hi] = SLOPES;
    if (!ok(at(hi))) return null;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (ok(at(m))) hi = m; else lo = m; }
    return hi;
  };
  const slope = lowest(to => over(to) && to.x * d >= SAFE) ?? lowest(over) ?? SLOPES[1], to = at(slope);
  return { slope, good: over(to) && to.x * d < HALF - .1, at: landing };
}
// Turns the ball to go at slope m, keeping its speed.
function turn(b, m) {
  const v = speedOf(b), h = Math.hypot(b.vx, b.vy) || 1, k = v / Math.sqrt(1 + m * m) / h;
  b.vx *= k; b.vy *= k; b.vz = m * v / Math.sqrt(1 + m * m);
}
const faster = (b, k) => { b.vx *= k; b.vy *= k; b.vz *= k; };
const slopeOf = b => clamp(b.vz / (Math.hypot(b.vx, b.vy) || 1), -2, 2);
// Turns the ball aside to go along (x, y), a share of the way, keeping its speed.
function aside(b, x, y, share) {
  const h = Math.hypot(b.vx, b.vy) || 1, far = Math.hypot(x, y) || 1, f = b.vx / h * (1 - share) + x / far * share, r = b.vy / h * (1 - share) + y / far * share, k = h / (Math.hypot(f, r) || 1);
  b.vx = f * k; b.vy = r * k;
}
// The game's help with a ball that just left the paddle: `find` is what gives the slope that lands it (returnSlope or
// serveSlope), `share` how much of the way it is turned to that.
const INSIDE = TABLE.W / 2 - .15, SLOWER = Array.from({ length: 20 }, (_, i) => .97 - i * .03), FASTER = [1.05, 1.1, 1.15, 1.2, 1.3, 1.4, 1.6];
// The same hit is worked out again each time the game is run on from before it, so the last few answers are kept: they
// only depend on what is asked.
const KNOWN = 8, known = new Map();
function helped(b, d, find, share, how) {
  if (!share) return;
  const key = JSON.stringify([b, d, find.name, share, how.line, how.tame]);
  if (!known.has(key)) {
    const to = { ...b };
    aimed(to, d, find, share, how);
    known.set(key, to);
    if (known.size > KNOWN) known.delete(known.keys().next().value);
  }
  Object.assign(b, known.get(key));
}
function aimed(b, d, find, share, { line, tame }) {
  const aim = pace => {
    const q = { ...b };
    let to;
    faster(q, pace);
    // Leaving at more than 45 degrees to the table's length, or backwards, is turned towards that first.
    if (q.vx * d < Math.abs(q.vy)) aside(q, d, q.vy > 0 ? 1 : -1, 1);
    for (let i = 0; i < 3; i++) {
      to = find(q, d); turn(q, to.slope);
      // Then towards the table's edge, if it comes down beside it: sidespin takes it there too.
      const end = to.at(q), y = clamp(end.y, -INSIDE, INSIDE);
      if (y === end.y) break;
      aside(q, q.vx, q.vy + (y - end.y) / Math.max(.5, (end.x - q.x) * d) * Math.abs(q.vx), 1);
    }
    return { q, to };
  };
  let best = aim(1);
  if (tame && !best.to.good) {
    let pace = 1, spare = best.to.spare;
    for (const p of [...SLOWER, ...FASTER]) {
      const { to } = aim(p);
      if (to.good) { pace = p; break; }
      if (to.spare > spare) { pace = p; spare = to.spare; }
    }
    best = aim(1 + (pace - 1) * tame);
  }
  const { q } = best, raw = slopeOf(b);
  faster(b, speedOf(q) / (speedOf(b) || 1));
  aside(b, q.vx, q.vy, line);
  turn(b, raw + (slopeOf(q) - raw) * share);
}

// What comes of a swing with the ball where it is now: the physics of the paddle, then the game's help.
// `off`: how far from the paddle's middle it was hit, 0 to 1 at the edge, which gives a duller ball.
const DULL = .3;
export function returned(ball, seat, { v, n }, rubber, help, off = 0) {
  const b = { ...ball }, d = dirOf(seat);
  strike(b, toTable(seat, n), toTable(seat, v), rubber);
  faster(b, Math.max(1 - DULL * off * off, Math.min(1, help.soft / Math.max(.1, speedOf(b)))));
  if (speedOf(b) < help.soft) faster(b, help.soft / Math.max(.1, speedOf(b)));
  helped(b, d, returnSlope, help.slope, help);
  return b;
}

// Where the ball now coming to `seat` will be, from when it is up on their side until it comes down again:
// [{ t, x, y, z }]. Empty if it won't get there.
// A ball the server threw up is theirs to hit once it comes down, until it is caught.
const EVERY = 8;
export const thrown = (s, seat) => s.tossed && s.by === seat;
export function flight(s, seat) {
  if (thrown(s, seat)) {
    const b = { ...s.ball }, path = [];
    for (let t = s.t; b.vz > 0 || b.z > TOSS.caught; t += EVERY) { if (b.vz <= 0) path.push({ t, x: b.x, y: b.y, z: b.z }); fly(b, EVERY / 1000); }
    return path;
  }
  if (!coming(s, seat)) return [];
  const a = JSON.parse(JSON.stringify(s)), path = [];
  a.robot = [false, false]; delete a.log;
  for (let i = 0; i < 400 && !a.dead; i++) {
    net.stepTo(a, a.t + EVERY);
    if (a.up === 1 && !a.dead) path.push({ t: a.t, x: a.ball.x, y: a.ball.y, z: a.ball.z });
  }
  return path;
}
// One flight is told from the next by the last thing that happened to the ball but bounce.
export const flightKey = s => { const e = s.ev.findLast(e => e.k === "hit" || e.k === "serve" || e.k === "toss" || e.k === "caught" || e.k === "point"); return e ? e.k + e.at : ""; };
// Where on its flight the ball is at time t, or null.
export function onPath(path, t) {
  if (!path.length || t < path[0].t || t > path[path.length - 1].t) return null;
  const i = Math.min(path.length - 2, Math.floor((t - path[0].t) / EVERY)), a = path[i], b = path[i + 1], k = b ? (t - a.t) / (b.t - a.t) : 0;
  return b ? { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k } : a;
}
// When the ball gets as deep as the paddle, which is at a.p and then b.p ({ t, p: place() }): between those
// two moments, or null. A paddle already past the ball when it comes up meets it there and then.
export function meets(path, seat, a, b) {
  if (!path.length || b.t < path[0].t) return null;
  const d = dirOf(seat), from = Math.max(a.t, path[0].t), first = onPath(path, from), last = onPath(path, b.t);
  if (!first || !last) return null;
  const at = t => b.t > a.t ? a.p[0] + (b.p[0] - a.p[0]) * (t - a.t) / (b.t - a.t) : b.p[0];
  const g0 = (first.x - at(from)) * d, g1 = (last.x - b.p[0]) * d;
  if (g0 <= 0) return a.t <= path[0].t ? from : null;
  return g1 > 0 ? null : from + (b.t - from) * g0 / (g0 - g1);
}

// Where a phone thinks the hand is can be off by more than a ball is wide, so the paddle leans towards the ball for the
// last moments before they meet, across and up only: when it is hit, how hard and which way it faces stay the player's.
// `now` is how far it leans already, [right, up] in m, `is` the hand's next place { t, at: place() } and dt the ms since
// the one before; gives how far it leans then. Smooth, so that it is never seen to jump.
const LEAN = { soon: 400, takes: 80 };       // ms before the ball is there that it starts, and in which it gets most of the way
export function lean(now, path, seat, is, dt, share) {
  const d = dirOf(seat), to = share ? path.find(p => (p.x - is.at[0]) * d <= 0) : null, near = to && to.t > is.t && to.t - is.t < LEAN.soon;
  const [, right, up] = near ? reach(seat, to) : [], [, r, u] = reach(seat, { x: is.at[0], y: is.at[1], z: is.at[2] });
  const aim = near ? [(right - r) * share, (up - u) * share] : [0, 0], k = 1 - Math.exp(-dt / LEAN.takes);
  return now.map((v, i) => v + (aim[i] - v) * k);
}

// How fast (m/s) a hand going at v swings at a thrown ball. People swing across as much as forward; drawing back is no swing.
export const swingOf = ([f, r]) => { const v = Math.hypot(f, r); return f < -v / 2 ? 0 : v; };

// When a serve's swing hits the ball they threw, once it has come down far enough: as the paddle gets through
// the ball's depth, or, if it never quite does, as the swing slows down again. One swing gives one moment: where
// the paddle was then, or at the end of the swing if the ball never came down to it (which the rules call too early).
export class ServeSwing {
  constructor() { this.end(); }
  end() { this.last = null; this.done = false; this.top = 0; }
  // The paddle's next place, { t, at: place(), v }; gives the place it hit from, or null.
  see(path, seat, is, high) {
    const b = onPath(path, is.t), v = swingOf(is.v);
    if (!b || v < TOSS.swing) { const early = this.done ? null : this.last; this.end(); return early; }
    if (this.done) return null;
    this.last = is; this.top = Math.max(this.top, v);
    const through = is.v[0] > 0 && (is.at[0] - b.x) * dirOf(seat) >= 0;
    if (b.z - is.at[2] > high || !through && v > this.top * SLOWING) return null;
    this.done = true;
    return is;
  }
}

// The server throws the ball up, to come down in front of their paddle.
function toss(s, h) {
  if (!holding(s, h.seat)) return;
  const b = s.ball, d = dirOf(h.seat), [x, y] = place(h.seat, [h.pf, h.pr, h.pu]), up = clamp(TOSS.lift + h.vu, ...TOSS.up), T = 2 * up / G;
  b.vx = (-d * (HALF + clamp(-x * d - TOSS.ahead - HALF, ...TOSS.behind)) - b.x) / T;
  b.vy = (clamp(y, -TABLE.W / 2, TABLE.W / 2) - b.y) / T;
  b.vz = up;
  s.tossed = true; s.serveAt = s.t;
  note(s, "toss", h.seat);
}

// The slope a serve hit from b towards d with b's speed and spin has most to spare at: it has to bounce on this side,
// clear the net and bounce on the other. { slope, good: one does,
// spare: by how much, at: where a ball ends }
const DOWN = Array.from({ length: 33 }, (_, i) => .6 - i * .05);
function serveSlope(b, d) {
  // Looked at along the way it goes, down the middle of the table, with its spin turned the same: a
  // slanting way to the net is longer.
  const v = speedOf(b), flat = Math.hypot(b.vx, b.vy) || 1, c = Math.max(.5, b.vx / flat * d), k = b.vy / flat * d;
  let best = null;
  for (const m of DOWN) {
    const h = v / Math.sqrt(1 + m * m), a = { ...b, x: b.x / c, y: 0, wx: c * b.wx + k * b.wy, wy: c * b.wy - k * b.wx, vx: d * h, vy: 0, vz: m * h };
    let spare = Infinity, own = false;
    for (let t = 0; t < 1.5; t += DT / 1000) {
      const { x } = a, met = move(a, DT / 1000);
      if (x * d < -HALF && a.x * d >= -HALF) spare = Math.min(spare, a.z - BALL.R);   // over the table's end, not under it
      if (x * d < 0 && a.x * d >= 0) spare = Math.min(spare, own ? a.z - TABLE.NET - BALL.R : -1);
      if (met === "table" && !own && a.x * d < 0) { own = true; spare = Math.min(spare, HALF + a.x * d, -a.x * d); }
      else if (met === "table") { spare = Math.min(spare, a.x * d < 0 ? -1 : (HALF - a.x * d) / 2, a.x * d); break; }
      else if (met || a.z < -.1) { spare = own && !met ? Math.min(spare, HALF - a.x * d) : -1; break; }
    }
    if (!best || spare > best.spare) best = { spare, slope: m, x: a.x, off: a.y };
  }
  // Where it ends, going the way it does: `off` is what its spin takes it aside.
  return { slope: best.slope, good: best.spare > .05, spare: best.spare, at: q => ({ x: best.x * c, y: q.y + q.vy / q.vx * (best.x * c - q.x) + best.off * c }) };
}

// The server's paddle goes through the ball they threw.
function serve(s, h) {
  const { seat } = h, b = s.ball, help = helpOf(h.toss ? EASIEST : s.help), at = place(seat, [h.pf, h.pr, h.pu]), d = dirOf(seat), sw = h.at - FOLLOW;
  const fast = swingOf([h.vf, h.vr]);
  if (b.vz > 0 || fast < TOSS.swing) return;                 // still going up, or not a swing
  const right = (b.y - at[1]) * d, up = b.z - at[2];
  if (Math.abs(right) > help.wide || up > help.high || up < -help.wide || Math.abs(b.x - at[0]) > Math.max(DEEP, help.wide)) { note(s, "air", seat, { right: Number(right.toFixed(2)), up: Number(up.toFixed(2)) }); return; }
  const v = [h.vf, h.vr, h.vu], n = [h.nf, h.nr, h.nu], next = { ...b };
  strike(next, toTable(seat, n), toTable(seat, v), rubberOf(s.rubber));
  faster(next, SERVE_PACE);
  if (speedOf(next) < Math.min(SERVE_SOFT, help.soft)) faster(next, SERVE_SOFT / Math.max(.1, speedOf(next)));
  if (help.serve) {
    next.z = Math.max(next.z, LOW);                          // dug out from below the table's edge
    helped(next, d, serveSlope, help.serve, { line: help.line, tame: help.calm });
  }
  s.ball = next;
  struck(s, seat, { off: Math.round(Math.sqrt(right * right + up * up) * 100), sw });
}

// A paddle that is as deep as the ball: it hits it if it is within reach.
function meet(s, h) {
  if (thrown(s, h.seat)) { serve(s, h); return; }
  const seat = h.seat, b = s.ball, help = helpOf(s.help), at = place(seat, [h.pf, h.pr, h.pu]), sw = h.at - FOLLOW;
  if (waiting(s) || !reachable(s, seat)) return;
  const d = dirOf(seat), right = (b.y - at[1]) * d, up = b.z - at[2], off = Math.sqrt(right * right + up * up);
  s.tried = true;
  if (off > help.reach || Math.abs(b.x - at[0]) > DEEP) { s.tally[seat].whiff++; note(s, "whiff", seat, { sw, right: Number(right.toFixed(2)), up: Number(up.toFixed(2)) }); return; }
  s.ball = returned(b, seat, { v: [h.vf, h.vr, h.vu], n: [h.nf, h.nr, h.nu] }, rubberOf(s.rubber), help, off / help.reach);
  s.tally[seat].hit++;
  struck(s, seat, { off: Math.round(off * 100), sw });
}

// The computer runs along its end to the ball and plays it at the top of its bounce.
function robot(s, seat) {
  const lv = levelOf(s.level[seat]), b = s.ball, d = dirOf(seat), mine = coming(s, seat);
  const want = clamp(mine ? b.y + b.vy * .2 : 0, -1.1, 1.1), max = lv.legs * DT / 1000;
  s.bot[seat] += clamp(want - s.bot[seat], -max, max);
  if (!reachable(s, seat) || b.vz > 0 && b.x * -d < HALF + .5 || Math.abs(b.y - s.bot[seat]) > .4) return;
  // Too much spin on the ball: topspin sends its shot long, backspin into the net, as they do anyone's.
  const { w: much = 0, top = 0 } = s.ev.findLast(e => e.k === "hit" && e.seat !== seat) || {}, odd = Math.max(0, much - lv.read) / MISREAD;
  const out = draw(s.t, seat) < lv.slip + odd, low = out && odd > 0 && top < 0, y = (draw(s.t, seat + 2) * 2 - 1) * lv.wide, x = low ? -.35 : out ? HALF + .35 : .75 + draw(s.t, seat + 4) * .35;
  const w = [0, d * lv.spin, 0], v = throwTo(b, w, { x: x * d, y }, lv.fly);
  [b.vx, b.vy, b.vz] = v; [b.wx, b.wy, b.wz] = w;
  struck(s, seat);
}

// The ball met the table, or fell past it.
function bounced(s) {
  const side = s.ball.x < 0 ? 0 : 1;
  note(s, "table", side);
  if (s.dead) return;
  if (side === s.by) { if (s.serve) s.serve = false; else point(s, 1 - s.by, "net"); }
  else if (s.serve) point(s, 1 - s.by, "net");
  else if (++s.up > 1) point(s, s.by, "missed");
}

// The ball is held up for the next serve.
function laid(s) {
  const by = server(s);
  s.dead = s.tossed = false; s.by = by; s.serve = true; s.up = 0; s.rally = 0; s.tried = false; s.ball = held(by);
}

function step(s) {
  s.t += DT;
  for (const seat of [0, 1]) if (s.robot[seat]) robot(s, seat);
  if (waiting(s)) { s.serveAt = s.t + START_MS; return; }
  if (s.dead && s.t > s.serveAt - TOSS_MS) laid(s);
  if (s.tossed) {
    fly(s.ball, DT / 1000);
    if (s.ball.vz < 0 && s.ball.z < TOSS.caught) { note(s, "caught", s.by); laid(s); s.serveAt = s.t + DT; }
    return;
  }
  if (!s.dead && s.t <= s.serveAt) {
    if (!s.robot[s.by]) { s.serveAt = s.t + DT; return; }    // a player's: until they throw it
    if (s.t === s.serveAt) {
      // Down on their own side, then over the net, deep enough to come out past the other end.
      const b = s.ball, d = dirOf(s.by);
      b.vx = d * 6.5; b.vz = -1.7; b.vy = -b.y * 1.2 + (draw(s.t, 9) - .5) * .5;
      note(s, "serve", s.by);
    }
    return;
  }
  if (s.ball.z < -TABLE.H + BALL.R) return;                 // on the floor
  const met = move(s.ball, DT / 1000), b = s.ball;
  if (met === "table") bounced(s);
  else if (met) note(s, met, s.by);
  if (b.z < -TABLE.H + BALL.R) { b.z = -TABLE.H; if (!s.dead) point(s, s.up ? s.by : 1 - s.by, s.up ? "missed" : b.x * dirOf(s.by) < 0 ? "net" : "out"); }
}

function apply(s, h) {
  if (s.robot[h.seat]) return false;
  (h.toss === 1 ? toss : meet)(s, h);
  return true;
}

export const net = shared({ dt: DT, fields: { pf: 2, pr: 2, pu: 2, vf: 2, vr: 2, vu: 2, nf: 2, nr: 2, nu: 2, toss: 0 }, early: EARLY, late: LATE, step, apply });
export const { stepTo, advance } = net;
// The paddle as hand.js has it when it meets the ball, as the action that tells the game; `at` on the host's
// clock, in the game's time (FOLLOW after the hand).
export const swung = ({ p, v, n }, at) => ({ t: "hit", at, pf: p[0], pr: p[1], pu: p[2], vf: v[0], vr: v[1], vu: v[2], nf: n[0], nr: n[1], nu: n[2], toss: 0 });
export const tossing = (hand, at) => ({ ...swung(hand, at), toss: 1 });
// The serve the game makes for a player who asks: the ball b of the path, hit from right there, an easy one.
export const served = (seat, b) => ({ ...swung({ p: reach(seat, b), v: [3, 0, .5], n: [1, 0, 0] }, b.t), toss: 2 });

// Actions, all from the seat whose side it is:
//   {t: "hit", at, pf, pr, pu, vf, vr, vu, nf, nr, nu}  the ball got as deep as that player's paddle at `at`,
//                                with the hand at p, the paddle at velocity v and looking along n
//   the same with toss: 1        they threw the ball up for their serve then
//   the same with toss: 2        the serve is hit for them, with all the help there is
//   {t: "ready"}                 their phone is allowed and faced: the serve waits for both
//   {t: "wait"}                  not any more: the point is played again once they are
//   {t: "robot"}                 the computer takes that side over
//   {t: "sync"}                  run the ball on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !(seat === 0 || seat === 1)) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (a.t === "ready") {
    if (g.ready[seat]) return null;
    const s = advance(g, Math.max(g.t, snap(now)));
    s.ready[seat] = true;
    return s;
  }
  if (a.t === "wait") {
    if (!g.ready[seat] || g.robot[seat]) return null;
    const s = advance(g, Math.max(g.t, snap(now)));
    if (s.done) return null;
    s.ready[seat] = false; s.serveAt = s.t + START_MS;
    laid(s);
    return s;
  }
  return a.t === "hit" && !g.robot[seat] ? net.enter(g, seat, a, now) : null;
}

export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  if (to <= g.t) return null;
  const s = advance(g, to);
  return to - g.t >= FOLD_EVERY || s.done || s.score[0] + s.score[1] > g.score[0] + g.score[1] ? s : null;
}

function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now)));
  const theirs = s.tossed || holding(s, seat);
  s.robot[seat] = s.ready[seat] = true; s.level[seat] = levelOf().id;
  if (theirs && s.by === seat) { laid(s); s.serveAt = s.t + TOSS_MS; }
  return s;
}
// A player who leaves hands their side to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
