// Touch Hockey's rules: FlipSide5's iPhone air hockey (2013) redone over plain JSON, with the original's
// table, sizes and physics read out of its binary. It shares air hockey's way of playing over the
// network (see ../airhockey/rules.js): the puck runs in fixed steps of DT ms from g.t, so every device
// works out the same puck; a player's own device sends a hit when their paddle meets it, and
// every device takes it in at the time it was made (../../shared.js); the host folds the simulation in
// after goals and every few seconds; computer paddles run inside the rules.
//
// What makes it Touch Hockey rather than the hub's Air Hockey, all in the original's units (the
// iPhone's 320 × 480 points, side 0 at the bottom):
//   - a big puck (radius 18) and big paddles (radius 35) on a narrow table;
//   - the puck hardly slows (it loses 4 points/s every second) and loses a fifth of its speed off a rim;
//   - a paddle bounces the puck back off its edge, keeps 90% of its speed and adds 0.6 times the
//     paddle's own speed, straight out from the paddle, up to 1500 points/s;
//   - goal mouths 154 wide with posts the puck bounces off, a computer's goal narrower the better
//     it plays;
//   - after a goal the puck comes back slowly towards whoever let it in.
import { shared } from "../../shared.js";

export const W = 320, H = 480, PR = 18, MR = 35, DT = 2;
const FRICTION = 4e-6;                  // points/ms the puck's speed drops every ms
const WALL_E = .8, HIT_KEEP = .9, PUSH = .6, MAX_V = 1.5;
const MIN_PUSH = .09, STILL_V = .005;  // a paddle slower than 90 points/s counts as moving at 5
export const MAL_V = 3;                 // fastest a person's paddle moves (points per ms)
const LINE_GAP = 10;                    // how far short of the centre line a paddle stops
const SERVE_MS = 2000, START_MS = 1500; // the original shows a replay for 2 s after a goal
const SERVE_D = 60, SERVE_V = .06;      // the puck comes back 60 from the centre, at 60 points/s
const REACH = PR + MR + 18;             // how far from the puck a hit may be: devices see slightly different pucks
const EARLY = 500, LATE = 3000;
const FOLD_LAG = 1000, FOLD_EVERY = 3000;
const BEHIND = .7, STRAY = .5;           // how far behind the puck a computer lines up to strike it, and the least it may slip to on the way (of PR + MR)
const HOME = 60;                        // how far in front of its goal a computer paddle guards
const MISREAD_MS = 500;
export const GOAL = 154;
export const TARGETS = [5, 7, 9, 11, 13, 15];

// The computer's levels, as in the original: easy, medium, hard. Each reacts later or sooner, aims
// more or less well, and keeps a goal of the original's width for it (the harder, the narrower).
// Against a spread of shots like a person's they let in about 1 in 3, 1 in 10 and 1 in 70.
//   speed, look, foresee, err, shots, miss: as in air hockey's levels (rules.js there), in points
export const LEVELS = [
  { id: "easy", name: "Easy", goal: 154, speed: .25, look: 300, foresee: 0, err: 80, shots: 3, miss: 32, def: true },
  { id: "medium", name: "Medium", goal: 131, speed: .35, look: 180, foresee: 150, err: 60, shots: 3, miss: 22 },
  { id: "hard", name: "Hard", goal: 106, speed: .7, look: 60, foresee: 800, err: 35, shots: 5, miss: 10 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);
const SHOTS = [{ x: 0 }, { x: -.3 }, { x: .3 }, { x: .2, bank: -1 }, { x: -.2, bank: 1 }];

export const snap = t => Math.floor(t / DT) * DT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const goalLine = side => side === 0 ? H : 0;
export const home = side => ({ x: W / 2, y: side === 0 ? H - HOME : HOME, vx: 0, vy: 0 });
// The goal mouth at side's end: [left, right].
export const mouth = (g, side) => { const w = (g.goal && g.goal[side]) || GOAL; return [W / 2 - w / 2, W / 2 + w / 2]; };
const inMouth = (g, side, x) => { const [a, b] = mouth(g, side); return x > a && x < b; };

// Where a paddle of `side` may be: inside the rim, stopping short of the centre line.
export function keepIn(side, x, y) {
  return { x: clamp(x, MR, W - MR), y: side === 0 ? clamp(y, H / 2 + LINE_GAP, H - MR) : clamp(y, MR, H / 2 - LINE_GAP) };
}
// The original draws a paddle ahead of the finger, the further up the table the more (up to 45), so
// the finger doesn't hide it: how far ahead for a finger at y.
export const lead = (side, y) => Math.min(45, Math.abs(y - goalLine(side)) / 120 * 60);

// Coming back towards `side`, slowly, from 60 past the centre on its half.
const serveSpot = side => side === 0 ? { x: W / 2, y: H / 2 + SERVE_D, vx: 0, vy: SERVE_V } : { x: W / 2, y: H / 2 - SERVE_D, vx: 0, vy: -SERVE_V };

export function newGame(players, settings, now) {
  const t = snap(now);
  const all = players.slice(0, 2).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const robot = all.map(p => !!(p.ai || p.computer));
  const level = all.map(p => levelOf(p.ai && p.ai.level).id);
  return {
    players: all,
    target: TARGETS.includes(settings.target) ? settings.target : 7,
    theme: typeof settings.theme === "string" ? settings.theme : "classic",
    level, goal: level.map((l, i) => robot[i] ? levelOf(l).goal : GOAL),
    t, puck: { ...serveSpot((t / DT) % 2), vx: 0, vy: 0 }, serveAt: t + START_MS,
    robot, mal: [home(0), home(1)],
    score: [0, 0], last: null, done: false, winner: -1,
  };
}

const speed = p => Math.sqrt(p.vx * p.vx + p.vy * p.vy);
function cap(p) { const v = speed(p); if (v > MAX_V) { p.vx *= MAX_V / v; p.vy *= MAX_V / v; } }

// The puck p meets paddle m ({x, y, vx, vy}), which nothing moves: it bounces back off the paddle's
// edge, keeps 90% of its speed and gains 0.6 of the paddle's speed straight out from it, then sits just
// outside it. `reach` lets a hit count from a little further than touching.
export function collide(p, m, reach = PR + MR) {
  let nx = p.x - m.x, ny = p.y - m.y;
  const d = Math.sqrt(nx * nx + ny * ny);
  if (d >= reach) return false;
  if (d < 1e-9) { nx = 0; ny = m.y < H / 2 ? 1 : -1; } else { nx /= d; ny /= d; }
  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) { p.vx -= 2 * vn * nx; p.vy -= 2 * vn * ny; }
  p.vx *= HIT_KEEP; p.vy *= HIT_KEEP;
  const mv = Math.sqrt(m.vx * m.vx + m.vy * m.vy), push = PUSH * (mv < MIN_PUSH ? STILL_V : mv);
  p.vx += push * nx; p.vy += push * ny;
  cap(p);
  p.x = clamp(m.x + nx * (PR + MR), PR, W - PR);
  p.y = m.y + ny * (PR + MR);
  if (Math.abs(p.x - W / 2) >= GOAL / 2) p.y = clamp(p.y, PR, H - PR);
  return true;
}

// Moves a person's paddle m ({x, y, tx, ty}) of `side` one step towards (tx, ty), without letting it
// into the puck p. Returns true when it meets the puck; m.vx, m.vy are then how it was moving.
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

function draw(t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The puck's motion for one step, without paddles: slowing, the side rims, the end rims beside each
// goal and the posts. Returns the side whose goal it went in, or -1. Shared by the game and the
// computer's look ahead, so both see the same puck.
function slide(g, p) {
  const v = speed(p);
  if (v > 0) { const k = Math.max(0, v - FRICTION * DT) / v; p.vx *= k; p.vy *= k; }
  p.x += p.vx * DT; p.y += p.vy * DT;
  if (p.x < PR) { p.x = 2 * PR - p.x; p.vx = -p.vx * WALL_E; p.vy *= WALL_E; }
  else if (p.x > W - PR) { p.x = 2 * (W - PR) - p.x; p.vx = -p.vx * WALL_E; p.vy *= WALL_E; }
  for (const side of [0, 1]) {
    const gy = goalLine(side), dir = side === 0 ? 1 : -1;   // dir: out through this end, in y
    if (inMouth(g, side, p.x)) {
      if (dir * (p.y - gy) > 0) return side;
      // The posts: the mouth's corners, which the puck bounces off like a rim.
      for (const px of mouth(g, side)) {
        const ex = p.x - px, ey = p.y - gy, e = Math.sqrt(ex * ex + ey * ey);
        if (e < PR && e > 1e-9) {
          const nx = ex / e, ny = ey / e, vn = p.vx * nx + p.vy * ny;
          if (vn < 0) { p.vx = (p.vx - 2 * vn * nx) * WALL_E; p.vy = (p.vy - 2 * vn * ny) * WALL_E; }
          p.x = px + nx * PR; p.y = gy + ny * PR;
        }
      }
    } else if (dir * (p.y - (gy - dir * PR)) > 0) { p.y = 2 * (gy - dir * PR) - p.y; p.vy = -p.vy * WALL_E; p.vx *= WALL_E; }
  }
  return -1;
}

// Where the puck p, left alone, crosses y = ly within `ms`; null if not in time or into a goal first.
function crossing(g, p, ly, ms) {
  const q = { ...p };
  for (let t = 0; t < ms; t += DT) {
    const y = q.y;
    if (slide(g, q) >= 0) return null;
    if ((y - ly) * (q.y - ly) <= 0 && q.vy !== 0) return q.x;
  }
  return null;
}

function aimFor(s, side, n, off) {
  const sh = SHOTS[n], [a, b] = mouth(s, 1 - side), gx = W / 2 + sh.x * (b - a) + off;
  return { x: sh.bank < 0 ? 2 * PR - gx : sh.bank > 0 ? 2 * (W - PR) - gx : gx, y: goalLine(1 - side) };
}
function pickShot(s, side, lv) {
  if (!s.robot[1 - side]) return Math.floor(draw(s.t, side) * lv.shots);
  const p = s.puck, them = s.mal[1 - side];
  const gap = n => {
    const aim = aimFor(s, side, n, 0);
    let x = p.x + (aim.x - p.x) * (them.y - p.y) / (aim.y - p.y);
    if (x < PR) x = 2 * PR - x; else if (x > W - PR) x = 2 * (W - PR) - x;
    return Math.abs(x - them.x);
  };
  let best = 0;
  for (let n = 1; n < lv.shots; n++) if (gap(n) > gap(best)) best = n;
  return best;
}

// The computer's paddle for one step, played as air hockey's computer plays (see moveRobot there):
// every `look` ms it decides to strike a puck on its half that isn't coming at it fast, or to guard
// where the puck will cross its guard line; between looks it carries that out.
function moveRobot(s, side) {
  const m = s.mal[side], p = s.puck, lv = levelOf(s.level[side]), dir = side === 0 ? -1 : 1;
  const gy = goalLine(side), [ma, mb] = mouth(s, side);
  if (!(s.t < m.next)) {
    m.next = s.t + lv.look;
    const ownHalf = side === 0 ? p.y > H / 2 - 6 : p.y < H / 2 + 6, coming = -dir * p.vy;
    const backOff = Math.floor(s.t / 1600) % 4 === 3;
    if (s.t > s.serveAt && ownHalf && coming < .45 && !backOff) {
      if (m.shot === undefined) { m.shot = pickShot(s, side, lv); m.off = (draw(s.t, side + 2) * 2 - 1) * lv.miss; }
    } else {
      delete m.shot; delete m.go;
      m.gy = gy + dir * (dir * (p.y - gy) > HOME ? HOME : MR);
      const at = coming > .06 ? crossing(s, p, m.gy, lv.foresee) : null;
      const k = Math.abs(p.y - gy) > HOME ? HOME / Math.abs(p.y - gy) : 1;
      const wrong = (draw(Math.floor(s.t / MISREAD_MS), side + 4) * 2 - 1) * lv.err;
      m.gx = clamp((at === null ? W / 2 + (p.x - W / 2) * k : at) + wrong, ma - PR, mb + PR);
    }
  }
  let tx, ty;
  if (m.shot !== undefined) {
    const aim = aimFor(s, side, m.shot, m.off);
    const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
    // Once lined up it goes for the puck, even if it slips a little on the way: with one limit for both, a
    // paddle beside a puck resting by a side rim changed its mind at every step and never got there.
    m.go = -((m.x - p.x) * ux + (m.y - p.y) * uy) >= (PR + MR) * (m.go ? STRAY : BEHIND);
    if (!m.go) {
      tx = p.x - ux * (PR + MR + 9) + (m.x < p.x ? -1 : 1) * (PR + MR) * Math.abs(uy);
      ty = p.y - uy * (PR + MR + 9);
      const k = keepIn(side, tx, ty);
      if (Math.abs(k.x - tx) + Math.abs(k.y - ty) > 9) {
        const ex = p.x - m.x, ey = p.y - m.y, e = Math.sqrt(ex * ex + ey * ey) || 1;
        if (e < PR + MR + .2) m.back = s.t + 300;
        const f = s.t < m.back ? -38 : 19;
        tx = (f < 0 ? m.x : p.x) + ex / e * f; ty = (f < 0 ? m.y : p.y) + ey / e * f;
      } else if (Math.abs(k.x - m.x) + Math.abs(k.y - m.y) < .5) m.go = true; // as lined up as the rim lets it be
    } else { tx = p.x + ux * 19; ty = p.y + uy * 19; }
  } else { tx = m.gx === undefined ? W / 2 : m.gx; ty = m.gy === undefined ? gy + dir * HOME : m.gy; }
  const to = keepIn(side, tx, ty), max = lv.speed * DT;
  let dx = to.x - m.x, dy = to.y - m.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  m.x += dx; m.y += dy; m.vx = dx / DT; m.vy = dy / DT;
}

// A goal in `side`'s end scores for the other side; the puck comes back towards `side`.
function goal(s, side) {
  const scorer = 1 - side;
  s.score[scorer]++;
  s.last = { type: "goal", side: scorer, at: s.t };
  if (s.score[scorer] >= s.target) { s.done = true; s.winner = scorer; return; }
  s.puck = serveSpot(side);
  s.serveAt = s.t + SERVE_MS;
}

function step(s) {
  s.t += DT;
  for (const side of [0, 1]) if (s.robot[side]) moveRobot(s, side);
  if (s.t <= s.serveAt) return;
  const into = slide(s, s.puck);
  if (into >= 0) return goal(s, into);
  for (const side of [0, 1]) if (s.robot[side]) collide(s.puck, s.mal[side]);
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

// Actions, as air hockey's: {t: "hit", at, x, y, vx, vy}, {t: "robot"} and {t: "sync"}.
export function act(g, seat, a, now) {
  if (g.done || !a || !(seat === 0 || seat === 1)) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  return a.t === "hit" && !g.robot[seat] ? net.enter(g, seat, a, now) : null;
}

export function tick(g, now) {
  if (g.done) return null;
  const to = snap(now - FOLD_LAG);
  if (to <= g.t) return null;
  const s = advance(g, to);
  return to - g.t >= FOLD_EVERY || s.done || s.score[0] + s.score[1] > g.score[0] + g.score[1] ? s : null;
}

// The computer takes side `seat` over at its usual level; its goal stays the width it was.
function handOver(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now)));
  s.robot[seat] = true;
  s.mal[seat] = home(seat);
  s.level[seat] = levelOf().id;
  return s;
}

export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
