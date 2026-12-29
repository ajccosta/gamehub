// Cabeceiras' rules: football one against one, seen from the side, as pure functions.
//
// Like Mortágua, a match is simulated in fixed steps of DT ms from the state's time g.t, so every device
// holding the same state works out the same match at any later moment (only + - * / and Math.sqrt, and
// randomness drawn from the seed and the step's time). What players do is a queue of control changes
// (g.inputs: which way they run, whether jump and kick are held), each stamped with the host's time it
// happened; the simulation applies each at its time. The host folds the simulation in every second or so
// (tick), FOLD_LAG behind its clock, so a change that took a moment to arrive still lands where it happened,
// and every device re-runs from the folded state with the changes it has (view.js). g.last holds each seat's
// newest change the host has taken.
//
// A game goes through phases: "pick" (everyone chooses a head and, in the championship, buys upgrades),
// then "play", then in a championship "pick" again before each match. Only "play" is simulated.
//
// Positions are in pitch units with y growing downwards; speeds in units per second; times in ms.
import { bump, bounce, cap, clamp, clone } from "../bodies.js";
import { HEADS, headOf } from "./heads.js";
import { PITCHES } from "./pitches.js";
import { POWERS, powerOf } from "./powers.js";
import { FEATS } from "./feats.js";
import { UPGRADES, MAX_UP, priceOf, PAY } from "./upgrades.js";
import { LEVELS, levelOf, CUP, SERIES } from "./levels.js";
import { t as tx, tr, msg } from "./words.js";
export { LEVELS };

export const DT = 20;
const SUB = 2, H = DT / 1000 / SUB;            // the ball moves in SUB smaller steps of H seconds
const FOLD_LAG = 1000, FOLD_EVERY = 1000;
export const EARLY = 500, LATE = FOLD_LAG - 100;      // how far a control change's time may be from the host's clock
const MAX_INPUTS = 400;
export const W = 800, GROUND = 400, HIGH = 450;       // the pitch: its width, where the ground is, the picture's height
const TOP = 5;

// ---- How it feels: every number of the ball, the head and the boot in one place ------------------
export const FEEL = {
  grav: 300, ballR: 10, ballMax: 820, bounce: .6, roll: .6,        // the ball: light and floaty
  headR: 20, stand: 26, footR: 8, foot: 18,                        // a head on a boot; `stand` is the head's height
  run: 195, grip: .2, jump: 245, pGrav: 560,
  headE: .6, bootE: .6, barE: .6, wallE: .5,                       // how lively the ball leaves each
  hip: 4, leg: 33, legR: 7,                                        // the leg: hung `hip` under the head's centre
  up: 12, down: 6, swing: 2.01,                                    // how fast it swings up and falls back, and its arc
  tap: 130,                                                        // the shortest swing a tap gives, ms
  shove: 330, stuck: 7000,
};
const F = FEEL;
export const GOAL = { w: 62, h: 110, bar: 5, line: 46 };
const KO_MS = 2600, AGAIN_MS = 1800, GOAL_MS = 1100, OVER_MS = 2200, FX_MS = 900;
const PICK_MS = 45000, GOLDEN_MAX = 120000;
const BUBBLE_MS = 20000, BUBBLE_R = 24;
export const THINGS = { bomb: { r: 11, fuse: 500, blast: 75, stun: 2000 }, goat: { r: 17, v: 100, ms: 16000 } };

// The leg's way from hanging (index 0, just behind straight down) to straight ahead (the last): each entry
// is the one before turned 2.5 degrees, so no device needs sines.
const TURN = [0.9990482215818578, 0.043619387365336], LEG = [[-0.42261826174069944, 0.9063077870366499]];
for (let k = 0; k < 46; k++) { const [x, y] = LEG[k]; LEG.push([x * TURN[0] + y * TURN[1], y * TURN[0] - x * TURN[1]]); }
// The leg's direction (facing right) with the swing at u, 0 hanging to 1 raised.
export function legDir(u) {
  const k = u * (LEG.length - 1), i = Math.min(Math.floor(k), LEG.length - 2), r = k - i;
  return [LEG[i][0] + (LEG[i + 1][0] - LEG[i][0]) * r, LEG[i][1] + (LEG[i + 1][1] - LEG[i][1]) * r];
}

// ---- Settings -------------------------------------------------------------------------------------
export const MODES = [{ id: "match", name: msg("One match") }, { id: "cup", name: msg("Championship") }];
// How long a match is: a time, or a number of goals. The lobby keeps settings as numbers: places in these lists.
export const LENGTHS = [{ ms: 60000 }, { ms: 90000 }, { goals: 3 }, { goals: 5 }, { goals: 7 }];
export const RATES = [{ name: msg("None"), every: 0 }, { name: msg("Few"), every: 13000 }, { name: msg("Normal"), every: 6700 }, { name: msg("Lots"), every: 3000 }];
const lengthText = l => l.ms ? tx("{n} seconds", { n: l.ms / 1000 }) : tx("First to {n}", { n: l.goals });
const RANDOM = PITCHES.length;
export const SETTINGS = [
  { key: "mode", label: "Mode", def: 0, options: () => MODES.map((m, i) => [i, tr(m.name)]), summary: v => tr((MODES[v] || MODES[0]).name),
    hint: "The championship is a run of matches with money to spend on upgrades: alone, against ever better computers; two people, best of five." },
  { key: "len", label: "Match", def: 0, options: () => LENGTHS.map((l, i) => [i, lengthText(l)]), summary: v => lengthText(LENGTHS[v] || LENGTHS[0]) },
  { key: "powers", label: "Power-ups", def: 2, options: () => RATES.map((r, i) => [i, tr(r.name)]), summary: v => v === 2 ? "" : tx("power-ups: {how}", { how: tr((RATES[v] || RATES[2]).name).toLowerCase() }) },
  { key: "pitch", label: "Pitch", def: RANDOM, options: () => [[RANDOM, tx("Surprise")], ...PITCHES.map((p, i) => [i, tr(p.name)])], summary: v => PITCHES[v] ? tr(PITCHES[v].name) : "", hidden: st => st.mode === 1 },
];

// ---- Small helpers ----------------------------------------------------------------------------------
export const snap = (t, k = DT) => Math.floor(t / k) * k;
// A number in 0..1 that every device draws the same from the seed, the time and k.
function draw(seed, t, k) {
  let h = Math.imul((t % 1e9) ^ Math.imul(k + 1, 0x9e3779b9) ^ seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const pickOf = (list, r) => list[Math.floor(r * list.length)];
export const pitchOf = s => PITCHES.find(p => p.id === s.pitch) || PITCHES[0];
export const faces = seat => seat ? -1 : 1;     // the first player attacks the right goal, the second the left
const addFx = (s, k, x, y, more) => { s.fx.push({ k, at: s.t, x, y, ...more }); };

// What stat `k` of a seat (or of the ball, seat -1) is multiplied by just now.
export function stat(s, seat, k) {
  let v = 1;
  for (const e of s.eff) if (e.s === seat) { const m = powerOf(e.k).mul[k]; if (m !== undefined) v *= m; }
  if (seat >= 0) {
    const h = headOf(s.who[seat]), up = UPGRADES.find(u => u.id === k);
    if (h[k]) v *= h[k];
    if (up) v *= 1 + up.step * s.ups[seat][k];
  }
  return v;
}
export const ballR = s => F.ballR * stat(s, -1, "r");
// How high the goal seat defends is; in golden goal both keep growing until somebody scores.
export const goalH = (s, seat) => GOAL.h * Math.min(2.2, stat(s, seat, "goal") * (1 + (s.golden ? s.extra / 40000 : 0)));
export const sizeOf = (s, seat) => stat(s, seat, "size");

// Where the pitch's solids are at time t: [x1, y1, x2, y2, half thickness].
export function solidsAt(pitch, t) {
  if (!pitch.solids) return [];
  let dx = 0, dy = 0;
  const w = pitch.sway;
  if (w) { const u = (t % w.every) / w.every, tri = u < .5 ? 4 * u - 1 : 3 - 4 * u; dx = w.x * tri; dy = w.y * tri; }
  return pitch.solids.map(([a, b, c, d, r]) => [W / 2 + a + dx, GROUND - b - dy, W / 2 + c + dx, GROUND - d - dy, r]);
}
// The crossbars, a little lower towards the pitch so nothing stays on top of them.
export const bars = s => [0, 1].map(i => { const y = GROUND - goalH(s, i), a = i ? W : 0; return [a, y - 9, a + faces(i) * GOAL.w, y, GOAL.bar]; });
// How hard the wind blows at time t, -1 to 1.
export const windAt = (s, t = s.t) => { const u = ((t + s.seed % 9000) % 9000) / 9000; return pitchOf(s).wind ? (u < .5 ? 4 * u - 1 : 3 - 4 * u) : 0; };

// ---- A new game -----------------------------------------------------------------------------------------

// Players with `ai` ({level}) are computer seats from the lobby; one player alone gets a computer to play.
export function newGame(players, settings, now) {
  const all = players.slice(0, 2).map(p => ({ ...p }));
  if (all.length < 2) all.push({ name: "Computer", color: "#8a8f98", computer: true });
  const seed = Math.floor(now) % 2147483647, robot = all.map(p => !!(p.ai || p.computer));
  const at = (v, list, def) => list[v] ? +v : def;
  const g = {
    seed, t: snap(now), phase: "pick", until: snap(now) + PICK_MS,
    mode: (MODES[settings.mode] || MODES[0]).id, len: at(settings.len, LENGTHS, 0), rate: at(settings.powers, RATES, 2),
    place: PITCHES[settings.pitch] ? PITCHES[settings.pitch].id : null,
    players: all, robot, level: all.map(p => levelOf(p.ai && p.ai.level).id),
    solo: robot.filter(r => !r).length === 1,
    round: 0, wins: [0, 0], cash: [0, 0], ups: all.map(() => ({ run: 0, jump: 0, kick: 0 })),
    who: all.map((_, i) => Math.floor(draw(seed, 0, i) * HEADS.length)), ready: [...robot], feats: [[], []],
    inputs: [], last: [0, 0], done: false, winners: [],
  };
  if (g.who[0] === g.who[1]) g.who[1] = (g.who[1] + 1) % HEADS.length;
  setMatch(g);
  return g.ready.every(Boolean) ? kickOff(g, now) : g;
}
export const isLadder = s => s.mode === "cup" && s.solo;
export const rounds = s => s.mode !== "cup" ? 1 : s.solo ? CUP.length : SERIES;

// The computer's seat when somebody plays alone, even after they left and both seats play themselves.
const rival = s => s.players.findIndex(p => p.ai || p.computer);

// Sets up the round's match (where, against whom) and clears the pitch; it starts with kickOff.
function setMatch(s) {
  if (isLadder(s)) {
    const r = CUP[s.round], c = rival(s);
    s.pitch = r.pitch; s.level[c] = r.level;
    s.who[c] = HEADS.findIndex(h => h.id === r.head);
    for (const u of UPGRADES) s.ups[c][u.id] = r.ups;
  } else if (s.mode === "cup") {
    // Each match on another pitch: a walk round the list from a drawn start.
    s.pitch = PITCHES[(Math.floor(draw(s.seed, 0, 9) * PITCHES.length) + s.round * 3) % PITCHES.length].id;
  } else s.pitch = s.place || pickOf(PITCHES, draw(s.seed, 0, 9)).id;
  Object.assign(s, { score: [0, 0], worst: [0, 0], played: 0, golden: false, extra: 0, overAt: 0, eff: [], bubbles: [], things: [], fx: [], nextPower: 0, id: 1 });
  line(s, 0);
}
// Everyone to their places and the ball to the middle, to be let go at `ko`.
function line(s, ko) {
  s.ko = ko; s.goalAt = 0;
  s.p = [0, 1].map(i => ({ ...(s.p ? { m: s.p[i].m, j: s.p[i].j, k: s.p[i].k } : { m: 0, j: false, k: false }),
    x: i ? 600 : 200, y: GROUND - F.stand * sizeOf(s, i), vx: 0, vy: 0, on: true, u: 0, kt: 0, jt: 0, stun: 0, lookAt: 0, shoved: 0 }));
  s.b = { x: W / 2, y: 170, vx: (draw(s.seed, ko, 3) - .5) * 200, vy: -100, by: -1, how: "", air: false, from: 0, touched: ko };
}
function kickOff(s, now) {
  s.t = snap(now); s.phase = "play"; s.inputs = [];
  s.p.forEach(p => { p.m = 0; p.j = p.k = false; });
  line(s, s.t + KO_MS);
  s.nextPower = RATES[s.rate].every / 2;
  return s;
}

// ---- One step ------------------------------------------------------------------------------------------

function step(s) {
  const t = s.t, live = t >= s.ko;
  while (s.inputs.length && s.inputs[0].at <= t) applyInput(s, s.inputs.shift());
  if (live) {
    if (t === s.ko) addFx(s, "whistle", W / 2, 100);
    [0, 1].forEach(i => { if (s.robot[i]) robot(s, i); });
    [0, 1].forEach(i => movePlayer(s, i));
    apart(s);
    moveBall(s);
    moveThings(s);
    if (!s.overAt) {
      s.played += DT;
      if (s.golden) s.extra += DT;
      powers(s);
      if (!s.goalAt) { checkGoal(s); checkTime(s); }
    }
  }
  s.eff = s.eff.filter(e => t < e.until);
  s.fx = s.fx.filter(e => t - e.at < (e.k === "goal" || e.k === "feat" || e.k === "power" ? 1800 : FX_MS));
  s.t += DT;
  if (s.overAt && s.t >= s.overAt) return endMatch(s);
  if (s.goalAt && !s.overAt && s.t >= s.goalAt) {
    Object.assign(s, { eff: [], bubbles: [], things: [] });
    line(s, s.t + AGAIN_MS);
  }
}

// A press counts even if the key is up again before the next step: it stays wanted for a moment.
function applyInput(s, a) {
  if (!s.robot[a.s]) press(s, a.s, a);
}
function press(s, i, { m, j, k }) {
  const p = s.p[i];
  if (j && !p.j) p.jt = s.t + 120;
  if (k && !p.k) p.kt = Math.max(s.t, s.ko) + F.tap;
  p.m = m; p.j = j; p.k = k;
}

const stunned = (s, p) => s.t < p.stun;
const grav = s => pitchOf(s).grav || 1;

function movePlayer(s, i) {
  const p = s.p[i], pitch = pitchOf(s), z = sizeOf(s, i), dt = DT / 1000, out = stunned(s, p);
  const want = out ? 0 : p.m * F.run * stat(s, i, "run"), grip = (pitch.grip || F.grip) * (p.on || !pitch.grip ? 1 : .6);
  p.vx += (want - p.vx) * grip;
  if (p.on && !out && (p.j || s.t < p.jt)) {
    const v = F.jump * stat(s, i, "jump");
    if (v > 0) { p.vy = -v; p.on = false; p.jt = 0; addFx(s, "jump", p.x, p.y + F.stand * z, { s: i }); }
  }
  p.vy += F.pGrav * grav(s) * dt;
  p.x += p.vx * dt; p.y += p.vy * dt;
  const falling = p.vy >= 0;
  p.on = false;
  // The head and the foot each keep out of the crossbars and whatever stands on the pitch.
  for (const seg of [...bars(s), ...solidsAt(pitch, s.t)]) for (const [oy, r] of [[0, F.headR], [F.foot, F.footR]]) {
    const c = { x: p.x, y: p.y + oy * z, vx: p.vx, vy: p.vy }, y0 = c.y;
    if (!bounce(c, r * z + seg[4], seg, 0)) continue;
    p.x = c.x; p.y = c.y - oy * z; p.vx = c.vx; p.vy = c.vy;
    if (falling && c.y < y0) p.on = true;
  }
  const floor = GROUND - F.stand * z;
  if (p.y >= floor) { p.y = floor; p.vy = Math.min(p.vy, 0); p.on = true; }
  if (p.y < TOP + F.headR * z) { p.y = TOP + F.headR * z; p.vy = Math.max(0, p.vy); }
  p.x = clamp(p.x, F.headR * z, W - F.headR * z);
}

// The two players keep out of each other: one coming down on the other's head stands on it (and can jump
// off it), otherwise they push each other aside. A boot swinging into the other's head shoves them.
const EASE = 5;       // how far they part in one step at most, so nobody jumps on screen
function apart(s) {
  const [a, b] = s.p, za = sizeOf(s, 0), zb = sizeOf(s, 1), r = F.headR * (za + zb), dx = b.x - a.x;
  const [hi, lo, zh, zl] = a.y < b.y ? [a, b, za, zb] : [b, a, zb, za];
  const rest = F.stand * zh + F.headR * zl, dy = lo.y - hi.y;
  if (Math.abs(dx) < r * .7 && dy < rest && dy > rest * .6 && hi.vy >= lo.vy) {
    hi.y = Math.max(lo.y - rest, hi.y - EASE); hi.vy = Math.min(hi.vy, lo.vy); hi.on = true;
  } else if (Math.abs(dx) < r && dy < r * .8) {
    const push = Math.min(EASE, (r - Math.abs(dx)) / 2), way = dx > 0 || (dx === 0) ? 1 : -1;
    a.x = clamp(a.x - way * push, F.headR * za, W - F.headR * za); b.x = clamp(b.x + way * push, F.headR * zb, W - F.headR * zb);
    const v = (a.vx + b.vx) / 2;
    if ((a.vx - b.vx) * way > 0) { a.vx = v; b.vx = v; }
  }
  s.p.forEach((p, i) => {
    const q = s.p[1 - i], f = faces(i), z = i ? zb : za;
    if (!(p.u > .3 && p.u < .95 && swinging(s, i)) || s.t < q.shoved) return;
    const [ux, uy] = legDir(p.u), tx = p.x + f * ux * F.leg * z, ty = p.y + (F.hip + uy * F.leg) * z, hx = q.x - tx, hy = q.y - ty;
    const reach = F.headR * sizeOf(s, 1 - i) + F.legR * z;
    if (hx * hx + hy * hy > reach * reach) return;
    q.vx += f * F.shove; q.vy -= 60; q.shoved = s.t + 500;
    addFx(s, "shove", tx, ty, { s: i });
  });
}

const swinging = (s, i) => (s.p[i].k || s.t < s.p[i].kt) && !stunned(s, s.p[i]) && stat(s, i, "kick") > 0;

// The ball, in small steps: it flies, bounces off the ground, walls, crossbars and heads, and off the leg,
// which passes on its own speed where it meets the ball. No shot is scripted: a boot that comes from under
// the ball lifts it, one that meets it late drives it forward.
function moveBall(s) {
  const b = s.b, pitch = pitchOf(s), r = ballR(s), lively = stat(s, -1, "bounce"), E = e => Math.min(.95, e * lively);
  const floorE = E(pitch.bounce || F.bounce), wind = (pitch.wind || 0) * windAt(s);
  const segs = [...bars(s), ...solidsAt(pitch, s.t)], roll = 1 - (1 - (pitch.roll || F.roll)) * H;
  const hard = (vx, vy, k = "bounce") => { const x = b.vx - vx, y = b.vy - vy; if (x * x + y * y > 200 * 200) addFx(s, k, b.x, b.y, { v: Math.min(1, Math.sqrt(x * x + y * y) / 700) }); };
  for (let n = 0; n < SUB; n++) {
    b.vy += F.grav * grav(s) * H; b.vx += wind * H * (b.y < GROUND - r - 2 ? 1 : .3);
    b.x += b.vx * H; b.y += b.vy * H;
    const met = [];
    s.p.forEach((p, i) => {
      const z = sizeOf(s, i), vx = b.vx, vy = b.vy, f = faces(i), up = swinging(s, i), u0 = p.u;
      p.u += up ? (1 - p.u) * F.up * Math.max(.5, stat(s, i, "kick")) * H : -p.u * F.down * H;
      let how = "";
      if (bump({ x: p.x, y: p.y, vx: p.vx, vy: p.vy }, F.headR * z, 0, b, r, 1, E(F.headE))) how = "head";
      // The leg: a line from the hip to the toe, turning.
      const [ux, uy] = legDir(p.u), hx = p.x, hy = p.y + F.hip * z, L = F.leg * z;
      const along = clamp((b.x - hx) * f * ux + (b.y - hy) * uy, 0, L), w = (p.u - u0) * F.swing / H;
      const legs = p.u > .03 && bounce(b, r + F.legR * z, [hx, hy, hx + f * ux * L, hy + uy * L], w > 0 ? F.bootE : .1, p.vx + f * uy * along * w, p.vy - ux * along * w);
      if (legs) how = "boot";
      if (!how) return;
      met.push(i);
      hard(vx, vy, how === "boot" && w > 3 ? "kick" : "bounce");
      Object.assign(b, { by: i, how, air: !p.on, from: i ? W - p.x : p.x, touched: s.t });
    });
    // Squeezed between the two of them it pops up.
    if (met.length > 1 || (met.length && b.by !== b.was && s.t - b.wasAt < 60 && Math.abs(s.p[0].x - s.p[1].x) < 2.6 * F.headR)) b.vy = Math.min(b.vy, -230);
    if (met.length) { b.was = b.by; b.wasAt = s.t; }
    for (const seg of segs) { const vx = b.vx, vy = b.vy; if (bounce(b, r + seg[4], seg, E(F.barE))) hard(vx, vy, "bar"); }
    for (const o of s.things) if (o.k === "goat" && bump({ ...o }, THINGS.goat.r, 0, b, r, 1, E(F.headE))) b.touched = s.t;
    if (b.y > GROUND - r) {
      b.y = GROUND - r;
      const vy = b.vy;
      b.vy = vy > 0 ? (vy > 24 ? -vy * floorE : 0) : vy;
      hard(b.vx, vy);
      b.vx *= roll;
    }
    if (b.x < r) { b.x = r; const v = b.vx; b.vx = Math.abs(v) * E(F.wallE); hard(v, b.vy); }
    if (b.x > W - r) { b.x = W - r; const v = b.vx; b.vx = -Math.abs(v) * E(F.wallE); hard(v, b.vy); }
    if (b.y < TOP + r) { b.y = TOP + r; b.vy = Math.abs(b.vy) * E(F.wallE); }
    cap(b, F.ballMax);
  }
  // Nobody has touched it for a while: it comes down from the middle again.
  if (s.t - b.touched > F.stuck && !s.goalAt && !s.overAt) Object.assign(b, { x: W / 2, y: 60, vx: (draw(s.seed, s.t, 4) - .5) * 160, vy: 0, touched: s.t, by: -1 });
}

function checkGoal(s) {
  const b = s.b, side = b.x < GOAL.line ? 0 : b.x > W - GOAL.line ? 1 : -1;
  if (side < 0 || b.y < GROUND - goalH(s, side)) return;
  const by = 1 - side, own = b.by === side, len = LENGTHS[s.len];
  s.score[by]++;
  s.worst[side] = Math.max(s.worst[side], s.score[by] - s.score[side]);
  const goal = { s: by, by: b.by, own, how: b.how, air: b.air, x: b.from, played: s.played, left: len.ms ? len.ms - s.played : 0 };
  addFx(s, "goal", b.x, b.y, { s: by, own });
  feats(s, "goal", goal, by);
  s.goalAt = s.t + GOAL_MS;
  if (s.golden || (len.goals && s.score[by] >= len.goals)) over(s);
}
function checkTime(s) {
  const len = LENGTHS[s.len];
  if (s.overAt) return;
  if (len.ms && !s.golden && s.played >= len.ms) {
    if (s.score[0] !== s.score[1]) over(s);
    else { s.golden = true; addFx(s, "golden", W / 2, 120); }
  }
  // Nobody scores even in golden goal, or in a match to so many goals: it's a draw in the end.
  if (s.extra >= GOLDEN_MAX || s.played >= 15 * 60000) over(s);
}
function over(s) {
  s.overAt = s.t + OVER_MS;
  addFx(s, "end", W / 2, 100);
  const w = leader(s.score);
  if (w >= 0) { s.wins[w]++; feats(s, "end", w, w); }
}
const leader = ([a, b]) => a > b ? 0 : b > a ? 1 : -1;

function feats(s, on, what, seat) {
  for (const f of FEATS) if (f.on === on && !s.feats[seat].includes(f.id) && f.test(s, what)) {
    s.feats[seat].push(f.id);
    addFx(s, "feat", W / 2, 60, { s: seat, id: f.id });
    if (s.mode === "cup") s.cash[seat] += PAY.goal;
  }
}

// The match is over: so is the game, or the next match of the championship is set up. The ball's last
// picture stays while the result shows.
function endMatch(s) {
  const w = leader(s.score), me = 1 - rival(s), end = winners => { s.done = true; s.phase = "done"; s.winners = winners; };
  if (s.mode !== "cup") return end(w < 0 ? [0, 1] : [w]);
  [0, 1].forEach(i => { s.cash[i] += (w === i ? PAY.win : PAY.loss) + s.score[i] * PAY.goal; });
  // Alone, only a win takes you further (whoever leaves hands their place on, and the computers play it out).
  if (s.solo && w !== me) return end([w < 0 ? rival(s) : w]);
  if (s.round + 1 >= rounds(s) || (!s.solo && Math.max(...s.wins) > SERIES / 2)) {
    const top = leader(s.wins);
    return end(top < 0 ? [0, 1] : [top]);
  }
  s.round++;
  s.before = s.score;
  setMatch(s);
  Object.assign(s, { phase: "pick", until: s.t + PICK_MS, ready: [...s.robot], inputs: [] });
  if (!s.solo) s.robot.forEach((r, i) => { if (r) shopping(s, i); });
}
// A computer spends what it has, always on what it has least of.
function shopping(s, i) {
  for (;;) {
    const u = [...UPGRADES].sort((a, b) => s.ups[i][a.id] - s.ups[i][b.id])[0].id;
    if (!buy(s, i, u)) return;
  }
}
function buy(s, i, id) {
  const have = s.ups[i][id];
  if (!(have < MAX_UP) || s.cash[i] < priceOf(have)) return false;
  s.cash[i] -= priceOf(have); s.ups[i][id]++;
  return true;
}

// ---- Power-ups, bombs and the goat ----------------------------------------------------------------------

function powers(s) {
  const every = RATES[s.rate].every, b = s.b;
  if (every && s.played >= s.nextPower) {
    s.nextPower = s.played + every;
    // A few tries at a spot clear of the ones already up.
    let x, y;
    for (let i = 0; i < 6; i++) {
      x = 220 + draw(s.seed, s.t, 11 + 10 * i) * 360; y = GROUND - 60 - draw(s.seed, s.t, 12 + 10 * i) * 220;
      if (!s.bubbles.some(o => (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < 5 * BUBBLE_R * BUBBLE_R)) break;
    }
    s.bubbles.push({ id: s.id++, k: pickOf(POWERS, draw(s.seed, s.t, 13)).id, x, y, until: s.t + BUBBLE_MS });
  }
  s.bubbles = s.bubbles.filter(o => s.t < o.until);
  if (b.by < 0) return;
  const got = s.bubbles.find(o => { const dx = o.x - b.x, dy = o.y - b.y, r = BUBBLE_R + ballR(s); return dx * dx + dy * dy < r * r; });
  if (!got) return;
  s.bubbles = s.bubbles.filter(o => o !== got);
  take(s, b.by, got.k, got.x, got.y);
}
// Seat `by` takes power-up k. One that changes the same thing as another takes its place.
export function take(s, by, k, x = W / 2, y = 150) {
  const w = powerOf(k), on = w.who === "ball" ? -1 : w.who === "me" ? by : 1 - by;
  addFx(s, "power", x, y, { id: k, s: by, on });
  if (w.mul) {
    s.eff = s.eff.filter(e => e.s !== on || !Object.keys(w.mul).some(m => m in powerOf(e.k).mul && Object.keys(powerOf(e.k).mul).length === Object.keys(w.mul).length));
    s.eff.push({ k, s: on, until: s.t + w.ms });
  }
  if (w.drop) for (let n = 0; n < w.drop[1]; n++) {
    const r = draw(s.seed, s.t, 20 + n);
    s.things.push(w.drop[0] === "bomb" ? { k: "bomb", id: s.id++, x: 60 + r * (W - 120), y: -20 - n * 160, vx: 0, vy: 0, at: 0 }
      : { k: "goat", id: s.id++, x: r < .5 ? 20 : W - 20, y: GROUND - 40, vx: r < .5 ? THINGS.goat.v : -THINGS.goat.v, vy: 0, at: s.t + THINGS.goat.ms });
  }
}
function moveThings(s) {
  const dt = DT / 1000;
  for (const o of s.things) {
    const r = THINGS[o.k].r;
    o.vy += F.pGrav * grav(s) * dt; o.x += o.vx * dt; o.y += o.vy * dt;
    const landed = o.y >= GROUND - r;
    if (landed) { o.y = GROUND - r; o.vy = 0; }
    if (o.k === "bomb") { if (landed && !o.at) o.at = s.t + THINGS.bomb.fuse; }
    else {
      if (o.x < 80 && o.vx < 0 && s.t < o.at) o.vx = -o.vx;
      if (o.x > W - 80 && o.vx > 0 && s.t < o.at) o.vx = -o.vx;
      if (landed) { o.vy = -190; if (draw(s.seed, s.t, o.id) < .12) o.vx = -o.vx; }
    }
    if (o.k === "bomb" && o.at && s.t >= o.at) blast(s, o);
  }
  s.things = s.things.filter(o => o.k === "bomb" ? !o.gone : o.x > -30 && o.x < W + 30 && s.t < o.at + 9000);
}
function blast(s, o) {
  o.gone = true;
  const w = THINGS.bomb;
  addFx(s, "boom", o.x, o.y, { r: w.blast });
  const near = q => { const dx = q.x - o.x, dy = q.y - o.y, d = Math.sqrt(dx * dx + dy * dy) || 1; return d < w.blast + 20 && { x: dx / d, y: dy / d }; };
  s.p.forEach(p => { const n = near(p); if (n) { p.stun = s.t + w.stun; p.vx += n.x * 420; p.vy = -170; } });
  const n = near(s.b);
  if (n) { s.b.vx += n.x * 420; s.b.vy -= 330; }
}

// ---- The computer ------------------------------------------------------------------------------------------

// Every `look` ms it decides where to run, whether to jump and whether to swing, from where the ball will be.
function robot(s, i) {
  const p = s.p[i], lv = levelOf(s.level[i]), f = faces(i), b = s.b, q = s.p[1 - i];
  if (s.t < p.lookAt) return;
  p.lookAt = s.t + lv.look;
  const z = sizeOf(s, i), ahead = lv.ahead / 1000, slip = draw(s.seed, s.t, 30 + i) < lv.slip, off = (draw(s.seed, snap(s.t, 600), 40 + i) - .5) * 2 * lv.miss;
  const bx = clamp(b.x + b.vx * ahead, 10, W - 10), by = Math.min(GROUND - 10, b.y + b.vy * ahead + F.grav * grav(s) * ahead * ahead / 2);
  const d = (bx - p.x) * f + off, near = (b.x - p.x) * f, h = p.y - by, home = i ? W - p.x : p.x;      // the ball: how far in front, how high up
  const coming = (b.vx - p.vx) * f < 0;
  let m = 0, j = false, k = false;
  if (d < 18) m = home > 50 ? -f : 0;
  else if (p.u > .45 && near < 62 && h < 20) m = -f;
  else if (d > 34) m = f;
  // It gives ground while the other has the ball far away and high, to cover its goal.
  if (m === f && h > 90 && !coming && home > 330) m = 0;
  if (near < 90 && near > -70 && h > 26 && h < 120 && (coming || near < 30)) j = true;
  if (near < 4 && near > -60 && h < 10) j = true;                                // over a ball behind it, to get goal side
  if (m && Math.abs(p.vx) < 25 && s.t > s.ko + 400 && Math.abs(q.x - p.x) < 60) j = true;    // held up by the other one
  if (m && pitchOf(s).solids && Math.abs(p.vx) < 25) j = true;
  if (near > 0 && near < 58 * z && h < 26 * z && h > -45) k = p.u < .35 || p.k && p.u < .85;
  if (slip) { j = false; k = false; if (draw(s.seed, s.t, 50 + i) < .5) m = 0; }
  const slow = lv.run;
  press(s, i, { m: m * slow, j, k });
}

// ---- Running the match on ------------------------------------------------------------------------------------

// Runs s (changed in place) on to time `to`, or until the match has ended.
export function stepTo(s, to) {
  while (s.phase === "play" && s.t + DT <= to) step(s);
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

// Actions:
//   {t: "in", at, id, m, j, k}  that seat's controls from time `at`: run way m (-1, 0 or 1), jump and kick held;
//                               id counts up per seat. Sent twice, it counts once
//   {t: "head", n}              choose head n; {t: "buy", id} buy a step of an upgrade; {t: "ready"} play
//   {t: "robot"}                the computer takes that seat over
//   {t: "sync"}                 run the match on to now (the hover preview)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.p[seat]) return null;
  if (a.t === "sync") { const s = tick(g, now + FOLD_LAG, DT); return s; }
  if (a.t === "robot") return g.robot[seat] ? null : handOver(g, seat, now);
  if (g.robot[seat]) return null;
  if (g.phase === "pick") {
    if (g.ready[seat]) return null;
    const s = clone(g);
    if (a.t === "head" && s.round === 0 && Number.isInteger(a.n) && HEADS[a.n] && a.n !== s.who[seat]) { s.who[seat] = a.n; return s; }
    if (a.t === "buy" && s.mode === "cup" && UPGRADES.some(u => u.id === a.id)) return buy(s, seat, a.id) ? s : null;
    if (a.t === "ready") { s.ready[seat] = true; return s.ready.every(Boolean) ? kickOff(s, now) : s; }
    return null;
  }
  if (a.t !== "in" || !Number.isInteger(a.id) || !Number.isFinite(a.at)) return null;
  if (![-1, 0, 1].includes(a.m) || typeof a.j !== "boolean" || typeof a.k !== "boolean") return null;
  if (g.inputs.length >= MAX_INPUTS || a.id <= g.last[seat]) return null;
  const mine = g.inputs.filter(b => b.s === seat);
  // Too late or too early it moves to the nearest time that's open, and never before the seat's last one.
  const at = Math.max(Math.min(snap(a.at), snap(now + EARLY)), snap(now - LATE), g.t, ...mine.map(b => b.at));
  const s = clone(g);
  s.last[seat] = a.id;
  s.inputs.push({ s: seat, id: a.id, at, m: a.m, j: a.j, k: a.k });
  s.inputs.sort(byTime);
  return s;
}

// The host folds the simulation in every second or so, FOLD_LAG behind its clock; and it starts the match
// when somebody takes too long choosing.
export function tick(g, now, every = FOLD_EVERY) {
  if (g.done) return null;
  if (g.phase === "pick") return now >= g.until || g.ready.every(Boolean) ? kickOff({ ...clone(g), ready: [true, true] }, now) : null;
  const to = snap(now - FOLD_LAG);
  return to - g.t < every ? null : advance(g, to);
}

function handOver(g, seat, now) {
  const s = g.phase === "play" ? advance(g, snap(now - FOLD_LAG)) : clone(g);
  s.robot[seat] = true;
  s.inputs = s.inputs.filter(a => a.s !== seat);
  s.level[seat] = levelOf().id;
  if (s.phase !== "pick") return s;
  s.ready[seat] = true;
  return s.ready.every(Boolean) ? kickOff(s, now) : s;
}

// A player who leaves hands their place to the computer, who plays on.
export function removePlayer(g, seat, now) {
  const s = handOver(g, seat, now);
  if (s.players[seat]) s.players[seat].out = true;
  return s;
}
