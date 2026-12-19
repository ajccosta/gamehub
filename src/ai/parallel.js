// search.js's search() spread over several workers ("young brothers wait"). The page walks the top
// of the tree itself; at each node it expands, the first move (the best one last pass) is searched
// alone, since with good ordering its value is what lets alpha-beta cut its brothers short; then the
// brothers go out in parallel, each with the tightest window known when it starts, and a cutoff
// drops the ones not started yet. Below the top, a subtree is one job for one worker (its engine's
// searchAt, with its own table).
//
// Where the top ends comes from estimates: every subtree's nodes last pass, times how much the whole
// search grew from one pass to the next, says what it will cost this pass. One worth more than
// `grain` of the whole (and more than `minJob` nodes, a few ms, so messages stay cheap next to the
// work) is expanded; others are jobs. Many small jobs keep every worker busy: a 14-move-deep search
// ran about twice as fast with jobs of 1/1000 of it as with 1/50. Idle workers take the dearest job
// waiting, preferring the worker that searched that subtree last pass (its table remembers it). The
// value found is the same as one worker's (with `reduce` off: reductions make values depend on the
// order moves were searched in); the move can differ between equally good ones.
//
// searchers[i](pos, me, depth, {alpha, beta, ply, soft, ms, reduce}) -> promise of {value, move, nodes}, or
// null when out of time (searchAt, in worker i). Returns {move, value, depth, nodes} like search().
const now = () => (typeof performance !== "undefined" ? performance : Date).now();

// Runs jobs on the first idle searcher, dearest job first, on the one it prefers if that's idle.
function scheduler(n) {
  const idle = Array.from({ length: n }, (_, i) => i), queue = [];
  const pump = () => {
    while (idle.length && queue.length) {
      let j = 0;
      for (let x = 1; x < queue.length; x++) if (queue[x].cost > queue[j].cost) j = x;
      const job = queue.splice(j, 1)[0], k = idle.indexOf(job.prefer), w = idle.splice(k >= 0 ? k : 0, 1)[0];
      job.run(w).finally(() => { idle.push(w); pump(); });
    }
  };
  return (cost, prefer, run) => new Promise((resolve, reject) => { queue.push({ cost, prefer, run: w => run(w).then(resolve, reject) }); pump(); });
}

const cutOff = w => { for (; w; w = w.up) if (w.cut) return true; return false; };

export async function parallelSearch(ai, pos, opts, searchers) {
  const t0 = now(), { ms = 1000, maxDepth = 64, temperature = 0, rand = Math.random } = opts;
  const me = ai.turn(pos), W = searchers.length, { grain = 1 / (125 * W), minJob = 20000, reduce } = opts;
  let moves = ai.moves(pos);
  if (!moves.length) return { move: null, value: 0, depth: 0, nodes: 0 };
  if (ai.order) moves = ai.order(pos, moves.slice());
  const all = temperature > 0;   // every root value exact (for the random pick): no bound to share
  const run = scheduler(W), owner = new Map(), bestAt = new Map();   // by path: last worker, best move
  const settled = (r, ply) => r > 0 ? r - ply * 1e-3 : r < 0 ? r + ply * 1e-3 : 0;
  let cost = new Map(), growth = 4, done = null, nodes = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    const soft = depth === 1, spent = new Map();   // this pass's nodes by path
    let stopped = false;
    const guess = (path, parent, k) => cost.has(path) ? cost.get(path) * growth : parent / k;
    const bar = cost.has("") ? Math.max(cost.get("") * growth * grain, minJob) : Infinity;   // nothing to go by on the first pass

    // One subtree for one worker, with the parent's window when it starts.
    const job = (p, path, d, win, ply, c) => run(c, owner.get(path), async w => {
      if (stopped || cutOff(win)) return null;
      const r = await searchers[w](p, me, d, { alpha: win.alpha, beta: win.beta, ply, soft, ms: soft ? Infinity : t0 + ms - now(), reduce });
      if (!r) { stopped = true; return null; }
      owner.set(path, w); spent.set(path, r.nodes); nodes += r.nodes;
      if (r.move >= 0) bestAt.set(path, r.move);
      return r.value;
    });
    // A node of the top of the tree: its value, or null when cut off or out of time.
    const node = async (p, path, d, up, ply, c) => {
      const r = ai.result(p, me);
      if (r !== null) return settled(r, ply);
      if (d < 2 || c <= bar || (ai.chance && ai.chance(p))) return job(p, path, d, up, ply, c);
      if (stopped || cutOff(up)) return null;
      let list = ai.moves(p);
      if (ai.order) list = ai.order(p, list);
      const prev = bestAt.get(path);
      if (list.includes(prev)) list = [prev, ...list.filter(m => m !== prev)];
      const max = ai.coop || ai.turn(p) === me, win = { alpha: up.alpha, beta: up.beta, up, cut: false };
      let best = max ? -2 : 2, bestMove = list[0];
      const child = m => node(ai.play(p, m), path + "," + m, d - 1, win, ply + 1, guess(path + "," + m, c, list.length)).then(v => {
        if (v === null) return;
        if (max ? v > best : v < best) { best = v; bestMove = m; }
        if (max) win.alpha = Math.max(win.alpha, v); else win.beta = Math.min(win.beta, v);
        if (win.alpha >= win.beta) win.cut = true;
      });
      await child(list[0]);
      await brothers(list.slice(1), child, win);
      if (stopped) return null;
      spent.set(path, list.reduce((a, m) => a + (spent.get(path + "," + m) || 0), 0));
      bestAt.set(path, bestMove);
      return best;
    };
    // The root: every move's value, and which are exact (above the bar they were searched with).
    const value = new Map(), exact = new Set(), root = { alpha: all ? -2 : -3, beta: 2, cut: false };
    const top = cost.has("") ? cost.get("") * growth : 0;
    const child = m => {
      let used = null;
      const win = { get alpha() { return used ??= root.alpha; }, beta: 2, up: null };   // the bar when it starts
      return node(ai.play(pos, m), "," + m, depth - 1, win, 1, guess("," + m, top, moves.length)).then(v => {
        if (v === null) return;
        value.set(m, v);
        if (all || used === null || v > used) exact.add(m);   // null: settled without a search
        if (!all && v > root.alpha) root.alpha = v;
      });
    };
    if (all) await brothers(moves, child, root);
    else { await child(moves[0]); await brothers(moves.slice(1), child, root); }
    if (stopped) break;

    let best = -3, bestMove = moves[0];
    for (const m of moves) if (exact.has(m) && value.get(m) > best) { best = value.get(m); bestMove = m; }
    done = { move: bestMove, value: best, depth, values: moves.map(m => [m, value.get(m)]) };
    const total = moves.reduce((a, m) => a + (spent.get("," + m) || 0), 0);
    if (cost.has("") && cost.get("") > 0) growth = Math.max(1, total / cost.get(""));
    spent.set("", total);
    cost = spent;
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

// Searches the brothers together; done when all are, or as soon as their parent is cut off.
function brothers(list, child, win) {
  if (!list.length || cutOff(win)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let left = list.length;
    for (const m of list) child(m).then(() => { if (--left === 0 || cutOff(win)) resolve(); }, reject);
  });
}
