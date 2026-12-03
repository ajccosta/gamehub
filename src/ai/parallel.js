// search.js's search() spread over several workers. Each pass (one depth) first searches the move
// the last pass found best, on its own: with good ordering its value is what lets alpha-beta cut the
// other moves short. Then the other moves are split into one share per worker, each searched with
// that value as the bar to beat, in its own table. A worker keeps the same moves from depth to depth,
// so its table stays useful for them. With one worker this is search() exactly; with more, the same
// value (the move can differ between equally good ones).
//
// searchers[i](moves, depth, {alpha, all, soft, ms}) -> promise of {values, nodes}, or null when out of
// time (an engine's searchMoves, run in worker i). Returns {move, value, depth, nodes} like search().
const now = () => (typeof performance !== "undefined" ? performance : Date).now();

export async function parallelSearch(ai, pos, opts, searchers) {
  const t0 = now(), { ms = 1000, maxDepth = 64, temperature = 0, rand = Math.random } = opts;
  let moves = ai.moves(pos);
  if (!moves.length) return { move: null, value: 0, depth: 0, nodes: 0 };
  if (ai.order) moves = ai.order(pos, moves.slice());
  const all = temperature > 0;   // every value exact: nothing to cut, so no first move alone
  const n = Math.min(searchers.length, moves.length), share = new Map(moves.map((m, x) => [m, x % n]));
  let done = null, nodes = 0;
  for (let depth = 1; depth <= maxDepth; depth++) {
    const soft = depth === 1, left = () => soft ? Infinity : t0 + ms - now();   // the first pass always finishes
    const value = new Map(), better = new Set();   // values; the moves whose value is exact and best so far in their share
    const run = async (list, alpha) => {
      const shares = Array.from({ length: n }, (_, i) => list.filter(m => share.get(m) === i)).filter(s => s.length);
      const found = await Promise.all(shares.map(s => searchers[share.get(s[0])](s, depth, { alpha, all, soft, ms: left() })));
      if (found.some(f => !f)) return false;
      shares.forEach((s, i) => {
        let bar = alpha;
        s.forEach((m, x) => { const v = found[i].values[x]; value.set(m, v); if (all || v > bar) { better.add(m); bar = v; } });
        nodes += found[i].nodes;
      });
      return true;
    };
    const first = n > 1 && !all ? [moves[0]] : [];
    if (first.length && !await run(first, -3)) break;
    if (!await run(moves.slice(first.length), first.length ? value.get(first[0]) : -3)) break;
    let best = -3, bestMove = moves[0];
    for (const m of moves) if (better.has(m) && value.get(m) > best) { best = value.get(m); bestMove = m; }
    done = { move: bestMove, value: best, depth, values: moves.map(m => [m, value.get(m)]) };
    moves = [bestMove, ...moves.filter(m => m !== bestMove)];
    if (Math.abs(best) > 0.95 || moves.length === 1) break;
    if (now() - t0 > ms * 0.45) break;
  }
  let move = done.move;
  if (all) {
    const top = Math.max(...done.values.map(v => v[1]));
    const w = done.values.map(([, v]) => Math.exp((v - top) / temperature)), sum = w.reduce((a, b) => a + b, 0);
    let r = rand() * sum, k = 0;
    while (k < w.length - 1 && (r -= w[k]) > 0) k++;
    move = done.values[k][0];
  }
  return { move, value: done.value, depth: done.depth, nodes };
}
