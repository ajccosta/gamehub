// Reviewing a finished game, move by move, the way chess sites do: for each move, the engine finds
// the best move in that position, then scores the move that was played on the same footing (the same
// depth). The gap between the two, as a share of the mover's winning chances, says how good it was.
import { jsEngine } from "./engine.js";

// From best to worst; a move goes in the first class whose `loss` (in winning chances, 0–1) it's
// within. One entry per class: the review's badges, colours and counts all read this list.
export const CLASSES = [
  { id: "best", name: "Best", loss: 0.005, mark: "★", color: "#2e9e5b" },
  { id: "excellent", name: "Excellent", loss: 0.02, mark: "!", color: "#5aa65a" },
  { id: "good", name: "Good", loss: 0.05, mark: "✓", color: "#8aa84a" },
  { id: "inaccuracy", name: "Inaccuracy", loss: 0.10, mark: "?!", color: "#e2b23c" },
  { id: "mistake", name: "Mistake", loss: 0.20, mark: "?", color: "#e5832f" },
  { id: "blunder", name: "Blunder", loss: Infinity, mark: "??", color: "#d8423a" },
];
export const FORCED = { id: "forced", name: "Only move", mark: "□", color: "#8a8f9c" };

export const winChance = v => (v + 1) / 2;
export function classify(entry) {
  if (entry.legal <= 1) return FORCED;
  if (entry.played === entry.best) return CLASSES[0];
  return CLASSES.find(c => entry.loss <= c.loss);
}
// A move's accuracy out of 100 from the winning chances it gave away (lichess's curve).
export const accuracy = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669));

// The positions a game went through: the start, then the state after each step.
export const positions = history => [history.start, ...history.steps.map(s => s.state)];

// One move of a game, k counting steps from 0: {k, seat, played, best, legal, value (best play, for
// the mover), playedValue, loss, depth}, or null for a step the engine can't judge (a player removed,
// the clock running out, a game given up, luck).
// The budget is `ms` (default 500) and `nodes` (default unlimited): nodes alone, with ms Infinity,
// gives the same answer on every machine.
export function reviewMove(ai, history, k, opts = {}) {
  if (ai.rate) return ai.rate(history, k, opts);
  const step = history.steps[k], before = positions(history)[k];
  if (!step || !step.action) return null;
  // moveOf first: where moves are endless (a pool shot), it adds the one played to the position's list.
  const pos = ai.encode(before), seat = step.seat, played = ai.moveOf(step.action, pos);
  if (played === null || ai.luck && ai.luck(pos)) return null;
  const legal = ai.moves(pos);
  if (ai.turn(pos) !== seat || !legal.includes(played)) return null;
  const engine = opts.engine || jsEngine(ai), net = opts.net;
  const table = opts.table || engine.newTable(opts.mb || 16);
  try { return rate(ai, engine, net, table, pos, k, seat, legal, played, { ms: opts.ms || 500, nodes: opts.nodes ?? Infinity }); } finally { if (!opts.table) table.free(); }
}
function rate(ai, engine, net, table, pos, k, seat, legal, played, { ms, nodes }) {
  const r = engine.search(pos, { ms, nodes, net, table });
  // As deep as the best move was searched; but when that settled the game (a win found at once), as
  // deep as it takes to settle the played move too, so a slower win isn't judged by the heuristic.
  const depth = Math.abs(r.value) > 0.95 ? 64 : r.depth - 1;
  const playedValue = played === r.move ? r.value : engine.valueAt(ai.play(pos, played), seat, depth, { net, table, ms: 2 * ms, nodes: 2 * nodes });
  const loss = Math.max(0, winChance(r.value) - winChance(playedValue));
  return { k, seat, played, best: r.move, legal: legal.length, value: r.value, playedValue, loss, depth: r.depth,
    playedName: ai.describe ? ai.describe(played, pos) : String(played), bestName: ai.describe ? ai.describe(r.move, pos) : String(r.move) };
}

// The moves worth considering in a position, best first: [{move, value}] with values for the player
// on turn, at most n. The search's choice comes with its value; every other move gets a glance, and
// the most promising of them are searched again as deep as the best one, so they compare fairly.
export function topMoves(ai, pos, opts = {}) {
  const legal = ai.moves(pos), me = ai.turn(pos), n = opts.n || 3, ms = opts.ms || 500, nodes = opts.nodes ?? Infinity;
  if (!legal.length || me < 0) return [];
  const engine = opts.engine || jsEngine(ai), net = opts.net, table = opts.table || engine.newTable(opts.mb || 16);
  try {
    const r = engine.search(pos, { ms, nodes, net, table }), depth = Math.max(0, r.depth - 1);
    const others = legal.filter(m => m !== r.move)
      .map(m => ({ move: m, value: engine.valueAt(ai.play(pos, m), me, Math.min(1, depth), { net, table, ms, nodes }) }))
      .sort((a, b) => b.value - a.value).slice(0, n - 1)
      .map(o => ({ move: o.move, value: engine.valueAt(ai.play(pos, o.move), me, depth, { net, table, ms, nodes }) }));
    return [{ move: r.move, value: r.value }, ...others].sort((a, b) => b.value - a.value);
  } finally { if (!opts.table) table.free(); }
}

// Each player's accuracy and how many moves of each class they made.
export function summary(entries, seats) {
  return seats.map((_, seat) => {
    const mine = entries.filter(e => e && e.seat === seat), counts = {};
    for (const e of mine) { const c = classify(e).id; counts[c] = (counts[c] || 0) + 1; }
    const scored = mine.filter(e => e.legal > 1);
    return { seat, moves: mine.length, counts, accuracy: scored.length ? scored.reduce((a, e) => a + accuracy(e.loss), 0) / scored.length : null };
  });
}
