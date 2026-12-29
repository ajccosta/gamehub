// Button Soccer's rules: turn-based flick football (futebol de botão), as pure functions. A turn is one
// flick of one of your discs; everything then rolls, bumping into everything else, until it stops
// (only + - * / and Math.sqrt, so every device replays the same roll). Hit the ball with the flicked
// disc and you flick again, up to FLICKS in a row.
//
// Seat i plays for team i % 2 (team 0 defends the bottom goal) and a team's people take its turns in
// rotation; a team with nobody on it is the computer's, which the host plays (tick) a moment after the
// last roll has been shown.
import { W, H, GOAL, DT, SIZES, clamp, clone, goalLine, lineUp, centre, walls, bump, cap } from "./pitch.js";
import { COLORS } from "./art.js";
import { nextSeed as next } from "../bodies.js";
import { SKILL_SUMMARIES } from "./rules.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("soccer");

export const FR = 5.5, BR = 3.2;           // disc and ball radius
export const MAX_FLICK = 0.3;             // fastest a disc may be flicked (pitch units per ms)
export const FLICKS = 3;
const FRICTION = 0.9955, STOP = 0.003, WALL_E = 0.65, BODY_E = 0.85, BALL_M = 0.6, MAX_STEPS = 8000;
const THINK_MS = 700;                     // the computer waits this long after a roll has been shown
export const TARGETS = [3, 5, 7];
export const SKILLS = [[msg("Gentle"), .35, 12], [msg("Steady"), .12, 30], [msg("Sharp"), .03, 60]]; // [name, aim noise, tries]

export const SETTINGS = [
  { key: "size", label: "Discs a side", def: 5, options: () => SIZES.map(v => [v, t("{v} a side", { v })]), summary: v => t("{v} a side", { v }) },
  { key: "target", label: "Goals to win", def: 3, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "skill", label: "Computer", def: 1, options: () => SKILLS.map(([name], i) => [i, tr(name)]), summary: (v, n) => n === 1 ? tr(SKILL_SUMMARIES[v]) : "" },
];

const still = d => ({ team: d.team, slot: d.slot, x: d.x, y: d.y });

export function newGame(players, settings, now) {
  const n = SIZES.includes(settings.size) ? settings.size : 5;
  return {
    players: players.map(p => ({ ...p })), size: n,
    target: TARGETS.includes(settings.target) ? settings.target : 3,
    skill: SKILLS[settings.skill] ? settings.skill : 1,
    discs: lineUp(n).map(still), ball: { x: W / 2, y: H / 2 },
    members: [0, 1].map(team => players.map((_, i) => i).filter(i => i % 2 === team)),
    turn: now % 2 ? 1 : 0, rot: [0, 0], flicks: 0,
    score: [0, 0], last: null, replay: null, at: now, dur: 0, done: false, winner: -1, seed: now % 2147483647 || 1,
  };
}

// The seat to flick now, or -1 when it's the computer's turn (or over).
export function turnOf(g) {
  const m = g.members[g.turn];
  return g.done || !m.length ? -1 : m[g.rot[g.turn] % m.length];
}
export const computerTurn = g => !g.done && !g.members[g.turn].length;
export const computerTeam = (g, team) => !g.members[team].length;
export function teamColor(g, team) {
  const m = g.members[team];
  return m.length ? g.players[m[0]].color || "#888" : COLORS.computer[team];
}

// Rolls everything from the discs and ball at rest, disc d flicked at (vx, vy), until it all stops or
// the ball goes in. `each(bodies)` sees every step (the view's replay). Returns {discs, ball, into
// (the team whose goal it went into, or -1), touched (the flicked disc met the ball), ms}.
export function roll(discs, ball, d, vx, vy, each) {
  const bodies = discs.map(o => ({ ...o, vx: 0, vy: 0, r: FR, m: 1 }));
  const b = { x: ball.x, y: ball.y, vx: 0, vy: 0, r: BR, m: BALL_M, ball: true };
  bodies.push(b);
  bodies[d].vx = vx; bodies[d].vy = vy;
  let into = -1, touched = false, steps = 0;
  while (steps < MAX_STEPS) {
    steps++;
    let moving = false;
    for (const o of bodies) {
      if (o.vx === 0 && o.vy === 0) continue;
      o.x += o.vx * DT; o.y += o.vy * DT;
      o.vx *= FRICTION; o.vy *= FRICTION;
      if (o.vx * o.vx + o.vy * o.vy < STOP * STOP) { o.vx = 0; o.vy = 0; } else moving = true;
      const w = walls(o, o.r, WALL_E, o.ball);
      if (w >= 0) into = w;
    }
    if (into >= 0) break;
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const p = bodies[i], q = bodies[j];
      if (bump(p, p.r, p.m, q, q.r, q.m, BODY_E)) { moving = true; if (i === d && q.ball) touched = true; }
    }
    if (each) each(bodies);
    if (!moving) break;
  }
  return { discs: bodies.slice(0, -1).map(still), ball: { x: b.x, y: b.y }, into, touched, ms: steps * DT };
}

// The flick, everything rolled and the turn passed on.
function play(g, d, vx, vy, now) {
  const s = clone(g), r = roll(g.discs, g.ball, d, vx, vy), team = g.turn;
  s.replay = { discs: g.discs, ball: g.ball, d, vx, vy };
  s.at = now; s.dur = r.ms;
  s.discs = r.discs; s.ball = r.ball;
  const pass = () => { s.rot[team]++; s.flicks = 0; };
  if (r.into >= 0) {
    const scorer = 1 - r.into;
    s.score[scorer]++;
    s.last = { type: "goal", team: scorer, own: scorer !== team };
    pass();
    if (s.score[scorer] >= s.target) { s.done = true; s.winner = scorer; return s; }
    s.discs = lineUp(s.size).map(still); s.ball = { x: W / 2, y: H / 2 };
    s.turn = r.into;
  } else if (r.touched && g.flicks + 1 < FLICKS) {
    s.flicks = g.flicks + 1;
    s.last = { type: "again", team };
  } else {
    pass();
    s.turn = 1 - team;
    s.last = { type: r.touched ? "limit" : "miss", team };
  }
  return s;
}

// Actions:
//   {t: "flick", d, vx, vy}  the seat on turn flicks its team's disc d
//   {t: "cpu"}               anyone: the computer plays its flick, once the last roll has been shown
export function act(g, seat, a, now) {
  if (g.done || !a) return null;
  if (a.t === "cpu") return tick(g, now);
  if (a.t !== "flick" || seat !== turnOf(g) || !g.discs[a.d] || g.discs[a.d].team !== g.turn) return null;
  if (![a.vx, a.vy].every(Number.isFinite) || a.vx * a.vx + a.vy * a.vy < 1e-4) return null;
  const v = { vx: a.vx, vy: a.vy };
  cap(v, MAX_FLICK);
  return play(g, a.d, v.vx, v.vy, now);
}

export function tick(g, now) {
  if (!computerTurn(g) || now < g.at + g.dur + THINK_MS) return null;
  const f = choose(g);
  const s = play(g, f.d, f.vx, f.vy, now);
  s.seed = f.seed;
  return s;
}


// How good a roll's end is for `team`: a goal above all, else the ball well up the pitch, and the turn
// kept.
function worth(r, team) {
  if (r.into >= 0) return r.into === team ? -1000 : 1000;
  const up = team === 0 ? (H - r.ball.y) / H : r.ball.y / H, mouth = 1 - Math.min(1, Math.abs(r.ball.x - W / 2) / W);
  return up * 100 + mouth * 15 * up + (r.touched ? 12 : 0);
}

// The computer's flick: of a few tries at sending one of its discs through the ball towards the goal
// (fewer, and aimed less well, for a gentler computer), the one whose roll ends best.
export function choose(g) {
  const team = g.turn, [, noise, tries] = SKILLS[g.skill], b = g.ball;
  let seed = g.seed, best = null;
  const rand = () => (seed = next(seed)) / 2147483647;
  const own = g.discs.map((o, i) => [o, i]).filter(([o]) => o.team === team);
  for (let k = 0; k < tries; k++) {
    const [o, d] = own[k % own.length];
    const gx = W / 2 + (rand() - .5) * GOAL * .8, gy = goalLine(1 - team);
    let ux = gx - b.x, uy = gy - b.y, u = Math.sqrt(ux * ux + uy * uy) || 1;
    ux /= u; uy /= u;
    // Aim at the point behind the ball that sends it towards the goal, then miss a little.
    let ax = b.x - ux * (FR + BR) * .9 - o.x, ay = b.y - uy * (FR + BR) * .9 - o.y;
    const a = Math.sqrt(ax * ax + ay * ay) || 1;
    ax /= a; ay /= a;
    const wob = (rand() - .5) * 2 * noise;
    let fx = ax - ay * wob, fy = ay + ax * wob;
    const f = Math.sqrt(fx * fx + fy * fy);
    const speed = clamp(.06 + a * .0026 + rand() * .12, .06, MAX_FLICK);
    fx = fx / f * speed; fy = fy / f * speed;
    const score = worth(roll(g.discs, g.ball, d, fx, fy), team) + rand();
    if (!best || score > best.score) best = { d, vx: fx, vy: fy, score };
  }
  return { ...best, seed };
}

// A player who leaves: their team's turns go to the rest of it, or to the computer.
export function removePlayer(g, seat, now) {
  if (g.done) return g;   // the result stands
  const s = clone(g);
  if (s.players[seat]) s.players[seat].out = true;
  const team = s.members.findIndex(m => m.includes(seat));
  if (team < 0) return s;
  const m = s.members[team], k = m.indexOf(seat), on = s.rot[team] % m.length;
  m.splice(k, 1);
  if (k < on) s.rot[team]--;
  if (!m.length && s.turn === team) { s.at = now; s.dur = 0; }
  return s;
}
