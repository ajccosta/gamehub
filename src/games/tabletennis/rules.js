// Table tennis with phones as paddles: the rally, the score and the computer player, as pure functions.
// A prototype, to find out whether swinging a phone feels right (README of this folder: ./TRY.md).
//
// The ball is simulated (physics.js) in fixed steps of DT ms from the state's time s.t. A phone finds its
// player's swing by itself (swing.js) and sends when it was fastest, how fast and which way the paddle
// looked; the swing goes in the state's log and is taken in at its own time, so what the network does to it
// makes no difference (../../shared.js). A phone can't tell where it is in the room, so the paddle is
// always taken to the ball: the player's are the moment, the swing and the angle.
//
// Side 0 plays at x < 0 and side 1 at x > 0 (physics.js has the axes). A swing's numbers are from its
// player's own point of view: forward to the net, right, up.
import { scope } from "../../i18n.js";
import { shared } from "../../shared.js";
import { TABLE, BALL, G, RUBBERS, step as move, strike, throwTo, landing, speedOf, spinOf, size } from "./physics.js";

const { t, msg, tr } = scope("tabletennis");

export const DT = 2;
const EARLY = 500, LATE = 3000, FOLD_LAG = 1000, FOLD_EVERY = 3000;
const START_MS = 2500, POINT_MS = 1800;    // before the first serve, and between points
export const TOSS_MS = 700;                // the ball is held up this long before a serve
// A swing meets the ball this long after the hand was fastest. Finding a swing and sending it takes about
// that long, so the ball can be drawn leaving the paddle on time instead of being taken back.
export const FOLLOW = 100;
const HOLD = 160;                          // a swing this much (ms) too early still meets the ball when it's up
const HAND = 1.6;                          // a paddle's middle goes this much faster than the phone in the hand
const TOP_V = 22, TOP_W = 900;
const CLOCK_KEEP = 8;                      // the last things that happened, for the view's sounds and numbers
export const TARGETS = [5, 11, 21];

// The game's help with a return.
//   k       how much it steers the ball on to the table: 0 leaves it all to the physics
//   fly     seconds a steered ball takes over the net at least, so there's time to answer it
export const HELPS = [{ id: "lots", name: msg("Lots"), k: 1, fly: .7, def: true }, { id: "some", name: msg("Some"), k: .55, fly: .5 }, { id: "none", name: msg("None"), k: 0, fly: 0 }];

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
const levelOf = pickOf(LEVELS), rubberOf = pickOf(RUBBERS), helpOf = pickOf(HELPS);

const choice = list => () => list.map(l => [l.id, tr(l.name)]);
export const SETTINGS = [
  { key: "target", label: "Points to win", def: 5, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "help", label: "Help keeping the ball on the table", def: "lots", options: choice(HELPS), summary: v => t("help: {v}", { v: tr(helpOf(v).name).toLowerCase() }) },
  { key: "rubber", label: "Rubber", def: "allround", options: choice(RUBBERS), summary: v => tr(rubberOf(v).name).toLowerCase() },
];

export const snap = ms => Math.floor(ms / DT) * DT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dirOf = side => side === 0 ? 1 : -1;            // which way (in x) a side plays
export const toTable = (side, [f, r, u]) => { const d = dirOf(side); return [d * f, d * r, u]; };
const HALF = TABLE.L / 2;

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
    dead: false,    // the point is over and the ball only rolls on
    rally: 0, bot: [0, 0], sw: [null, null],
    tally: [0, 1].map(() => ({ hit: 0, whiff: 0, idle: 0, none: 0 })),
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

// Up on its side of the table and within an arm of it.
function reachable(s, seat) {
  const b = s.ball;
  return !s.dead && !s.serve && s.t > s.serveAt && s.by !== seat && s.up === 1 && b.x * dirOf(seat) < 0 && Math.abs(b.x) < HALF + 1.3 && Math.abs(b.y) < 1.4 && b.z > -.5;
}
export const waiting = s => s.ready.includes(false);
const coming = (s, seat) => !s.dead && s.t > s.serveAt && s.by !== seat;

function struck(s, seat, more) {
  const b = s.ball, cap = (keys, v, top) => { if (v > top) for (const k of keys) b[k] *= top / v; };
  cap(["vx", "vy", "vz"], speedOf(b), TOP_V); cap(["wx", "wy", "wz"], spinOf(b), TOP_W);
  s.by = seat; s.up = 0; s.serve = false; s.rally++; s.tried = false;
  note(s, "hit", seat, { v: Number(speedOf(b).toFixed(1)), w: Math.round(spinOf(b)), ...more });
}

// What comes of a swing with the ball where it is now: the physics of the paddle, then the game's help.
export function returned(ball, seat, { v, n }, rubber, { k: help, fly }) {
  const b = { ...ball }, d = dirOf(seat);
  strike(b, toTable(seat, n), toTable(seat, v).map(c => c * HAND), rubber);
  if (help) {
    // Where it would come down, brought on to the other half, with the ball's own speed as far as it can.
    const to = landing(b), x = clamp(to.x * d, .45, HALF - .2) * d, y = clamp(to.y, -TABLE.W / 2 + .12, TABLE.W / 2 - .12);
    const T = clamp(Math.abs(x - b.x) / Math.max(1, size([b.vx, b.vy, 0])), fly, .85), aim = throwTo(b, [b.wx, b.wy, b.wz], { x, y }, T);
    b.vx += (aim[0] - b.vx) * help; b.vy += (aim[1] - b.vy) * help; b.vz += (aim[2] - b.vz) * help;
  }
  return b;
}

// A swing that has got to where it meets the ball: takes it, waits a little for it, or hits air.
function meet(s, seat) {
  const sw = s.sw[seat], due = sw.at + FOLLOW, b = s.ball;
  if (s.t < due) return;
  if (waiting(s)) { s.sw[seat] = null; return; }           // trying the paddle out
  if (reachable(s, seat)) {
    const off = Math.round(due - s.t - b.vz / G * 1000);      // against the top of the bounce: + is late
    s.ball = returned(b, seat, sw, rubberOf(s.rubber), helpOf(s.help));
    s.tally[seat].hit++; s.sw[seat] = null;
    struck(s, seat, { off, sw: sw.at });
  } else if (s.t > due + HOLD || !coming(s, seat)) {
    const k = coming(s, seat) ? "whiff" : "idle";
    s.tally[seat][k]++; s.sw[seat] = null;
    note(s, k, seat, { sw: sw.at });
  }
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

function step(s) {
  s.t += DT;
  for (const seat of [0, 1]) if (s.robot[seat]) robot(s, seat);
  for (const seat of [0, 1]) if (s.sw[seat]) meet(s, seat);
  if (waiting(s)) { s.serveAt = s.t + START_MS; return; }
  if (s.dead && s.t > s.serveAt - TOSS_MS) {
    const by = server(s);
    s.dead = false; s.by = by; s.serve = true; s.up = 0; s.rally = 0; s.tried = false; s.ball = held(by);
  }
  if (!s.dead && s.t <= s.serveAt) {
    if (s.t === s.serveAt) {
      // Down on their own side, then over the net to the middle of the other.
      const b = s.ball, d = dirOf(s.by);
      b.vx = d * 5; b.vz = -1.5; b.vy = -b.y * 1.2 + (draw(s.t, 9) - .5) * .5;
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
  s.sw[h.seat] = { at: h.at, v: [h.vf, h.vr, h.vu], n: [h.nf, h.nr, h.nu] };
  s.tried = coming(s, h.seat) || s.tried;
  return true;
}

export const net = shared({ dt: DT, fields: { vf: 2, vr: 2, vu: 2, nf: 2, nr: 2, nu: 2 }, early: EARLY, late: LATE, step, apply });
export const { stepTo, advance } = net;
// A swing as swing.js finds it, as the action that tells the game; `at` on the host's clock.
export const swung = ({ v, n }, at) => ({ t: "hit", at, vf: v[0], vr: v[1], vu: v[2], nf: n[0], nr: n[1], nu: n[2] });

// Actions, all from the seat whose side it is:
//   {t: "hit", at, vf, vr, vu, nf, nr, nu}  that player's swing was fastest at `at`, at velocity v with the
//                                paddle looking along n; it counts whether or not there was a ball
//   {t: "ready"}                 their phone is allowed and faced: the serve waits for both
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
  s.robot[seat] = s.ready[seat] = true; s.sw[seat] = null; s.level[seat] = levelOf().id;
  return s;
}
// A player who leaves hands their side to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
