// The game-tree search every computer player uses. It knows no game: it plays through a game's `ai`
// hook (see games/index.js), on that hook's own positions.
//
// Alpha-beta minimax, deepened one move at a time until the time (or node) budget runs out, so the
// depth reached depends on the device. With more than two players it searches "paranoid": everyone
// else is assumed to play against the player thinking, which turns the game into two sides again
// and keeps alpha-beta's pruning. In a co-operative game (the hook's `coop`) there is one side: every
// seat plays for the team, so every move is the best one for the player thinking. With teams (the hook's `side`) that goes for the
// moves of team-mates. Positions already searched are remembered in a transposition
// table of fixed size: that table is where the memory budget goes (depth costs time, not memory).
// Moves are tried best first: the one the table remembers, then the two that last cut a search
// short at the same depth below the root ("killers"), then the game's own order. After the first,
// a move is searched with a null window: it only has to show it's no better than the best so far,
// which cuts far more, and is searched again in full only if it is. With `reduce` (the default),
// moves from the fourth on are first searched a move shallower, and again at full depth if they
// look better: fewer positions for much the same play, but values that depend on the order moves
// were searched in.
// Positions where chance moves (dice, draws) average over the outcomes (expectimax), if the hook has
// `chance`. At the depth limit, `evaluate(pos, me)` scores the position: the game's hand-written
// heuristic, or a trained network (net.js). If the hook has `noisy` (captures and the like), the
// search first plays on through those moves for up to QUIESCE more moves ("quiescence"), each side
// free to stop at the evaluation instead, so a leaf isn't scored in the middle of an exchange.
//
// Values are from the searching player's side: 1 won, -1 lost, in between unsure.

const STOP = Symbol("stop");
const EXACT = 1, LOWER = 2, UPPER = 3;
const EPS = 1e-6;   // a null window's width: no two values that matter are this close
const QUIESCE = 4;   // moves of noisy play past the depth limit
const now = () => (typeof performance !== "undefined" ? performance : Date).now();

// A transposition table taking about `mb` megabytes, kept between searches of the same game.
export function newTable(mb = 16) {
  const size = 1 << Math.max(10, Math.floor(Math.log2(mb * 1048576 / 16)));
  return { mask: size - 1, check: new Uint32Array(size), value: new Float32Array(size), depth: new Int8Array(size).fill(-1),
    flag: new Uint8Array(size), move: new Int32Array(size) };
}

// Best move for whoever's turn it is in `pos`.
//   ms, nodes, maxDepth   the budget (default 1 s, unlimited, 64)
//   evaluate              leaf scores (default ai.evaluate)
//   table                 a newTable() to reuse; else one of `mb` megabytes (default 16)
//   reduce                late moves searched a move shallower first (default true)
//   temperature, rand     above 0: pick among the moves at random, weighted by how good each is
//                         (softmax over values / temperature): weaker, livelier players
// Returns {move, value, depth, nodes, ms, values: [[move, value]] (with temperature)}.
export function search(ai, pos, opts = {}) {
  const me = ai.turn(pos), t0 = now();
  const { ms = 1000, nodes: maxNodes = Infinity, maxDepth = 64, temperature = 0, rand = Math.random } = opts;
  const ctx = makeCtx(ai, me, opts, t0 + ms, maxNodes);
  let moves = ai.moves(pos);
  if (!moves.length) return { move: null, value: ctx.leaf(pos), depth: 0, nodes: 0, ms: 0, values: [] };
  if (ai.order) moves = ai.order(pos, moves.slice());
  let done = null;
  for (let depth = 1; depth <= maxDepth; depth++) {
    ctx.soft = depth === 1;   // the first pass always finishes, so there's always a move
    try { done = rootSearch(ctx, pos, moves, depth, temperature > 0); } catch (e) { if (e !== STOP) throw e; break; }
    moves = [done.move, ...moves.filter(m => m !== done.move)];
    if (Math.abs(done.value) > 0.95 || moves.length === 1) break;   // decided, or nothing to choose
    if (now() - t0 > ms * 0.45) break;                              // the next pass would run out of time
  }
  let move = done.move;
  if (temperature > 0) {
    const top = Math.max(...done.values.map(v => v[1]));
    const w = done.values.map(([, v]) => Math.exp((v - top) / temperature)), sum = w.reduce((a, b) => a + b, 0);
    let r = rand() * sum, k = 0;
    while (k < w.length - 1 && (r -= w[k]) > 0) k++;
    move = done.values[k][0];
  }
  return { move, value: done.value, depth: done.depth, nodes: ctx.nodes, ms: now() - t0, values: done.values };
}

// How good `pos` is for `me`, searched `depth` moves deep: review uses it to score the move a player
// made on the same footing as the best one. With `ms` or `nodes`, it settles for the deepest pass done within them.
export function valueAt(ai, pos, me, depth, opts = {}) {
  const ctx = makeCtx(ai, me, opts, now() + (opts.ms ?? Infinity), opts.nodes ?? Infinity);
  let v = ctx.leaf(pos);
  for (let d = 1; d <= depth; d++) {
    ctx.soft = d === 1;
    try { v = ctx.ab(pos, d, -2, 2, 0); } catch (e) { if (e !== STOP) throw e; break; }
    if (Math.abs(v) > 0.95) break;   // decided: deeper won't change it
  }
  return v;
}

function makeCtx(ai, me, opts, deadline, maxNodes) {
  const evaluate = opts.evaluate || ai.evaluate, table = opts.table || newTable(opts.mb || 16);
  const salt = Math.imul(me + 1, 0x9e3779b1);
  const ctx = { nodes: 0, soft: false, reduce: opts.reduce ?? true, killers: [] };
  const ours = pos => ai.coop || ai.turn(pos) === me || !!ai.side && ai.turn(pos) >= 0 && ai.side(pos, ai.turn(pos)) === ai.side(pos, me);
  // Won or lost sooner is surer: a win now beats a win in five moves, a loss later beats a loss now.
  const settled = (r, ply) => r > 0 ? r - ply * 1e-3 : r < 0 ? r + ply * 1e-3 : 0;
  ctx.leaf = pos => { const r = ai.result(pos, me); return r !== null ? r : evaluate(pos, me); };
  ctx.ab = function ab(pos, depth, alpha, beta, ply) {
    if ((++ctx.nodes & 255) === 0 && !ctx.soft && (now() > deadline || ctx.nodes > maxNodes)) throw STOP;
    const r = ai.result(pos, me);
    if (r !== null) return settled(r, ply);
    if (depth <= 0) {
      const stand = evaluate(pos, me), noisy = depth > -QUIESCE && ai.noisy ? ai.noisy(pos) : [];
      if (!noisy.length) return stand;
      const max = ours(pos);
      let best = stand;
      if (max ? best >= beta : best <= alpha) return best;
      if (max) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
      for (const m of noisy) {
        const v = ab(ai.play(pos, m), depth - 1, alpha, beta, ply + 1);
        if (max ? v > best : v < best) best = v;
        if (max) { if (v > alpha) alpha = v; } else if (v < beta) beta = v;
        if (alpha >= beta) break;
      }
      return best;
    }
    const outcomes = ai.chance && ai.chance(pos);
    if (outcomes) {
      let v = 0;
      for (const [p, next] of outcomes) v += p * ab(next, depth - 1, -2, 2, ply + 1);
      return v;
    }
    const [h, check] = ai.hash(pos), slot = (h ^ salt) & table.mask;
    let ttMove = null;
    if (table.check[slot] === check && table.depth[slot] >= 0) {
      ttMove = table.move[slot];
      if (table.depth[slot] >= depth) {
        const v = table.value[slot], f = table.flag[slot];
        if (f === EXACT) return v;
        if (f === LOWER && v > alpha) alpha = v;
        else if (f === UPPER && v < beta) beta = v;
        if (alpha >= beta) return v;
      }
    }
    let moves = ai.moves(pos);
    if (ai.order) moves = ai.order(pos, moves);
    const killers = ctx.killers[ply] ??= [], first = [];
    for (const m of [ttMove, ...killers]) if (m !== null && !first.includes(m) && moves.includes(m)) first.push(m);
    if (first.length) moves = [...first, ...moves.filter(m => !first.includes(m))];
    const max = ours(pos), a0 = alpha, b0 = beta;
    let best = max ? -2 : 2, bestMove = moves[0];
    for (let x = 0; x < moves.length; x++) {
      const m = moves[x], next = ai.play(pos, m);
      let v;
      if (x === 0) v = ab(next, depth - 1, alpha, beta, ply + 1);
      else {
        const lo = max ? alpha : Math.max(alpha, beta - EPS), hi = max ? Math.min(beta, alpha + EPS) : beta;
        const r = ctx.reduce && x >= 3 && depth >= 3 ? 1 : 0;
        v = ab(next, depth - 1 - r, lo, hi, ply + 1);
        if (r && (max ? v > alpha : v < beta)) v = ab(next, depth - 1, lo, hi, ply + 1);
        if (v > alpha && v < beta && hi - lo < beta - alpha) v = ab(next, depth - 1, alpha, beta, ply + 1);
      }
      if (max ? v > best : v < best) { best = v; bestMove = m; }
      if (max) { if (v > alpha) alpha = v; } else if (v < beta) beta = v;
      if (alpha >= beta) {
        if (killers[0] !== m) { killers[1] = killers[0]; killers[0] = m; }
        break;
      }
    }
    table.check[slot] = check;
    table.value[slot] = best;
    table.depth[slot] = Math.min(127, depth);
    table.flag[slot] = best <= a0 ? UPPER : best >= b0 ? LOWER : EXACT;
    table.move[slot] = bestMove;
    return best;
  };
  ctx.me = me;
  ctx.play = (p, m) => ai.play(p, m);
  return ctx;
}

// One pass at the root. With `all`, every move gets an exact value (for picking at random by value);
// otherwise only the best one does, which prunes far more: after the first, a move is searched with
// a null window just above the best so far, and again in full only if it beats it.
function rootSearch(ctx, pos, moves, depth, all) {
  let best = -3, bestMove = moves[0], values = [];
  for (const m of moves) {
    const next = ctx.play(pos, m);
    let v = ctx.ab(next, depth - 1, all ? -2 : best, all || best < -2 ? 2 : best + EPS, 1);
    if (!all && best >= -2 && v > best) v = ctx.ab(next, depth - 1, best, 2, 1);
    values.push([m, v]);
    if (v > best) { best = v; bestMove = m; }
  }
  return { move: bestMove, value: best, depth, values };
}
