// Corroios: rules as pure functions over plain JSON. Everybody runs along the same track by
// themselves; the one thing a player does is turn their own gravity over. The screen moves on by itself,
// faster and faster; whoever is held back until the drone at its left edge gets them, or leaves the
// track above or below, is out. The last one running wins the round; alone, it's how far you get.
//
// A flip is only a seat and a time, and every device runs the same simulation, so a player's own flip
// shows at once, and who fell first follows from when flips were made, not from who hosts
// (../../shared.js). Everything here is + - * / and whole-number hashes, so all devices agree.
import { shared } from "../../shared.js";
import { scope } from "../../i18n.js";
import { T, ROWS, THICK, trackOf, draw } from "./tracks.js";
import { W, H, FALL, along, fall, inside, onBoost, outside } from "./run.js";
import { think, levelOf } from "./ai.js";

const { t } = scope("corroios");

export const DT = 20, EARLY = 250, LATE = 1000;
export const VIEW_W = 760, VIEW_H = ROWS * T;   // what everybody sees of the track
export const LINE = 330;                        // where runners settle, from the left edge
const AHEAD = 110;                              // how far beyond that a boost can carry one
export const REACH = 26;                        // the drone reaches this far in from the edge
export const PACE = 225, GAIN = 4.2, TOP = 540; // px/s at the start, px/s more each second, px/s at most
const PULL = .2, EASE = 30;                     // px/s gained for each px behind the line, and lost beyond it
const BOOST = 1.35, BOOST_MS = 800;
const BUFFER = 350;                             // a flip asked for in the air waits this long (ms) for a landing
const GRIP = 8;                                 // runners overlapping by less than this, one above the other, are stacked
const GAP = 12;                                 // px between runners at the start
export const READY_MS = 2600, REST_MS = 3000;   // before a round and after it
const FOLD_EVERY = 1500;

export const PLAYERS = 6;
const WINS = [1, 2, 3, 5];
export const SETTINGS = [
  { key: "wins", label: "Rounds to win", def: 2, options: () => WINS.map((n, i) => [i, String(n)]),
    summary: v => t("First to {n} {n|round|rounds}", { n: WINS[v] }) },
];

export const seedOf = s => (s.seed + s.round * 7919) | 0;
export const solo = s => s.players.length === 1;
export const running = s => s.p.flatMap((p, i) => p.out ? [] : [i]);
export const paceAt = s => Math.min(TOP, PACE + GAIN * Math.max(0, s.t - s.startAt) / 1000);
export const metres = p => Math.max(0, Math.floor((p.x - LINE) / T));

export function newGame(players, settings = {}, now = 0) {
  const s = {
    t: net.snap(now), seed: Math.floor(draw(Math.floor(now / 1000), now % 1000, players.length) * 1e9), round: 0,
    target: WINS[settings.wins] ?? WINS[2],
    players: players.map(p => ({ ...p })),
    robot: players.map(p => !!(p.ai || p.computer)), level: players.map(p => levelOf(p.ai && p.ai.level).id),
    gone: players.map(() => false), wins: players.map(() => 0), done: false, winners: [],
  };
  lineUp(s);
  return s;
}

// Everybody to the start of the next round's track, on the floor and under the ceiling in turn; who
// stands where goes round.
function lineUp(s) {
  s.round++;
  s.startAt = s.t + READY_MS;
  s.cam = 0;
  s.end = null;
  s.p = s.players.map((_, i) => {
    const k = (i + s.round) % s.players.length, up = k % 2 === 1;
    return {
      x: LINE - Math.floor(k / 2) * (W + GAP), y: up ? THICK * T : (ROWS - THICK) * T - H, g: up ? -1 : 1,
      on: true, wait: 0, fast: 0, out: s.gone[i] ? s.t : 0, plan: null,
    };
  });
}

// How fast a runner goes: a little faster when behind the line, so one mistake isn't the end.
function speedOf(s, p, pace) {
  if (p.fast > s.t) return pace * BOOST;
  const behind = s.cam + LINE - p.x;
  return behind > 0 ? pace + behind * PULL : pace - EASE;
}
function flip(p) { p.g = -p.g; p.on = false; p.wait = 0; p.plan = null; }

function step(s) {
  s.t += DT;
  if (s.t <= s.startAt) return;
  if (s.end && s.t >= s.end.at + REST_MS) { if (s.end.last) s.done = true; else lineUp(s); return; }
  const live = running(s);
  if (!live.length) return;
  const tr = trackOf(seedOf(s)), sec = DT / 1000, pace = paceAt(s), fair = (s.round + s.t / DT) % 2 ? 1 : -1;
  const near = (p, q) => Math.abs(q.y - p.y) < H - GRIP;
  s.cam += pace * sec;
  // Along, from the front one back: whoever is behind runs into the one ahead.
  const row = [...live].sort((a, b) => s.p[b].x - s.p[a].x || (a - b) * fair), went = {};
  row.forEach((i, k) => {
    const p = s.p[i], was = p.x;
    went[i] = Math.min(speedOf(s, p, pace) * sec, Math.max(0, s.cam + LINE + AHEAD - was));
    along(tr, p, went[i]);
    for (const j of row.slice(0, k)) if (near(p, s.p[j]) && p.x + W > s.p[j].x) p.x = Math.max(was, Math.min(p.x, s.p[j].x - W));
  });
  // Up or down: onto a tile, or onto another runner, who holds them just as well.
  for (const i of fair > 0 ? live : [...live].reverse()) {
    const p = s.p[i], y = p.y;
    fall(tr, p, FALL * went[i]);
    for (const j of live) {
      const q = s.p[j], under = (q.y - y) * p.g;    // how far q is the way p falls
      if (j === i || Math.abs(p.x - q.x) >= W - 1 || under < H - GRIP || (q.y - p.y) * p.g >= H) continue;
      p.y = q.y - p.g * H;
      p.on = true;
      if (q.g !== p.g) q.on = true;
    }
    if (inside(tr, p)) p.y = y;
  }
  for (const i of live) {
    const p = s.p[i];
    if (onBoost(tr, p)) p.fast = s.t + BOOST_MS;
    if (s.robot[i] ? think(s, i, tr, pace) : p.on && p.wait >= s.t) flip(p);
    if (outside(p) || p.x < s.cam + REACH) p.out = s.t;
  }
  judge(s, live);
}

// The round is over with one runner left (alone, with none). Of the last ones, out in the same moment
// (`live` were running until then), whoever got further wins it.
function judge(s, live) {
  const left = running(s);
  if (s.end || left.length > (solo(s) ? 0 : 1)) return;
  const far = Math.max(...live.map(i => s.p[i].x)), best = left.length ? left : live.filter(i => s.p[i].x === far);
  const winner = best[s.round % best.length];
  s.wins[winner]++;
  const last = solo(s) || s.wins[winner] >= s.target;
  s.end = { at: s.t, winner, last };
  if (last) s.winners = [winner];
}

// A flip: at once when standing on anything, else on landing if that's soon.
function apply(s, { seat }) {
  const p = s.p[seat];
  if (!p || s.robot[seat] || p.out || s.t < s.startAt) return false;
  if (p.on) flip(p); else p.wait = s.t + BUFFER;
  return true;
}

export const net = shared({ dt: DT, fields: {}, early: EARLY, late: LATE, step, apply });

// Actions:
//   {t: "hit", at}   this seat's flip (the name shared.js gives them)
//   {t: "robot"}     the computer takes the seat over
//   {t: "sync"}      run on to now (tests, demo)
export function act(g, seat, a, now) {
  if (g.done || !a || !g.players[seat] || g.gone[seat]) return null;
  if (a.t === "sync") return net.snap(now) > g.t ? net.advance(g, net.snap(now)) : null;
  if (g.robot[seat]) return null;
  if (a.t === "robot") {
    const s = net.advance(g, net.snap(now));
    s.robot[seat] = true;
    return s;
  }
  return a.t === "hit" ? net.enter(g, seat, a, now) : null;
}

// The host folds the simulation in, far enough behind that no flip can still come from before.
export function tick(g, now) {
  const to = net.snap(now - LATE);
  if (g.done || to <= g.t) return null;
  const s = net.advance(g, to);
  return to - g.t >= FOLD_EVERY || s.done || s.round !== g.round || running(s).length !== running(g).length ? s : null;
}

// Somebody who leaves is out of this round and the ones to come.
export function removePlayer(g, seat, now) {
  const s = net.advance(g, net.snap(now));
  if (s.done || s.gone[seat]) return s;
  const live = running(s), stay = s.gone.flatMap((x, i) => x || i === seat ? [] : [i]);
  s.gone[seat] = s.players[seat].out = true;
  s.p[seat].out ||= s.t;
  if (stay.length < 2) { s.done = true; s.winners = stay; delete s.log; } else judge(s, live);
  return s;
}
