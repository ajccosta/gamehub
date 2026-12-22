// Cinfães's computer player. The players hardly touch each other, so rather than search the game tree
// it plays its own sheet for the most points (ai.decide): it works out exactly, over every way the
// dice can fall, what each set of dice to keep is worth over the rest of the turn.
//
// That needs a value for each way the turn can end: the points scored plus what the sheet is worth
// after (`future`). With few boxes open, that's worked out exactly too, turn by turn to the end of the
// game. With more it's an estimate: each open box's par (rules.js BOXES), the chance of the upper bonus
// and the jokers to come. The levels differ in how much of this they do.
import { BOXES, DICE, MAX_ROLLS, UPPER_GOAL, UPPER_BONUS, JOKER_BONUS, boxesOf, choices, counts, upperSum, usable } from "./rules.js";

// rolls: how many rolls ahead it plans. par: whether it minds using up a good box. bonus: whether it
// plays for the upper bonus and jokers. exact: with this many boxes open or fewer, it plays perfectly.
// haze: by how many points, at most, it misjudges each thing it could do.
export const LEVELS = [
  { id: "easy", name: "Easy", rolls: 1, par: false, bonus: false, exact: 0, haze: 16 },
  { id: "normal", name: "Medium", rolls: 1, par: true, bonus: false, exact: 0, haze: 6, def: true },
  { id: "hard", name: "Hard", rolls: 2, par: true, bonus: true, exact: 6, haze: 0 },
];
const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

// Every set of up to five dice, ignoring order (462 of them), smallest first; the 252 full rolls come
// last. MORE[6k + f] is set k with a die of face f + 1 added, LESS the same with one taken away (-1: none).
const SETS = [[]];
for (let i = 0; i < SETS.length; i++) if (SETS[i].length < DICE) for (let v = SETS[i].at(-1) || 1; v <= 6; v++) SETS.push([...SETS[i], v]);
const INDEX = new Map(SETS.map((s, i) => [s.join(""), i]));
const indexOf = dice => INDEX.get([...dice].sort().join(""));
const FULL = SETS.findIndex(s => s.length === DICE);
const MORE = new Int16Array(FULL * 6), LESS = new Int16Array(SETS.length * 6).fill(-1);
for (let k = 0; k < FULL; k++) for (let f = 0; f < 6; f++) {
  const up = indexOf([...SETS[k], f + 1]);
  MORE[6 * k + f] = up; LESS[6 * up + f] = k;
}

// Each roll's points in each box, as itself and as a joker, and the face it is five of (0: it isn't).
const N = SETS.map(counts);
const POINTS = BOXES.map(b => N.map(b.score)), JOKERS = BOXES.map((b, i) => POINTS[i].map(p => b.joker ?? p));
const FIVE_OF = N.map(n => Math.max(0, n.indexOf(DICE)));
const FIVE = BOXES.findIndex(b => b.id === "five");
const bits = m => { let k = 0; for (; m; m &= m - 1) k++; return k; };
const maskOf = boxes => boxes.reduce((m, b) => m | 1 << BOXES.indexOf(b), 0);

// Given what each full roll is worth, what keeping each set and rolling the rest is worth: the average
// over the next die, one die at a time. A full set is worth itself (stop there).
function keeping(worth) {
  const v = Float64Array.from(worth);
  for (let k = FULL - 1; k >= 0; k--) { let s = 0; for (let f = 0; f < 6; f++) s += v[MORE[6 * k + f]]; v[k] = s / 6; }
  return v;
}
// Given what keeping each set is worth, what each roll is worth: its best subset's.
function choosing(kept) {
  const v = Float64Array.from(kept);
  for (let k = 1; k < v.length; k++) for (let f = 0; f < 6; f++) { const j = LESS[6 * k + f]; if (j >= 0 && v[j] > v[k]) v[k] = v[j]; }
  return v;
}

// How many of a face a turn spent on its box tends to get, 0 to 5, and with it the chance that the
// upper boxes in `mask` bring the sum from `sum` to the bonus.
const TENDS = [.03, .1, .22, .35, .23, .07];
const reaches = new Map();
function reach(mask, sum) {
  if (sum >= UPPER_GOAL) return 1;
  const i = BOXES.findIndex((b, i) => b.face && mask & 1 << i);
  if (i < 0) return 0;
  const key = mask * 64 + sum;
  if (!reaches.has(key)) reaches.set(key, TENDS.reduce((p, q, k) => p + q * reach(mask & ~(1 << i), sum + k * BOXES[i].face), 0));
  return reaches.get(key);
}
const JOKER_PAR = 3.5;   // the 100s to come, per turn left once the 50 is in

// A sheet, as far as what's still to come goes: `mask` the open boxes (bits of BOXES), `sum` the upper
// boxes so far (63 at most) and `hot` 1 when the next five of a kind earns 100. `rules` is {joker, L,
// memo}: the setting, the level and what's been worked out for them.
function future(rules, mask, sum, hot) {
  const { L, memo } = rules;
  if (!mask || !L.par) return 0;
  const key = (mask * 64 + sum) * 2 + hot;
  let v = memo.get(key);
  if (v === undefined) {
    if (bits(mask) <= L.exact) {
      let worth = ends(rules, mask, sum, hot);
      for (let r = 1; r < MAX_ROLLS; r++) worth = choosing(keeping(worth));
      v = keeping(worth)[0];
    } else {
      v = BOXES.reduce((s, b, i) => mask & 1 << i ? s + b.par : s, 0);
      if (L.bonus) v += (sum < UPPER_GOAL ? UPPER_BONUS * reach(mask, sum) : 0) + hot * JOKER_PAR * bits(mask);
    }
    memo.set(key, v);
  }
  return v;
}
// What each full roll is worth if the turn ends on it, in its best box.
function ends(rules, mask, sum, hot) {
  const worth = new Float64Array(SETS.length), open = BOXES.filter((_, i) => mask & 1 << i);
  for (let r = FULL; r < SETS.length; r++) {
    const face = FIVE_OF[r], joker = rules.joker && face && !(mask & 1 << FIVE);
    const may = joker ? maskOf(usable(open, face)) : mask, points = joker ? JOKERS : POINTS;
    let best = -Infinity;
    for (let i = 0; i < BOXES.length; i++) if (may & 1 << i) best = Math.max(best, gain(rules, mask, sum, hot, i, points[i][r]));
    worth[r] = best + (joker && hot ? JOKER_BONUS : 0);
  }
  return worth;
}
// Writing `pts` in box i: the points, the upper bonus if that earns it, and what the sheet is worth then.
function gain(rules, mask, sum, hot, i, pts) {
  const to = BOXES[i].face ? Math.min(UPPER_GOAL, sum + pts) : sum;
  return pts + (to >= UPPER_GOAL && sum < UPPER_GOAL ? UPPER_BONUS : 0)
    + future(rules, mask & ~(1 << i), to, rules.joker && i === FIVE && pts ? 1 : hot);
}

// How far off the level judges its k-th choice, up or down. It comes from the game's seed, which only a
// roll changes, so locking dice and then rolling them is one decision.
function off(L, g, k) {
  if (!L.haze) return 0;
  let h = Math.imul(g.seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1) * L.haze;
}

const memos = new Map();
export function decide(g, seat, level) {
  if (g.done || seat !== g.turn) return null;
  if (!g.dice) return { type: "roll" };
  const L = levelOf(level), id = L.id + g.joker;
  if (!memos.has(id)) memos.set(id, new Map());
  const memo = memos.get(id), rules = { joker: !!g.joker, L, memo };
  if (memo.size > 200000) memo.clear();
  const sheet = g.sheets[seat], mask = maskOf(boxesOf(g).filter(b => sheet[b.id] === undefined));
  const sum = Math.min(UPPER_GOAL, upperSum(g, seat)), hot = g.joker && sheet.five ? 1 : 0;

  const keep = g.rolls < MAX_ROLLS ? bestKeep(rules, g, mask, sum, hot) : null;
  if (keep) {
    // Lock the dice to keep (those already locked first), then roll.
    const n = counts(keep), want = g.kept.map(() => false);
    for (const locked of [true, false]) g.dice.forEach((v, i) => { if (g.kept[i] === locked && n[v] > 0) { n[v]--; want[i] = true; } });
    const dice = want.map((w, i) => i).filter(i => want[i] !== g.kept[i]);
    return dice.length ? { type: "keep", dice } : { type: "roll" };
  }
  const value = c => { const i = BOXES.findIndex(b => b.id === c.id); return gain(rules, mask, sum, hot, i, c.pts) + off(L, g, i); };
  const best = choices(g).map(c => [value(c), c]).reduce((a, b) => b[0] > a[0] ? b : a)[1];
  return { type: "score", box: best.id };
}
// The faces worth keeping for another roll, or null to stop here.
function bestKeep(rules, g, mask, sum, hot) {
  let kept = keeping(ends(rules, mask, sum, hot));
  for (let r = Math.min(rules.L.rolls, MAX_ROLLS - g.rolls); r > 1; r--) kept = keeping(choosing(kept));
  const roll = indexOf(g.dice), n = N[roll];
  let best = roll, top = kept[roll] + off(rules.L, g, roll);
  for (let k = 0; k < FULL; k++) {
    if (!N[k].every((c, v) => c <= n[v])) continue;
    const v = kept[k] + off(rules.L, g, k);
    if (v > top + 1e-9) { best = k; top = v; }
  }
  return best === roll ? null : SETS[best];
}

export const ai = { levels: LEVELS, decide };
