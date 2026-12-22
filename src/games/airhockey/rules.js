// Air hockey's rules: the table, the puck's physics and the computer's mallet, as pure functions.
//
// The puck is simulated in fixed steps of DT ms from the state's time g.t, so every device holding the
// same state works out the same puck at any later moment (only + - * / and Math.sqrt, which give the
// same bits everywhere). When a player's mallet meets the puck their own device sees it and sends a hit,
// which goes in the state's log with its time; the simulation takes it in at that time, so the order hits
// arrive in, or who hosts, makes no difference (../../shared.js). The host folds the simulation in (tick)
// after a goal, and every few seconds so nobody simulates far. Where the players' mallets are isn't
// part of the game: the view passes it round on the hub's live channel. A computer mallet is simulated
// with the puck.
//
// The table stands W × H: side 0 defends the goal at the bottom (y = H), side 1 the one at the top.
import { scope } from "../../i18n.js";
import { shared } from "../../shared.js";

const { t } = scope("airhockey");

export const W = 100, H = 160, PR = 4, MR = 7, GOAL = 32, DT = 2;
const FRICTION = 0.9997, WALL_E = 0.9, HIT_E = 0.9, MAX_V = 0.45;
export const MAL_V = 0.4;               // fastest a mallet moves (table units per ms)
const SERVE_MS = 1200, START_MS = 1500; // the puck waits this long after a goal and at the start
const REACH = PR + MR + 6;              // how far from the puck a hit may be: devices see slightly different pucks
const EARLY = 500, LATE = 3000;         // how far a hit's time may be from the host's clock
const FOLD_LAG = 1000, FOLD_EVERY = 3000;
const HOME = 20;                        // how far in front of its goal a mallet guards
const MISREAD_MS = 500;                 // how long the computer keeps misjudging the same way
export const TARGETS = [5, 7, 10];

// The computer's levels, weakest first; the lobby offers them for computer seats (ai.js), and the
// computer that plays alone players or takes over from one who left plays the `def` one.
//   speed    its mallet's top speed (a person's is MAL_V)
//   look     how often (ms) it looks at the table again: how late it reacts
//   foresee  how far ahead (ms) it works out where a puck coming at it will cross its guard line,
//            bounces off the rim included; 0 guards the line from its goal to the puck as it is now
//   err      how far (table units) it may misjudge where it should guard
//   shots    how many of SHOTS it picks from
//   miss     how far (table units) its aim may be off
export const LEVELS = [
  { id: "beginner", name: "Beginner", speed: .1, look: 240, foresee: 0, err: 26, shots: 1, miss: 10 },
  { id: "gentle", name: "Gentle", speed: .14, look: 160, foresee: 0, err: 18, shots: 3, miss: 7 },
  { id: "steady", name: "Steady", speed: .18, look: 120, foresee: 300, err: 17, shots: 3, miss: 4, def: true },
  { id: "sharp", name: "Sharp", speed: .25, look: 80, foresee: 600, err: 13, shots: 5, miss: 2 },
  { id: "pro", name: "Pro", speed: MAL_V, look: 40, foresee: 1500, err: 11, shots: 5, miss: 0 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

// Where the computer shoots: at x (a fraction of the goal mouth from its middle), straight or banked
// off the left (-1) or right (1) rim.
const SHOTS = [{ x: 0 }, { x: -.3 }, { x: .3 }, { x: .2, bank: -1 }, { x: -.2, bank: 1 }];

export const SETTINGS = [
  { key: "target", label: "Goals to win", def: 7, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
];

export const snap = t => Math.floor(t / DT) * DT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const goalLine = side => side === 0 ? H : 0;
export const home = side => ({ x: W / 2, y: side === 0 ? H - HOME : HOME, vx: 0, vy: 0 });
const inMouth = x => Math.abs(x - W / 2) < GOAL / 2;

// Where a mallet of `side` may be: on its own half, inside the rim.
export function keepIn(side, x, y) {
  return { x: clamp(x, MR, W - MR), y: side === 0 ? clamp(y, H / 2, H - MR) : clamp(y, MR, H / 2) };
}

// At rest on the half of the side that just let a goal in (or, at the start, either).
const serveSpot = side => ({ x: W / 2, y: side === 0 ? H * .75 : H * .25, vx: 0, vy: 0 });

// Players with `ai` ({level}) are computer seats from the lobby; one player alone gets a computer too.
export function newGame(players, settings, now) {
  const t = snap(now);
  const all = players.slice(0, 2).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const robot = all.map(p => !!(p.ai || p.computer));
  return {
    players: all,
    target: TARGETS.includes(settings.target) ? settings.target : 7,
    level: all.map(p => levelOf(p.ai && p.ai.level).id),
    t, puck: serveSpot((t / DT) % 2), serveAt: t + START_MS,
    robot, mal: [home(0), home(1)],
    score: [0, 0], last: null, done: false, winner: -1,
  };
}

// Bounces the puck off mallet m ({x, y, vx, vy}), which nothing moves, and puts it just outside m.
// `reach` lets a hit count from a little further than touching.
export function collide(p, m, reach = PR + MR) {
  let nx = p.x - m.x, ny = p.y - m.y;
  const d = Math.sqrt(nx * nx + ny * ny);
  if (d >= reach) return false;
  if (d < 1e-9) { nx = 0; ny = m.y < H / 2 ? 1 : -1; } else { nx /= d; ny /= d; }
  const vn = (p.vx - m.vx) * nx + (p.vy - m.vy) * ny;
  if (vn < 0) { p.vx -= (1 + HIT_E) * vn * nx; p.vy -= (1 + HIT_E) * vn * ny; }
  const v = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
  if (v > MAX_V) { p.vx *= MAX_V / v; p.vy *= MAX_V / v; }
  p.x = clamp(m.x + nx * (PR + MR), PR, W - PR);
  p.y = m.y + ny * (PR + MR);
  if (!inMouth(p.x)) p.y = clamp(p.y, PR, H - PR);
  return true;
}

// Moves a player's mallet m ({x, y, tx, ty}, changed in place) of `side` one step towards (tx, ty) at
// its top speed, without letting it into the puck p. Returns true when it meets the puck; m.vx, m.vy
// are then how it was moving.
export function moveMallet(m, side, p) {
  const max = MAL_V * DT;
  let dx = m.tx - m.x, dy = m.ty - m.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  m.vx = dx / DT; m.vy = dy / DT;
  let x = m.x + dx, y = m.y + dy;
  const ex = x - p.x, ey = y - p.y, e = Math.sqrt(ex * ex + ey * ey), touch = e < PR + MR;
  if (touch && e > 1e-9) { x = p.x + ex / e * (PR + MR); y = p.y + ey / e * (PR + MR); }
  const k = keepIn(side, x, y);
  m.x = k.x; m.y = k.y;
  return touch;
}

// A number in 0..1 that every device draws the same from the state's time and k.
function draw(t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Where the puck p, left alone, crosses the line y = ly within `ms`, bouncing off the rim as step()
// does; null if it doesn't get there in time or goes in a goal first.
function crossing(p, ly, ms) {
  let x = p.x, y = p.y, vx = p.vx, vy = p.vy;
  for (let t = 0; t < ms; t += DT) {
    const ny = y + vy * DT;
    if ((y - ly) * (ny - ly) <= 0 && vy !== 0) return x + vx * DT * (ly - y) / (vy * DT);
    x += vx * DT; y = ny; vx *= FRICTION; vy *= FRICTION;
    if (x < PR) { x = 2 * PR - x; vx = -vx * WALL_E; } else if (x > W - PR) { x = 2 * (W - PR) - x; vx = -vx * WALL_E; }
    if (inMouth(x)) { if (y < 0 || y > H) return null; }
    else {
      if (y < PR) { y = 2 * PR - y; vy = -vy * WALL_E; } else if (y > H - PR) { y = 2 * (H - PR) - y; vy = -vy * WALL_E; }
    }
  }
  return null;
}

// Where a computer of `side` aims shot number n, off by `off`: a point in the far goal, or that
// point's mirror in the rim it banks off.
function aimFor(side, n, off) {
  const sh = SHOTS[n], gx = W / 2 + sh.x * GOAL + off;
  return { x: sh.bank < 0 ? 2 * PR - gx : sh.bank > 0 ? 2 * (W - PR) - gx : gx, y: goalLine(1 - side) };
}
// Which shot to play from puck p. Against a person (whose mallet isn't in the state) any of the
// level's shots; against a computer the one whose path passes furthest from its mallet.
function pickShot(s, side, lv) {
  if (!s.robot[1 - side]) return Math.floor(draw(s.t, side) * lv.shots);
  const p = s.puck, them = s.mal[1 - side];
  const gap = n => {
    const aim = aimFor(side, n, 0);
    let x = p.x + (aim.x - p.x) * (them.y - p.y) / (aim.y - p.y);
    if (x < PR) x = 2 * PR - x; else if (x > W - PR) x = 2 * (W - PR) - x;
    return Math.abs(x - them.x);
  };
  let best = 0;
  for (let n = 1; n < lv.shots; n++) if (gap(n) > gap(best)) best = n;
  return best;
}

// The computer's mallet for one step. Every `look` ms it looks at the table and decides: attack a puck
// on its own half that isn't coming at it fast, picking a shot, or guard where the puck will cross its
// guard line (as far as it foresees). Between looks it attacks the puck where it is, from behind
// (going round it first if it's in front), and guards where it last decided. Every few seconds it
// backs off, so a puck it pinned against the rim comes free.
function moveRobot(s, side) {
  const m = s.mal[side], p = s.puck, lv = levelOf(s.level && s.level[side]), dir = side === 0 ? -1 : 1; // dir: which way it attacks, in y
  const gy = goalLine(side);
  if (!(s.t < m.next)) {
    m.next = s.t + lv.look;
    const ownHalf = side === 0 ? p.y > H / 2 - 2 : p.y < H / 2 + 2, coming = -dir * p.vy;
    const backOff = Math.floor(s.t / 1600) % 4 === 3;
    if (s.t > s.serveAt && ownHalf && coming < .15 && !backOff) {
      if (m.shot === undefined) { m.shot = pickShot(s, side, lv); m.off = (draw(s.t, side + 2) * 2 - 1) * lv.miss; }
    } else {
      delete m.shot;
      // It guards HOME in front of its goal; a level that foresees drops into the goal mouth once the puck
      // is behind that.
      m.gy = gy + dir * (dir * (p.y - gy) > HOME || !lv.foresee ? HOME : MR);
      const at = lv.foresee && coming > .02 ? crossing(p, m.gy, lv.foresee) : null;
      const k = Math.abs(p.y - gy) > HOME ? HOME / Math.abs(p.y - gy) : 1;
      const wrong = (draw(Math.floor(s.t / MISREAD_MS), side + 4) * 2 - 1) * lv.err;
      m.gx = clamp((at === null ? W / 2 + (p.x - W / 2) * k : at) + wrong, W / 2 - GOAL / 2 - PR, W / 2 + GOAL / 2 + PR);
    }
  }
  let tx, ty;
  if (m.shot !== undefined) {
    const aim = aimFor(side, m.shot, m.off);
    const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
    // Behind the puck is the far side from the aim; it gets there going round the puck, not through it.
    if ((m.x - p.x) * ux + (m.y - p.y) * uy > -(PR + MR) * .7) {
      tx = p.x - ux * (PR + MR + 3) + (m.x < p.x ? -1 : 1) * (PR + MR) * Math.abs(uy);
      ty = p.y - uy * (PR + MR + 3);
      // A puck in a corner or against its end rim has no room behind it: knock it into the rim from where
      // it is, then stand back so it comes off.
      const k = keepIn(side, tx, ty);
      if (Math.abs(k.x - tx) + Math.abs(k.y - ty) > 3) {
        const ex = p.x - m.x, ey = p.y - m.y, e = Math.sqrt(ex * ex + ey * ey) || 1;
        if (e < PR + MR + .05) m.back = s.t + 300;
        const f = s.t < m.back ? -12 : 6;
        tx = (f < 0 ? m.x : p.x) + ex / e * f; ty = (f < 0 ? m.y : p.y) + ey / e * f;
      }
    } else { tx = p.x + ux * 6; ty = p.y + uy * 6; }
  } else { tx = m.gx === undefined ? W / 2 : m.gx; ty = m.gy === undefined ? gy + dir * HOME : m.gy; }
  const to = keepIn(side, tx, ty), max = lv.speed * DT;
  let dx = to.x - m.x, dy = to.y - m.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  m.x += dx; m.y += dy; m.vx = dx / DT; m.vy = dy / DT;
}

function goal(s, scorer) {
  s.score[scorer]++;
  s.last = { type: "goal", side: scorer, at: s.t };
  if (s.score[scorer] >= s.target) { s.done = true; s.winner = scorer; return; }
  s.puck = serveSpot(1 - scorer);
  s.serveAt = s.t + SERVE_MS;
}

function step(s) {
  s.t += DT;
  for (const side of [0, 1]) if (s.robot[side]) moveRobot(s, side);
  if (s.t <= s.serveAt) return;
  const p = s.puck;
  p.x += p.vx * DT; p.y += p.vy * DT;
  p.vx *= FRICTION; p.vy *= FRICTION;
  if (p.x < PR) { p.x = 2 * PR - p.x; p.vx = -p.vx * WALL_E; }
  else if (p.x > W - PR) { p.x = 2 * (W - PR) - p.x; p.vx = -p.vx * WALL_E; }
  if (inMouth(p.x)) {
    if (p.y < 0) return goal(s, 0);
    if (p.y > H) return goal(s, 1);
  } else if (p.y < PR) { p.y = 2 * PR - p.y; p.vy = -p.vy * WALL_E; }
  else if (p.y > H - PR) { p.y = 2 * (H - PR) - p.y; p.vy = -p.vy * WALL_E; }
  for (const side of [0, 1]) if (s.robot[side]) collide(p, s.mal[side]);
}

// A hit, once the puck has got to its time: that side's mallet met it. One that can't be (the puck was
// somewhere else after all, because of an earlier hit the player hadn't seen) does nothing.
function apply(s, { seat, x, y, vx, vy }) {
  if (s.robot[seat] || s.t <= s.serveAt) return false;
  const v = Math.sqrt(vx * vx + vy * vy), k = v > MAL_V ? MAL_V / v : 1;
  return collide(s.puck, { ...keepIn(seat, x, y), vx: vx * k, vy: vy * k }, REACH);
}

// How hits are shared between devices, and the simulation that takes them in (../../shared.js).
export const net = shared({ dt: DT, fields: { x: 2, y: 2, vx: 4, vy: 4 }, early: EARLY, late: LATE, step, apply });
export const { stepTo, advance } = net;

// Actions, all from the seat whose side it is (seat i plays side i):
//   {t: "hit", at, x, y, vx, vy}  that side's mallet, at x, y moving vx, vy, met the puck at time `at`;
//                                it always goes in the log, and counts if the puck was there
//   {t: "robot"}                  the computer takes that side over
//   {t: "sync"}                   run the puck on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !(seat === 0 || seat === 1)) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  return a.t === "hit" && !g.robot[seat] ? net.enter(g, seat, a, now) : null;
}

// The host folds the simulation in a while after a goal or the end (so a hit sent just before still
// counts), and every few seconds anyway.
export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  if (to <= g.t) return null;
  const s = advance(g, to);
  return to - g.t >= FOLD_EVERY || s.done || s.score[0] + s.score[1] > g.score[0] + g.score[1] ? s : null;
}

// The computer takes side `seat` over at its usual level.
function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now)));
  s.robot[seat] = true;
  s.mal[seat] = home(seat);
  if (s.level) s.level[seat] = levelOf().id;
  return s;
}

// A player who leaves hands their side to the computer.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
