// Espinho: one-on-one volleyball between two floppy puppets, with a spear for a net. Pure functions over
// plain JSON, run in fixed steps: a state plus the control changes in it (`inputs`) always runs on to the
// same later state, on every device, so the view can run ahead of the host.
//
// Lengths are court units (30 to a metre), y grows downwards, speeds are units a second.
//   p[i]   {q: [[x, y, vx, vy], …] by joint (JOINTS), d, u, k, f: the controls held, sv: a serve asked for}
//   ball   {x, y, vx, vy, held: the seat holding it or -1, by: who touched it last, off: until when it
//           passes through its server}
//   n[i]   touches since the ball came over; touchAt[i] when the last one counted
//   ph     "serve" | "play" | "over" (a point was won: slow motion), since phAt
//   traps  the bone-breakers flying about: {v: whom they're after, x, y, at, until}
import { scope } from "../../i18n.js";
const { t: tx } = scope("espinho");

export const DT = 20;                      // ms a step
const SUB = 2, ITER = 5;                   // physics passes in a step, and joint passes in each
export const PACE = 15 / 14;                  // the court's clock runs a little faster than the wall's
export const SLOW = 1 / 7;                   // and this much of it after a point
export const COURT = { left: -215, right: 840, floor: 355, top: -330, sky: -850, net: 320, tip: 206 };
export const BALL = 15, TRAP = 18;         // radii
export const BUTTON = { top: -280, bottom: -210, out: 7 };   // on both side walls
export const HATCH = [{ x: 105, y: -120 }, { x: 525, y: -120 }];
const GRAVITY = 300, REACH = [274, 368];   // how near the net each head can go
const HEAD_LOW = 252;                      // puppets hang from their head, which goes no lower than this
export const HOME = [100, 500];

const RUN = 445, AIR_RUN = 300;            // sideways speed of the hip on the ground, of the head in the air
const HIGH = 200, STAND = 296;             // a head above HIGH steers by the head; a hip below STAND can jump
const JUMP = 365, SLAM = 2000, STOP = 5;
const POP = 300;                           // every counted touch also sends the ball up this much faster
const VMAX = [450, 600];
export const SERVE = { vx: 210, vy: -150, clock: 6000 };   // clock: ms to serve in
const COOL = 200, OVER = 2000, LOCK = 2000;
export const TOUCHES = 3;
const FX = 900;

const FOLD_LAG = 1000, FOLD_EVERY = 2000, LATE = 900, EARLY = 500, MAX_INPUTS = 400;

// ---- The puppet ---------------------------------------------------------------------------------

// Every joint: where it is from the top of a puppet standing with its arms out, and its weight.
export const JOINTS = {
  head: [0, 2, .35], chest: [0, 16, .3], hip: [0, 50, .4],
  elbowL: [-33, 18, .22], handL: [-57, 18, .14], elbowR: [33, 18, .22], handR: [57, 18, .14],
  kneeL: [-7, 80, .3], footL: [-8, 101, .2], kneeR: [7, 80, .3], footR: [8, 101, .2],
};
const NAMES = Object.keys(JOINTS), REST = Object.values(JOINTS);
export const J = Object.fromEntries(NAMES.map((k, i) => [k, i]));
const hypot = (x, y) => Math.sqrt(x * x + y * y);
const apart = (a, b) => hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1]);
// The parts between them: r thick for the ball, which springs off with `spring`.
export const PARTS = [
  { k: "torso", a: J.chest, b: J.hip, r: 10, spring: 1 },
  { k: "armL", a: J.chest, b: J.elbowL, r: 4, spring: 1 }, { k: "foreL", a: J.elbowL, b: J.handL, r: 4, spring: 1 },
  { k: "armR", a: J.chest, b: J.elbowR, r: 4, spring: 1 }, { k: "foreR", a: J.elbowR, b: J.handR, r: 4, spring: 1 },
  { k: "thighL", a: J.hip, b: J.kneeL, r: 5, spring: 1 }, { k: "shinL", a: J.kneeL, b: J.footL, r: 5, spring: 1 },
  { k: "thighR", a: J.hip, b: J.kneeR, r: 5, spring: 1 }, { k: "shinR", a: J.kneeR, b: J.footR, r: 5, spring: 1 },
  { k: "head", a: J.head, b: J.head, r: 10, spring: 1.2 },
];
for (const p of PARTS) p.len = apart(p.a, p.b);
const TIES = [[J.head, J.chest], ...PARTS.filter(p => p.a !== p.b).map(p => [p.a, p.b])].map(([a, b]) => [a, b, apart(a, b)]);
// Joints bend only so far: the least distance between two joints that share a third.
const BENDS = [["head", "hip", .9], ["chest", "handL", .5], ["chest", "handR", .5], ["hip", "footL", .93], ["hip", "footR", .93],
  ["chest", "kneeL", .9], ["chest", "kneeR", .9], ["elbowL", "elbowR", .4], ["kneeL", "kneeR", 1]]
  .map(([a, b, k]) => [J[a], J[b], apart(J[a], J[b]) * k]);

const puppet = x => REST.map(([dx, dy]) => [x + dx, 250 + dy, 0, 0]);

// ---- Opponents ----------------------------------------------------------------------------------

// The computer's levels: how hard it can run (`push`, against a player's 1), how far off (units) it can
// judge the ball, what a point against it is worth, and the bone-breakers of a match against it: speed
// and life after [the player, the computer], and how their speed goes with their age (s).
const steady = () => 1;
export const LEVELS = [
  { id: "l1", name: "Level 1", worth: 1, push: .5, off: 80, speed: [39, 39], life: [15, 20], burst: steady },
  { id: "l2", name: "Level 2", worth: 2, push: .7, off: 55, speed: [45, 39], life: [30, 25], burst: a => a < 1 ? 2 : 1, def: true },
  { id: "l3", name: "Level 3", worth: 3, push: .9, off: 34, speed: [51, 39], life: [40, 25], burst: a => a < 1 ? 2 : 1 },
  { id: "l4", name: "Level 4", worth: 4, push: 1.15, off: 14, speed: [60, 60], life: [50, 25], burst: a => a < 1 ? 5 : Math.floor(a) % 3 === 0 ? 2.5 : 1 },
  { id: "l5", name: "Level 5", worth: 5, push: 1.4, off: 0, speed: [90, 90], life: [60, 25], burst: a => Math.floor(a) % 3 === 0 ? 2.5 : 1, first: true },
];
const DUEL = { speed: [60, 60], life: [50, 50], burst: steady };
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);
// The level of a match with one computer in it; between two people, or two computers, the DUEL's.
const matchLevel = s => s.robot[0] === s.robot[1] ? DUEL : levelOf(s.level[s.robot[0] ? 0 : 1]);

export const TARGETS = [5, 10, 15];
export const SETTINGS = [
  { key: "target", label: "Play to", def: 10, options: () => TARGETS.map(n => [n, tx("{n} points", { n })]), summary: n => tx("first to {n}", { n }) },
  { key: "traps", label: "Bone-breakers", def: 1, options: () => [[1, tx("On")], [0, tx("Off")]], summary: v => +v ? tx("bone-breakers") : tx("no bone-breakers") },
];

const clone = g => JSON.parse(JSON.stringify(g));
export const snap = (t, k = DT) => Math.floor(t / k) * k;
const r3 = v => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

// A number in 0..1 that every device draws the same from the seed, the time and k.
function draw(seed, t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9) ^ seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- A new game ---------------------------------------------------------------------------------

// Players with `ai` ({level}) are computer seats from the lobby; a player alone gets one to play.
export function newGame(players, settings, now) {
  const t = snap(now), all = players.map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const s = {
    seed: Math.floor(now) % 2147483647, t, players: all,
    target: TARGETS.includes(+settings.target) ? +settings.target : 10, traps: [], armed: !("traps" in settings) || !!+settings.traps,
    robot: all.map(p => !!(p.ai || p.computer)), level: all.map(p => levelOf(p.ai && p.ai.level).id),
    p: all.map(() => ({ q: [], d: 0, u: false, k: false, f: false, sv: false })),
    ball: null, n: [0, 0], touchAt: [0, 0], lockTo: 0, score: [0, 0], pts: [0, 0],
    ph: "serve", phAt: t, server: 0, won: -1, why: "", fx: [], inputs: [], last: all.map(() => 0), done: false, winner: -1,
  };
  rally(s, 0);
  if (s.armed && matchLevel(s).first) release(s, s.robot[0] ? 1 : 0);
  return s;
}

// Everyone back in place, the ball in `server`'s hand.
function rally(s, server) {
  s.p.forEach((p, i) => { p.q = puppet(HOME[i]); p.sv = false; });
  s.ball = { x: 0, y: 0, vx: 0, vy: 0, held: server, by: -1, off: 0 };
  s.n = [0, 0]; s.touchAt = [0, 0]; s.server = server; s.won = -1; s.why = "";
  s.ph = "serve"; s.phAt = s.t;
  carry(s);
}
// The hand nearer the net holds the ball.
const palm = (s, i) => s.p[i].q[i ? J.handL : J.handR];
function carry(s) {
  const b = s.ball, h = palm(s, b.held);
  b.x = h[0]; b.y = h[1]; b.vx = h[2]; b.vy = h[3];
}

// ---- Running the match on -----------------------------------------------------------------------

export function stepTo(s, to) {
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
// Whether the host has yet to take control change `a`.
export const lacks = (g, a) => a.id > g.last[a.s];
const byTime = (a, b) => a.at - b.at || a.s - b.s || a.id - b.id;

const note = (s, k, x, y, more) => { s.fx.push({ k, at: s.t, x: Math.round(x), y: Math.round(y), ...more }); };

function step(s) {
  while (s.inputs.length && s.inputs[0].at <= s.t) applyInput(s, s.inputs.shift());
  s.fx = s.fx.filter(e => s.t - e.at < FX);
  s.robot.forEach((r, i) => { if (r) robot(s, i); });
  const h = DT / 1000 * PACE * (s.ph === "over" ? SLOW : 1) / SUB;
  if (s.ph !== "over") s.p.forEach((p, i) => { if (p.sv) { p.sv = false; serve(s, i); } });
  s.p.forEach((p, i) => drive(p, i, h * SUB));
  for (let n = 0; n < SUB; n++) {
    for (const o of s.traps) fly(s, o, h);
    s.p.forEach((p, i) => swing(s, p.q, i, h));
    if (s.ball.held >= 0) carry(s); else throwOn(s, h);
  }
  const over = s.traps.filter(o => s.t >= o.until);
  for (const o of over) note(s, "boom", o.x, o.y);
  if (over.length) s.traps = s.traps.filter(o => s.t < o.until);
  s.t += DT;
  if (s.ph === "serve" && s.t - s.phAt >= SERVE.clock) point(s, 1 - s.server, "clock");
  else if (s.ph === "over" && s.t - s.phAt >= OVER) {
    if (s.score[s.won] >= s.target) { s.done = true; s.winner = s.won; }
    else rally(s, s.won);
  }
  // Rounded every step, so a state that went through a message runs on exactly like one that didn't.
  for (const p of s.p) for (const j of p.q) for (let c = 0; c < 4; c++) j[c] = r3(j[c]);
  const b = s.ball;
  b.x = r3(b.x); b.y = r3(b.y); b.vx = r3(b.vx); b.vy = r3(b.vy);
  for (const o of s.traps) { o.x = r3(o.x); o.y = r3(o.y); }
}

function applyInput(s, a) {
  const p = s.p[a.s];
  if (!p || s.robot[a.s]) return;
  if (a.f && !p.f) p.sv = true;
  p.d = a.d; p.u = a.u; p.k = a.k; p.f = a.f;
  s.last[a.s] = Math.max(s.last[a.s], a.id);
}

// ---- Moving a puppet ----------------------------------------------------------------------------

// What the controls do to the body: a tug on the hip (on the head, up in the air), a leap along the
// back, a push down on the legs. Everything else just swings along.
function drive(p, seat, h) {
  const q = p.q, head = q[J.head], hip = q[J.hip], run = p.d * (p.push || 1);
  if (p.d) {
    if (head[1] < HIGH) head[2] = run * RUN;
    else { hip[2] = run * RUN; hip[3] = 0; }
  } else if (head[1] > HIGH) for (const j of q) j[2] -= j[2] * Math.min(1, STOP * h);
  if (p.u && hip[1] > STAND && head[1] > HEAD_LOW - 12) {
    const x = head[0] - hip[0], y = head[1] - hip[1], l = hypot(x, y) || 1;
    for (const j of q) { j[2] += x / l * JUMP * .8; j[3] = Math.min(0, j[3] * .2) + (y / l * .8 - .2) * JUMP; }
  }
  if (p.k) for (const j of [J.kneeL, J.footL, J.kneeR, J.footR]) q[j][3] += SLAM * h;
}

function pull(q, [a, b, len], least) {
  const A = q[a], B = q[b], dx = B[0] - A[0], dy = B[1] - A[1], l = hypot(dx, dy) || .001;
  if (least && l >= len) return;
  const wa = 1 / REST[a][2], wb = 1 / REST[b][2], k = (l - len) / l / (wa + wb) * .9;
  A[0] += dx * k * wa; A[1] += dy * k * wa; B[0] -= dx * k * wb; B[1] -= dy * k * wb;
}

const was = REST.map(() => [0, 0]);
function swing(s, q, seat, h) {
  q.forEach((j, i) => {
    was[i][0] = j[0]; was[i][1] = j[1];
    j[3] += GRAVITY * h;
    j[0] += j[2] * h; j[1] += j[3] * h;
  });
  for (let k = 0; k < ITER; k++) {
    for (const tie of TIES) pull(q, tie);
    for (const bend of BENDS) pull(q, bend, true);
    q.forEach((j, i) => bound(s, j, i, seat));
  }
  // The spear snags whatever limb hangs across it: it drags through slowly.
  q.forEach((j, i) => {
    if (j[1] > COURT.tip && Math.abs(was[i][0] - COURT.net) < 6) j[0] = clamp(j[0], was[i][0] - 90 * h, was[i][0] + 90 * h);
    j[2] = clamp((j[0] - was[i][0]) / h, -1500, 1500); j[3] = clamp((j[1] - was[i][1]) / h, -1500, 1500);
  });
}
function bound(s, j, i, seat) {
  for (const o of s.traps) {
    const dx = j[0] - o.x, dy = j[1] - o.y, l = hypot(dx, dy) || .001, r = TRAP + (i === J.head || i === J.chest || i === J.hip ? 9 : 4);
    if (l < r) { j[0] = o.x + dx / l * r; j[1] = o.y + dy / l * r; }
  }
  const lo = COURT.left + 6, hi = COURT.right - 6;
  j[0] = clamp(j[0], i === J.head && seat ? REACH[1] : lo, i === J.head && !seat ? REACH[0] : hi);
  j[1] = clamp(j[1], COURT.sky, i === J.head ? HEAD_LOW : COURT.floor - 4);
}

// ---- The ball -----------------------------------------------------------------------------------

function serve(s, i) {
  const b = s.ball, side = i ? -1 : 1;
  if (s.ph !== "serve" || b.held !== i || (b.x - COURT.net) * side > 0) return;
  b.held = -1; b.by = i; b.off = s.t + 400;
  b.vx = clamp(b.vx * .5 + SERVE.vx * side, -VMAX[0], VMAX[0]); b.vy = clamp(b.vy * .5 + SERVE.vy, -VMAX[1], VMAX[1]);
  // The server has had their touches until the ball comes back.
  s.n[i] = TOUCHES; s.touchAt[i] = s.t;
  s.ph = "play"; s.phAt = s.t;
  note(s, "serve", b.x, b.y, { seat: i });
}

function throwOn(s, h) {
  const b = s.ball;
  b.vy += GRAVITY * h;
  b.vx = clamp(b.vx, -VMAX[0], VMAX[0]); b.vy = clamp(b.vy, -VMAX[1], VMAX[1]);
  b.x += b.vx * h; b.y += b.vy * h;
  s.p.forEach((p, i) => { if (s.t >= b.off || i !== b.by) strike(s, p.q, i); });
  for (const o of s.traps) bounce(b, o.x, o.y, TRAP, 0, 0, 1);
  if (b.y > COURT.tip - BALL && bounce(b, COURT.net, Math.max(b.y, COURT.tip), 1, 0, 0, 1)) { b.vx *= .6; thud(s); }
  const wall = b.x < COURT.left + BALL ? 1 : b.x > COURT.right - BALL ? -1 : 0;
  const near = BUTTON.out + BALL, side = b.x < COURT.net ? 0 : 1;
  if (b.y > BUTTON.top && b.y < BUTTON.bottom && (side ? COURT.right - b.x < near && b.vx > 0 : b.x - COURT.left < near && b.vx < 0)) {
    b.x = side ? COURT.right - near : COURT.left + near; b.vx *= -.4;
    press(s, side);
  } else if (wall) { b.x = wall > 0 ? COURT.left + BALL : COURT.right - BALL; b.vx = Math.abs(b.vx) * wall * .6; thud(s); }
  if (b.y < COURT.sky + BALL) { b.y = COURT.sky + BALL; b.vy = Math.abs(b.vy); }
  if (b.y > COURT.floor - BALL) {
    b.y = COURT.floor - BALL; b.vy = -Math.abs(b.vy) * .8;
    if (s.ph === "play") point(s, b.x < COURT.net ? 1 : 0, "floor");
    else if (b.vy < -40) thud(s);
  }
}
const thud = s => { const e = s.fx.find(e => e.k === "thud" && s.t - e.at < 120); if (!e) note(s, "thud", s.ball.x, s.ball.y); };

// Springs the ball off a circle of radius r at (x, y) moving at (vx, vy); returns how hard they met, or 0.
function bounce(b, x, y, r, vx, vy, spring) {
  const dx = b.x - x, dy = b.y - y, l = hypot(dx, dy) || .001;
  if (l >= r + BALL) return 0;
  const nx = dx / l, ny = dy / l, v = (b.vx - vx) * nx + (b.vy - vy) * ny;
  b.x = x + nx * (r + BALL); b.y = y + ny * (r + BALL);
  if (v >= 0) return .001;
  b.vx -= nx * v * (1 + spring) * .85; b.vy -= ny * v * (1 + spring) * .85;
  return -v;
}

// The ball against one puppet's body, part by part.
function strike(s, q, seat) {
  const b = s.ball;
  if (Math.abs(b.x - q[J.chest][0]) > 140 || Math.abs(b.y - q[J.chest][1]) > 170) return;
  let hit = 0;
  for (const { a, b: e, r, spring } of PARTS) {
    const A = q[a], B = q[e], ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey;
    const u = l2 ? clamp(((b.x - A[0]) * ex + (b.y - A[1]) * ey) / l2, 0, 1) : 0;
    const bx = b.vx, by = b.vy;
    const hard = bounce(b, A[0] + ex * u, A[1] + ey * u, r, A[2] + (B[2] - A[2]) * u, A[3] + (B[3] - A[3]) * u, spring);
    if (!hard) continue;
    hit = Math.max(hit, hard);
    // The limb takes the knock the other way.
    const kx = (bx - b.vx) * .25, ky = (by - b.vy) * .25;
    A[2] += kx * (1 - u); A[3] += ky * (1 - u); B[2] += kx * u; B[3] += ky * u;
  }
  if (hit && s.ph === "play") touched(s, seat, hit);
}

function touched(s, seat, hard) {
  const b = s.ball;
  b.by = seat;
  if (s.t - s.touchAt[seat] < COOL) return;
  s.touchAt[seat] = s.t;
  s.n[seat]++; s.n[1 - seat] = 0;
  b.vy -= POP;
  note(s, "hit", b.x, b.y, { seat, hard: Math.round(hard) });
  if (s.n[seat] > TOUCHES) point(s, 1 - seat, "touches");
}

// `why`: "floor", "touches" (a fourth one) or "clock" (never served).
function point(s, seat, why) {
  s.score[seat]++; s.won = seat; s.why = why; s.ph = "over"; s.phAt = s.t;
  if (s.ball.held >= 0) { s.ball.held = -1; s.ball.off = 0; }
  const foe = 1 - seat;
  if (s.robot[0] !== s.robot[1]) { const w = levelOf(s.level[s.robot[0] ? 0 : 1]).worth; s.pts[seat] += 100 * w; s.pts[foe] -= 25 * w; }
  note(s, "point", s.ball.x, s.ball.y, { seat, why });
}

// ---- Bone-breakers ------------------------------------------------------------------------------

// The button on side `side` was hit: a trap opens over the player there.
function press(s, side) {
  thud(s);
  if (!s.armed || s.t < s.lockTo || s.ph !== "play") return;
  s.lockTo = s.t + LOCK;
  note(s, "button", s.ball.x, s.ball.y, { seat: side });
  release(s, side);
}
const statsFor = (s, v) => { const l = matchLevel(s), k = s.robot[v] ? 1 : 0; return { speed: l.speed[k], life: l.life[k] * 1000, burst: l.burst }; };
function release(s, v) {
  s.traps.push({ v, x: HATCH[v].x, y: HATCH[v].y, at: s.t, until: s.t + statsFor(s, v).life });
}
// It makes straight for its player, whatever is in the way.
function fly(s, o, h) {
  const { speed, burst } = statsFor(s, o.v), q = s.p[o.v].q;
  const dx = q[J.chest][0] - o.x, dy = q[J.head][1] - o.y, l = hypot(dx, dy), go = speed * burst((s.t - o.at) / 1000) * h;
  if (l > go) { o.x += dx / l * go; o.y += dy / l * go; }
}

// ---- The computer -------------------------------------------------------------------------------

// Plays from where the ball is, as a person would, seen as if it always stood on the right.
function robot(s, i) {
  const p = s.p[i], b = s.ball, m = i ? 1 : -1, at = x => (x - COURT.net) * m;
  const level = levelOf(s.level[i]), head = p.q[J.head], x = at(head[0]), bx = at(b.x), vx = b.vx * m;
  p.d = 0; p.u = false; p.k = false; p.f = false; p.push = level.push;
  const go = (to, slack = 8) => { const d = to - x; if (Math.abs(d) > slack) p.d = (d > 0 ? 1 : -1) * m; p.push = level.push * clamp(Math.abs(d) / 60, .25, 1); };
  if (s.ph === "over") return;
  if (s.ph === "serve") {
    const age = s.t - s.phAt;
    if (b.held !== i) return go(180, 20);
    p.u = age > 1400 && age < 1500;
    if (age >= 2100) p.sv = true;
    return;
  }
  // How far off it reads the ball: a new misjudgement every touch.
  const off = (draw(s.seed, s.touchAt[0] + s.touchAt[1], i) * 2 - 1) * level.off;
  const above = head[1] - b.y, n = s.n[i];
  if (n >= TOUCHES) return go(180, 20);             // it may not touch the ball now
  if (bx < -20 && vx < 40) return go(170, 20);      // and has nothing to do while it stays over there
  // Where it comes down to head height.
  const fall = head[1] - 25 - b.y, vy = b.vy, disc = vy * vy + 2 * GRAVITY * fall;
  const eta = disc > 0 ? (-vy + Math.sqrt(disc)) / GRAVITY : 0;
  let land = bx + vx * eta;
  const wall = COURT.right - BALL - COURT.net;
  if (land > wall) land = wall - (land - wall) * .6;
  if (land < 10) return go(150, 20);
  go(land + 9 + off, 5);                             // a little behind it, to send it forward
  const ahead = x - bx;
  if (n > 0 && ahead > -5 && ahead < 60 && above > 20 && above < (n === 2 ? 110 : 150) && vy > -100) p.u = true;
}

// ---- What players do ----------------------------------------------------------------------------

// Actions:
//   {t: "in", at, id, d, u, k, f}  that seat's controls from time `at`: way d (-1, 0, 1), jump u, dive k
//                                  and serve f held; id counts up per seat. Sent twice, it counts once
//   {t: "robot"}                   the computer takes that seat over
//   {t: "sync"}                    run the match on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (a.t !== "in" || g.robot[seat] || !valid(a)) return null;
  if (g.inputs.length >= MAX_INPUTS || a.id <= g.last[seat]) return null;
  // Too late or too early it moves to the nearest time that's open, and never before the seat's last one.
  const before = g.inputs.filter(b => b.s === seat).map(b => b.at);
  const at = Math.max(Math.min(snap(a.at), snap(now + EARLY)), snap(now - LATE), g.t, ...before);
  const s = clone(g);
  s.last[seat] = a.id;
  s.inputs.push({ s: seat, id: a.id, at, d: a.d, u: a.u, k: a.k, f: a.f });
  s.inputs.sort(byTime);
  return s;
}
export const valid = a => Number.isInteger(a.id) && Number.isFinite(a.at) && [-1, 0, 1].includes(a.d) && ["u", "k", "f"].every(k => typeof a[k] === "boolean");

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
  return s;
}
// A player who leaves hands their puppet to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
