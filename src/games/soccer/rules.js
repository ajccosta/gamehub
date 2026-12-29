// Soccer's rules: real-time top-down football, a disc per player, as pure functions. Built like Air
// Hockey: the ball and the computer's players are simulated in fixed steps of DT ms from the state's
// time g.t, so every device holding the same state works out the same ball at any later moment. The
// state changes only when a person's player meets the ball (their own device sees it and sends a hit
// or a kick) and when the host folds the simulation in (tick). Where people's players are isn't part of
// the game: the view passes it round on the hub's live channel, and they run through each other.
//
// Seat i plays for team i % 2 (team 0 defends the bottom goal); every place nobody plays is the
// computer's.
import { W, H, GOAL, DT, SIZES, snap, clamp, clone, inMouth, goalLine, spot, lineUp, centre, keepOn, walls, bump, cap } from "./pitch.js";
import { COLORS } from "./art.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("soccer");

export const BR = 2.6, PR = 4.2;          // ball and player radius
export const RUN_V = 0.055;               // a person's top speed (pitch units per ms)
export const KICK_V = 0.2, KICK_REACH = PR + BR + 2.5;
const FRICTION = 0.9985, WALL_E = 0.6, TOUCH_E = 0.35, MAX_V = 0.24;
const SERVE_MS = 1500, START_MS = 2000;   // the ball waits on the spot this long after a goal and at the start
const SLACK = 5;                          // how much further than touching a hit may be: devices see slightly different balls
const EARLY = 500, LATE = 3000;           // how far a hit's time may be from the host's clock
const FOLD_LAG = 1000, FOLD_EVERY = 3000;
const ROBOT_COOL = 450;                   // the computer kicks at most this often per player
const STALL_MS = 2500, STALL_R = 8, DROP_MS = 700; // a ball held this long in one spot is dropped nearer the middle
export const TARGETS = [3, 5, 7, 10];
export const SKILLS = [[msg("Gentle"), 0.034], [msg("Steady"), 0.044], [msg("Sharp"), 0.053]];
export const SKILL_SUMMARIES = [msg("gentle computer"), msg("steady computer"), msg("sharp computer")];

export const SETTINGS = [
  { key: "size", label: "Players a side", def: 3, options: () => SIZES.map(v => [v, t("{v} a side", { v })]), summary: (v, n) => t("{v} a side", { v: Math.max(v, Math.ceil(n / 2)) }) },
  { key: "target", label: "Goals to win", def: 5, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v}", { v }) },
  { key: "skill", label: "Computer", def: 1, options: () => SKILLS.map(([name], i) => [i, tr(name)]), summary: v => tr(SKILL_SUMMARIES[v]) },
];

export const discOf = (g, seat) => g.discs.findIndex(d => d.seat === seat);
const dist = (a, b) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
// Which way team attacks, in y.
const up = team => team === 0 ? -1 : 1;

export function newGame(players, settings, now) {
  const t = snap(now), n = clamp(Math.max(SIZES.includes(settings.size) ? settings.size : 3, Math.ceil(players.length / 2)), 1, 5);
  const discs = lineUp(n).map(d => ({ ...d, seat: -1, cool: 0 }));
  // People take the places furthest forward, so the computer keeps goal.
  players.forEach((p, i) => {
    const team = i % 2, k = n - 1 - Math.floor(i / 2);
    discs[team * n + k].seat = i;
  });
  return {
    players: players.map(p => ({ ...p })), size: n,
    target: TARGETS.includes(settings.target) ? settings.target : 5,
    skill: SKILLS[settings.skill] ? settings.skill : 1,
    t, ball: centre(), serveAt: t + START_MS, discs, hold: { x: W / 2, y: H / 2, t },
    score: [0, 0], last: null, done: false, winner: -1,
  };
}

// A team's colour: its first person's, or the computer's grey.
export function teamColor(g, team) {
  const d = g.discs.find(d => d.team === team && d.seat >= 0 && !g.players[d.seat].out);
  return d ? g.players[d.seat].color || "#888" : COLORS.computer[team];
}

// A triangle wave in -1..1 with the given period: where the computer aims in the goal mouth.
const wave = (t, period) => { const f = (t % period) / period; return f < .5 ? 4 * f - 1 : 3 - 4 * f; };

// Where a computer player heads this step, and whether it kicks. Each team's computer player nearest
// the ball goes for it (the keeper only near its own goal), coming round behind it to face the goal it
// attacks; the keeper otherwise stands on its line in front of the ball, and the rest keep their
// places, drawn along with the ball.
function robots(s) {
  const b = s.ball, n = s.size;
  for (const team of [0, 1]) {
    const mine = s.discs.filter(d => d.team === team && d.seat < 0);
    if (!mine.length) continue;
    const near = Math.abs(b.y - goalLine(team)) < 26 && Math.abs(b.x - W / 2) < 30; // the ball in the keeper's box
    const keeper = d => n > 2 && d.slot === 0; // two a side both play out
    let chaser = null;
    for (const d of mine) if ((!keeper(d) || near || mine.length === 1) && (!chaser || dist(d, b) < dist(chaser, b))) chaser = d;
    for (const d of mine) {
      let tx, ty;
      if (d === chaser) {
        // It shoots for the side of the goal the other keeper leaves open.
        const keep = n > 2 && s.discs.find(o => o.team !== team && o.slot === 0);
        const gx = W / 2 + (keep ? (keep.x <= W / 2 ? 1 : -1) * GOAL * .3 + wave(s.t + team * 1700, 3200) * GOAL * .08 : wave(s.t + team * 1700, 3200) * GOAL * .3), gy = goalLine(1 - team);
        let ux = gx - b.x, uy = gy - b.y;
        const u = Math.sqrt(ux * ux + uy * uy) || 1;
        ux /= u; uy /= u;
        const ahead = (d.x - b.x) * ux + (d.y - b.y) * uy;
        // Behind the ball it runs on through it; level with it, it gets behind it; in front of it, it
        // goes round, on its own side unless that is against the touchline.
        const { x: bx, y: by } = keepOn({ x: b.x - ux * (PR + BR + 2), y: b.y - uy * (PR + BR + 2) }, PR);
        const side = (d.x - b.x) * -uy + (d.y - b.y) * ux > 0 ? 1 : -1, px = -uy * side;
        const round = px * (b.x < PR * 3 ? 1 : b.x > W - PR * 3 ? -1 : px) < 0 ? -side : side;
        if (ahead < -PR * .5) { tx = b.x + ux * 6; ty = b.y + uy * 6; }
        else if (ahead < PR) { tx = bx; ty = by; }
        else { tx = bx - uy * round * (PR + BR + 3); ty = by + ux * round * (PR + BR + 3); }
        // Touching the ball from anywhere roughly behind it, it kicks it between the way it faces and
        // the goal, which gets a ball out from along the touchline.
        const e = dist(d, b) || 1, fx = (b.x - d.x) / e, fy = (b.y - d.y) / e;
        // In a corner or against a line, where it can't get behind the ball, it kicks it out towards
        // the middle from whichever side.
        const c = b.x - W / 2, cy = b.y - H / 2, cn = Math.sqrt(c * c + cy * cy) || 1;
        const tight = b.x < PR * 3 || b.x > W - PR * 3 || ((b.y < PR * 3 || b.y > H - PR * 3) && !inMouth(b.x));
        if (e < KICK_REACH && s.t >= d.cool && (tight || fx * ux + fy * uy > -.4)) {
          let kx = fx + ux - (tight ? 2 * c / cn : 0), ky = fy + uy - (tight ? 2 * cy / cn : 0);
          const k = Math.sqrt(kx * kx + ky * ky) || 1;
          kx /= k; ky /= k;
          // With a player of the other team right in the way, it plays it out to the side with more
          // room instead, so two players pushing against each other don't hold the ball for ever.
          const block = s.discs.some(o => o.team !== team && dist(o, b) < PR + BR + 4 && ((o.x - b.x) * kx + (o.y - b.y) * ky) / (dist(o, b) || 1) > .5);
          if (block) { const out = (W / 2 - b.x) * -ky + (H / 2 - b.y) * kx >= 0 ? 1 : -1; [kx, ky] = [(kx - ky * out) / 1.414, (ky + kx * out) / 1.414]; }
          // Never back into the kicker itself.
          const back = kx * fx + ky * fy;
          if (back < 0) { kx -= back * fx; ky -= back * fy; const k2 = Math.sqrt(kx * kx + ky * ky) || 1; kx /= k2; ky /= k2; }
          b.vx = kx * KICK_V; b.vy = ky * KICK_V;
          d.cool = s.t + ROBOT_COOL;
        }
      } else if (keeper(d)) {
        tx = W / 2 + clamp((b.x - W / 2) * .25, -GOAL * .25, GOAL * .25);
        ty = goalLine(team) + up(team) * 7;
      } else {
        const home = spot(team, n, d.slot);
        tx = home.x + (b.x - W / 2) * .35;
        ty = clamp(home.y + (b.y - H / 2) * .55, 14, H - 14); // not down on the goal line with the ball
      }
      const max = SKILLS[s.skill][1] * DT;
      let dx = tx - d.x, dy = ty - d.y;
      // A player in the way is run round, not pushed against (away from the ball, where it may be tackling).
      const o = dist(d, b) > PR * 4 && s.discs.find(o => o !== d && dist(o, d) < PR * 2 + 1.5 && (o.x - d.x) * dx + (o.y - d.y) * dy > 0);
      if (o) { const turn = (o.x - d.x) * dy - (o.y - d.y) * dx > 0 ? 1 : -1; [dx, dy] = [dx * .5 - dy * turn * .87, dy * .5 + dx * turn * .87]; }
      const e = Math.sqrt(dx * dx + dy * dy);
      if (e > max) { dx *= max / e; dy *= max / e; }
      d.x += dx; d.y += dy; d.vx = dx / DT; d.vy = dy / DT;
      keepOn(d, PR);
    }
  }
}

function goal(s, scorer) {
  s.score[scorer]++;
  s.last = { type: "goal", team: scorer, at: s.t };
  if (s.score[scorer] >= s.target) { s.done = true; s.winner = scorer; return; }
  s.ball = centre();
  s.serveAt = s.t + SERVE_MS;
  s.hold = { x: W / 2, y: H / 2, t: s.serveAt };
  for (const d of s.discs) Object.assign(d, spot(d.team, s.size, d.slot));
}

function step(s) {
  s.t += DT;
  if (s.t <= s.serveAt) return;
  robots(s);
  const b = s.ball;
  b.x += b.vx * DT; b.y += b.vy * DT;
  b.vx *= FRICTION; b.vy *= FRICTION;
  if (b.vx * b.vx + b.vy * b.vy < 1e-10) { b.vx = 0; b.vy = 0; }
  const into = walls(b, BR, WALL_E, true);
  if (into >= 0) return goal(s, 1 - into);
  const robo = s.discs.filter(d => d.seat < 0);
  for (const d of robo) bump(d, PR, 0, b, BR, 1, TOUCH_E);
  for (let i = 0; i < robo.length; i++) for (let j = i + 1; j < robo.length; j++) bump(robo[i], PR, 1, robo[j], PR, 1, 0);
  // Players don't squeeze the ball out over a line.
  b.x = clamp(b.x, BR, W - BR);
  if (!inMouth(b.x)) b.y = clamp(b.y, BR, H - BR);
  cap(b, MAX_V);
  // A ball pinned in one spot (in a corner, between two players pushing at it) is dropped a little
  // nearer the middle.
  const h = s.hold;
  if (dist(b, h) > STALL_R) Object.assign(h, { x: b.x, y: b.y, t: s.t });
  else if (s.t - h.t > STALL_MS) {
    Object.assign(b, { x: b.x + (W / 2 - b.x) * .35, y: b.y + (H / 2 - b.y) * .25, vx: 0, vy: 0 });
    Object.assign(h, { x: b.x, y: b.y, t: s.t + DROP_MS });
    s.serveAt = s.t + DROP_MS;
  }
}

// Runs s (changed in place) on to time `to`, or until the game ends.
export function stepTo(s, to) {
  while (s.t + DT <= to && !s.done) step(s);
  return s;
}
export const advance = (g, to) => stepTo(clone(g), to);

// Actions, from a seat whose player a person steers:
//   {t: "hit", at, x, y, vx, vy}  their player, at x, y running vx, vy, met the ball at time `at`
//   {t: "kick", at, x, y}         their player, at x, y, kicked the ball at time `at`
//   {t: "robot"}                  the computer takes their player over
//   {t: "sync"}                   run the ball on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a) return null;
  if (a.t === "sync") { const to = snap(now); return to > g.t ? advance(g, to) : null; }
  const i = discOf(g, seat);
  if (i < 0) return null;
  if (a.t === "robot") {
    const s = advance(g, Math.max(g.t, snap(now)));
    s.discs[i].seat = -1;
    return s;
  }
  if ((a.t !== "hit" && a.t !== "kick") || ![a.at, a.x, a.y, ...(a.t === "hit" ? [a.vx, a.vy] : [])].every(Number.isFinite)) return null;
  const at = snap(a.at);
  if (at < g.t || at < now - LATE || at > now + EARLY) return null;
  const s = advance(g, at);
  if (s.done || s.t !== at || at <= s.serveAt) return null;
  const b = s.ball, m = keepOn({ x: a.x, y: a.y, vx: 0, vy: 0 }, PR), d = dist(m, b);
  if (d >= (a.t === "kick" ? KICK_REACH : PR + BR) + SLACK) return null;
  if (a.t === "kick") {
    const e = d || 1;
    b.vx = (b.x - m.x) / e * KICK_V; b.vy = (b.y - m.y) / e * KICK_V;
  } else {
    m.vx = a.vx; m.vy = a.vy;
    cap(m, RUN_V);
    if (d > PR + BR - .01) { const k = (PR + BR - .01) / d; m.x = b.x - (b.x - m.x) * k; m.y = b.y - (b.y - m.y) * k; }
    bump(m, PR, 0, b, BR, 1, TOUCH_E);
    cap(b, MAX_V);
  }
  Object.assign(s.discs[i], { x: m.x, y: m.y });
  return s;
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

// A player who leaves hands their place to the computer.
export function removePlayer(g, seat, now) {
  if (g.done) return g;   // the result stands
  const s = advance(g, Math.max(g.t, snap(now))), i = discOf(s, seat);
  if (s.players[seat]) s.players[seat].out = true;
  if (i >= 0) s.discs[i].seat = -1;
  return s;
}
