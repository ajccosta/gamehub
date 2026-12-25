// The computer's runners: the rules (rules.js) ask `think` at each step whether one flips now. A
// runner looks ahead along the track (tiles only: other runners surprise it, as they do people), finds
// the stretch of ground its next flip has to come from and plans to flip somewhere in it. How far it
// sees, how badly it times that and how often it's late altogether is its level. It all follows from
// the state and the seed, so every device works out the same flips.
import { T, draw } from "./tracks.js";
import { way } from "./run.js";

// sight: tiles it looks ahead; off: ms its flips are early or late, at most; miss: how often it's
// caught napping, and flips LATE ms after it meant to.
export const LEVELS = [
  { id: "easy", name: "Easy", sight: 12, off: 190, miss: .07 },
  { id: "medium", name: "Medium", sight: 15, off: 125, miss: .03, def: true },
  { id: "hard", name: "Hard", sight: 19, off: 80, miss: .012 },
  { id: "expert", name: "Expert", sight: 24, off: 45, miss: .004 },
];
export const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);
export const ai = { levels: LEVELS };

const LATE = 300;
const LEAST = 6;         // tiles: looking less far than this isn't looking
const SOON = 3;          // tiles ahead a flip is planned; further off, it looks again later
const ROOM = 4;          // tiles before the last good place at which it starts to want to flip

// Whether seat i flips now. Its plan is in the state: {at: x to flip at or null, until: x to look again}.
export function think(s, i, tr, pace) {
  const p = s.p[i];
  if (!p.on) { p.plan = null; return false; }
  if (!p.plan || p.x >= p.plan.until) p.plan = plan(s, i, tr, pace);
  return p.plan.at !== null && p.x >= p.plan.at;
}
function plan(s, i, tr, pace) {
  const p = s.p[i], lv = levelOf(s.level[i]), luck = k => draw(s.seed, s.round, i, Math.floor(p.x), k);
  let w = null;
  for (let n = lv.sight; !w && n >= LEAST; n -= 3) w = way(tr, p, p.x + n * T);
  if (w && (!w.length || w[0] > p.x + SOON * T)) return { at: null, until: p.x + 2 * T };
  // No way at all: turn over and hope.
  const [a, b] = w || [p.x, p.x], from = Math.max(a, b - ROOM * T);
  const off = (luck(1) + luck(2) - 1) * lv.off + (luck(3) < lv.miss ? LATE : 0);
  const at = Math.max(p.x, from + (b - from) * (.25 + .5 * luck(4)) + off * pace / 1000);
  return { at, until: at + T };
}
