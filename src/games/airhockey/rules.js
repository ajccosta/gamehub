// Air hockey's rules: the table, the puck's physics and the computer's mallet, as pure functions.
//
// The puck is simulated in fixed steps of DT ms from the state's time g.t, so every device holding the
// same state works out the same puck at any later moment (only + - * / and Math.sqrt, which give the
// same bits everywhere). The state changes only when a player's mallet meets the puck (their own
// device sees it and sends a hit) and when the host folds the simulation in (tick): after a goal, and
// every few seconds so nobody simulates far. Where the players' mallets are isn't part of the game:
// the view passes it round on the hub's live channel. A computer mallet is simulated with the puck.
//
// The table stands W × H: side 0 defends the goal at the bottom (y = H), side 1 the one at the top.

export const W = 100, H = 160, PR = 4, MR = 7, GOAL = 32, DT = 2;
const FRICTION = 0.9997, WALL_E = 0.9, HIT_E = 0.9, MAX_V = 0.45;
export const MAL_V = 0.4;               // fastest a mallet moves (table units per ms)
const SERVE_MS = 1200, START_MS = 1500; // the puck waits this long after a goal and at the start
const REACH = PR + MR + 6;              // how far from the puck a hit may be: devices see slightly different pucks
const EARLY = 500, LATE = 3000;         // how far a hit's time may be from the host's clock
const FOLD_LAG = 1000, FOLD_EVERY = 3000;
const HOME = 20;                        // how far in front of its goal a mallet guards
export const TARGETS = [5, 7, 10];
export const SKILLS = [["Gentle", 0.12], ["Steady", 0.2], ["Sharp", 0.3]];

export const SETTINGS = [
  { key: "target", label: "Goals to win", def: 7, options: () => TARGETS.map(v => [v, String(v)]), summary: v => `first to ${v}` },
  { key: "skill", label: "Computer", def: 1, options: () => SKILLS.map(([name], i) => [i, name]),
    summary: (v, n) => n === 1 ? `${SKILLS[v][0].toLowerCase()} computer` : "" },
];

export const snap = t => Math.floor(t / DT) * DT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clone = g => JSON.parse(JSON.stringify(g));
export const goalLine = side => side === 0 ? H : 0;
export const home = side => ({ x: W / 2, y: side === 0 ? H - HOME : HOME, vx: 0, vy: 0 });
const inMouth = x => Math.abs(x - W / 2) < GOAL / 2;

// Where a mallet of `side` may be: on its own half, inside the rim.
export function keepIn(side, x, y) {
  return { x: clamp(x, MR, W - MR), y: side === 0 ? clamp(y, H / 2, H - MR) : clamp(y, MR, H / 2) };
}

// At rest on the half of the side that just let a goal in (or, at the start, either).
const serveSpot = side => ({ x: W / 2, y: side === 0 ? H * .75 : H * .25, vx: 0, vy: 0 });

export function newGame(players, settings, now) {
  const t = snap(now), solo = players.length < 2;
  const all = players.slice(0, 2).map(p => ({ ...p }));
  if (solo) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  return {
    players: all,
    target: TARGETS.includes(settings.target) ? settings.target : 7,
    skill: SKILLS[settings.skill] ? settings.skill : 1,
    t, puck: serveSpot((t / DT) % 2), serveAt: t + START_MS,
    robot: [false, solo], mal: [home(0), home(1)],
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

// A triangle wave in -1..1 with the given period: where the computer aims in the goal mouth.
const wave = (t, period) => { const f = (t % period) / period; return f < .5 ? 4 * f - 1 : 3 - 4 * f; };

// The computer's mallet for one step: it attacks a puck on its own half from behind (going round it
// first if it's in front), otherwise it guards the line from its goal to the puck. Every few seconds
// it backs off, so a puck it pinned against the rim comes free.
function moveRobot(s, side) {
  const m = s.mal[side], p = s.puck, dir = side === 0 ? -1 : 1; // dir: which way it attacks, in y
  const ownHalf = side === 0 ? p.y > H / 2 - 2 : p.y < H / 2 + 2;
  const coming = -dir * p.vy;
  const backOff = Math.floor(s.t / 1600) % 4 === 3;
  let tx, ty;
  if (s.t > s.serveAt && ownHalf && coming < .15 && !backOff) {
    const gx = W / 2 + wave(s.t, 3600) * GOAL * .35, gy = goalLine(1 - side);
    const dx = gx - p.x, dy = gy - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    if ((m.y - p.y) * dir > -2) { tx = p.x + (m.x < p.x ? -1 : 1) * (PR + MR + 3); ty = p.y - dir * (PR + MR); }
    else { tx = p.x + dx / d * 6; ty = p.y + dy / d * 6; }
  } else {
    const gy = goalLine(side), dy = p.y - gy, k = Math.abs(dy) > HOME ? HOME / Math.abs(dy) : 1;
    tx = W / 2 + (p.x - W / 2) * k; ty = gy + dir * HOME;
  }
  const to = keepIn(side, tx, ty), max = SKILLS[s.skill][1] * DT;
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

// Runs s (changed in place) on to time `to`, or until the game ends.
export function stepTo(s, to) {
  while (s.t + DT <= to && !s.done) step(s);
  return s;
}
export const advance = (g, to) => stepTo(clone(g), to);

// Actions, all from the seat whose side it is (seat i plays side i):
//   {t: "hit", at, x, y, vx, vy}  that side's mallet, at x, y moving vx, vy, met the puck at time `at`
//   {t: "robot"}                  the computer takes that side over
//   {t: "sync"}                   run the puck on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !(seat === 0 || seat === 1)) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  if (a.t === "robot") {
    if (g.robot[seat]) return null;
    const s = advance(g, Math.max(g.t, snap(now)));
    s.robot[seat] = true;
    s.mal[seat] = home(seat);
    return s;
  }
  if (a.t !== "hit" || g.robot[seat] || ![a.at, a.x, a.y, a.vx, a.vy].every(Number.isFinite)) return null;
  const at = snap(a.at);
  if (at < g.t || at < now - LATE || at > now + EARLY) return null;
  const s = advance(g, at);
  if (s.done || s.t !== at || at <= s.serveAt) return null;
  const v = Math.sqrt(a.vx * a.vx + a.vy * a.vy), k = v > MAL_V ? MAL_V / v : 1;
  const m = { ...keepIn(seat, a.x, a.y), vx: a.vx * k, vy: a.vy * k };
  return collide(s.puck, m, REACH) ? s : null;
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

// A player who leaves hands their side to the computer.
export function removePlayer(g, seat, now) {
  const s = advance(g, Math.max(g.t, snap(now)));
  if (s.players[seat]) s.players[seat].out = true;
  s.robot[seat] = true;
  s.mal[seat] = home(seat);
  return s;
}
