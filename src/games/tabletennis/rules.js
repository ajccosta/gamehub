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
import { TABLE, BALL, G, RUBBERS, fly, step as move, strike, throwTo, landing, speedOf, spinOf, size } from "./physics.js";

const { t, msg, tr } = scope("tabletennis");

export const DT = 2;
const EARLY = 500, LATE = 3000, FOLD_LAG = 1000, FOLD_EVERY = 3000;
const START_MS = 2500, POINT_MS = 1800;    // before the first serve, and between points
const TOSS_MS = 700;                       // the ball is held up this long before the computer serves
// A player's own throw.
//   up       m/s it leaves the hand with: it is back down in about a second, time to draw back and swing
//   ahead    it comes down this far (m) in front of where the paddle was
//   behind   but always between these two distances (m) behind the table's end
//   caught   the height (m) at which a ball nobody hit is caught again
//   swing    m/s the hand needs, forward or across (swingOf), to serve it
export const TOSS = { up: 5, ahead: .12, behind: [.06, .6], caught: -.25, swing: .9 };
// The paddle in the game is where the hand was this long ago. Hearing of the hand takes about that long, so
// the paddle can be drawn where it is in the game, and the ball leaving it on time.
export const FOLLOW = 80;
const HAND = 1.3;                          // the paddle goes this much further, and so faster, than the hand
export const HOME = { back: .3, up: .24 }; // the paddle with the hand in the middle: behind the table's end, above it
const SLOWING = .8;                        // a swing this much below its fastest is past it
const LOW = .15;                           // m above the table from which a serve can still be made good
const DEEP = .45;                          // a phone may be this far off (m) about how deep the ball was met
const TOP_V = 22, TOP_W = 900;
const CLOCK_KEEP = 8;                      // the last things that happened, for the view's sounds and numbers
export const TARGETS = [5, 11, 21];

// The game's help with a return.
//   k       how much it steers the ball on to the table: 0 leaves it all to the physics
//   fly     seconds a steered ball takes over the net at the very fastest, so there's time to answer it
//   reach   how far (m) from the paddle's middle, across and up, it still hits the ball; a real one's is .08
//   lean    how much of the way from the hand to where the ball gets to the paddle goes there by itself
//   serve   the same as k, for a serve
//   high    how far (m) above the paddle a thrown ball can still be served: more is more time to hit it
//   wide    the same as reach, for a serve: a hand that just threw is not where the phone thinks it is
export const HELPS = [{ id: "lots", name: msg("Lots"), k: 1, fly: .42, reach: .3, lean: .5, serve: 1, high: .45, wide: .6, def: true }, { id: "some", name: msg("Some"), k: .55, fly: .34, reach: .2, lean: .25, serve: .9, high: .42, wide: .4 }, { id: "none", name: msg("None"), k: 0, fly: 0, reach: .12, lean: 0, serve: 0, high: .3, wide: .2 }];

// The computer's levels, weakest first.
//   fly     seconds its ball takes to the other side: less is faster
//   legs    m/s it moves along its end
//   wide    how far (m) from the middle it aims
//   slip    how often it puts one out
//   spin    rad/s of topspin it plays with
export const LEVELS = [
  { id: "gentle", name: "Gentle", fly: .78, legs: .9, wide: .2, slip: .1, spin: 20, def: true },
  { id: "steady", name: "Steady", fly: .66, legs: 1.3, wide: .4, slip: .06, spin: 60 },
  { id: "sharp", name: "Sharp", fly: .54, legs: 1.8, wide: .55, slip: .04, spin: 130 },
  { id: "pro", name: "Pro", fly: .44, legs: 2.6, wide: .62, slip: .02, spin: 220 },
];
const pickOf = list => id => list.find(l => l.id === id) || list.find(l => l.def);
const levelOf = pickOf(LEVELS), rubberOf = pickOf(RUBBERS);
export const helpOf = pickOf(HELPS);

const choice = list => () => list.map(l => [l.id, tr(l.name)]);
export const SETTINGS = [
  { key: "target", label: "Points to win", def: 5, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "help", label: "Help keeping the ball on the table", def: "lots", options: choice(HELPS), summary: v => t("help: {v}", { v: tr(helpOf(v).name).toLowerCase() }) },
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

function struck(s, seat, more) {
  const b = s.ball, cap = (keys, v, top) => { if (v > top) for (const k of keys) b[k] *= top / v; };
  cap(["vx", "vy", "vz"], speedOf(b), TOP_V); cap(["wx", "wy", "wz"], spinOf(b), TOP_W);
  s.serve = s.tossed; s.tossed = false;                      // a serve still has to bounce on this side
  s.by = seat; s.up = 0; s.rally++; s.tried = false;
  note(s, "hit", seat, { v: Number(speedOf(b).toFixed(1)), w: Math.round(spinOf(b)), ...more });
}

// What comes of a swing with the ball where it is now: the physics of the paddle, then the game's help.
export function returned(ball, seat, { v, n }, rubber, { k: help, fly: least }) {
  const b = { ...ball }, d = dirOf(seat);
  strike(b, toTable(seat, n), toTable(seat, v).map(c => c * HAND), rubber);
  if (help) {
    // Where it would come down, brought on to the other half, with the ball's own speed as far as it can.
    // It keeps the line it left the paddle on.
    const to = landing(b), x = clamp(to.x * d, .45, HALF - .2) * d, line = b.vx * d > .5 ? b.vy / b.vx * (x - b.x) : to.y - b.y;
    const y = clamp(b.y + line, -TABLE.W / 2 + .12, TABLE.W / 2 - .12);
    // Nearing the fastest little by little: a harder swing is always a faster ball.
    const T = clamp(Math.cbrt((Math.abs(x - b.x) / Math.max(1, size([b.vx, b.vy, 0]))) ** 3 + least ** 3), least, .85), aim = throwTo(b, [b.wx, b.wy, b.wz], { x, y }, T);
    b.vx += (aim[0] - b.vx) * help; b.vy += (aim[1] - b.vy) * help; b.vz += (aim[2] - b.vz) * help;
  }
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
  const b = s.ball, d = dirOf(h.seat), [x, y] = place(h.seat, [h.pf, h.pr, h.pu]), T = 2 * TOSS.up / G;
  b.vx = (-d * (HALF + clamp(-x * d - TOSS.ahead - HALF, ...TOSS.behind)) - b.x) / T;
  b.vy = (clamp(y, -TABLE.W / 2, TABLE.W / 2) - b.y) / T;
  b.vz = TOSS.up;
  s.tossed = true; s.serveAt = s.t;
  note(s, "toss", h.seat);
}

// The way to hit a ball at b towards d so that it bounces on this side, clears the net and bounces on the other:
// of the speeds down, the one with most to spare. `fast`: m/s along the table; `line`: m across for each along.
const DOWN = Array.from({ length: 31 }, (_, i) => 3 - i * .25);
export function serveAim(b, d, fast, line) {
  let best = null;
  for (const f of [0, -1, 1, -2, 2, -3, 3, -4, 4].map(o => fast + o)) {
    for (const vz of DOWN) {
      const a = { ...b, y: 0, vx: d * f, vy: 0, vz };
      let spare = Infinity, own = false, t = 0;
      for (; t < 1.5; t += DT / 1000) {
        const { x } = a, met = move(a, DT / 1000);
        if (x * d < -HALF && a.x * d >= -HALF) spare = Math.min(spare, a.z - BALL.R);   // over the table's end, not under it
        if (x * d < 0 && a.x * d >= 0) spare = Math.min(spare, own ? a.z - TABLE.NET - BALL.R : -1);
        if (met === "table" && !own && a.x * d < 0) { own = true; spare = Math.min(spare, HALF + a.x * d, -a.x * d); }
        else if (met === "table") { spare = Math.min(spare, a.x * d < 0 ? -1 : (HALF - a.x * d) / 2, a.x * d); break; }
        else if (met || a.z < -.1) { spare = -1; break; }
      }
      if (t < 1.5 && (!best || spare > best.spare)) best = { spare, vx: d * f, vz, t, off: a.y };
    }
    if (best && best.spare > .04) break;
  }
  const side = TABLE.W / 2 - .15, y = clamp(b.y + line * best.vx * best.t, -side, side);
  return [best.vx, (y - b.y - best.off) / best.t, best.vz];   // `off`: how far its spin takes it aside
}

// The server's paddle goes through the ball they threw.
function serve(s, h) {
  const { seat } = h, b = s.ball, help = h.toss ? HELPS[0] : helpOf(s.help), at = place(seat, [h.pf, h.pr, h.pu]), d = dirOf(seat), sw = h.at - FOLLOW;
  const fast = swingOf([h.vf, h.vr]);
  if (b.vz > 0 || fast < TOSS.swing) return;                 // still going up, or not a swing
  const right = (b.y - at[1]) * d, up = b.z - at[2];
  if (Math.abs(right) > help.wide || up > help.high || up < -help.wide || Math.abs(b.x - at[0]) > Math.max(DEEP, help.wide)) { note(s, "air", seat, { right: Number(right.toFixed(2)), up: Number(up.toFixed(2)) }); return; }
  const v = [h.vf, h.vr, h.vu], n = [h.nf, h.nr, h.nu], next = { ...b };
  strike(next, toTable(seat, n), toTable(seat, v).map(c => c * HAND), rubberOf(s.rubber));
  if (help.serve) {
    next.z = Math.max(next.z, LOW);                          // dug out from below the table's edge
    const spin = spinOf(next), most = Math.min(1, 120 / Math.max(1, spin));
    for (const k of ["wx", "wy", "wz"]) next[k] *= 1 - (1 - most) * help.serve;
    const aim = serveAim(next, d, clamp(4.5 + .45 * HAND * fast, 5, 7.5), next.vx * d > .5 ? clamp(next.vy / next.vx, -.4, .4) : 0);
    ["vx", "vy", "vz"].forEach((k, i) => { next[k] += (aim[i] - next[k]) * help.serve; });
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
  s.ball = returned(b, seat, { v: [h.vf, h.vr, h.vu], n: [h.nf, h.nr, h.nu] }, rubberOf(s.rubber), help);
  s.tally[seat].hit++;
  struck(s, seat, { off: Math.round(off * 100), sw });
}

// The computer runs along its end to the ball and plays it at the top of its bounce.
function robot(s, seat) {
  const lv = levelOf(s.level[seat]), b = s.ball, d = dirOf(seat), mine = coming(s, seat);
  const want = clamp(mine ? b.y + b.vy * .2 : 0, -1.1, 1.1), max = lv.legs * DT / 1000;
  s.bot[seat] += clamp(want - s.bot[seat], -max, max);
  if (!reachable(s, seat) || b.vz > 0 && b.x * -d < HALF + .5 || Math.abs(b.y - s.bot[seat]) > .4) return;
  const out = draw(s.t, seat) < lv.slip, y = (draw(s.t, seat + 2) * 2 - 1) * lv.wide, x = out ? HALF + .35 : .75 + draw(s.t, seat + 4) * .35;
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
