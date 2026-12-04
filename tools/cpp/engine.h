// The search every C++ engine shares: a line-for-line port of src/ai/search.js (alpha-beta, iterative
// deepening, transposition table, killers, null windows, late-move reductions, chance nodes) and of
// net.js, over any game that gives the same few functions as its ai.js hook. A game's .cpp defines a
// class with:
//   using Pos = ...;  MAXMOVES (most moves at once), MAXCHANCE (most outcomes of a chance move), NF (features)
//   int moves(const Pos&, int* out)               legal moves, in ai.order's order
//   void play(Pos& next, const Pos&, int m)       next = the position after m
//   int chances(const Pos&, double* prob)         0, or how many outcomes the chance move waiting here has
//   void outcome(Pos& next, const Pos&, int x)    next = the position after outcome x
//   int turn(const Pos&), result(const Pos&, me)  ai.turn; ai.result with 2 for still open (null)
//   void hash(const Pos&, uint32_t&, uint32_t&)   ai.hash
//   double evaluate(const Pos&, int me)           ai.evaluate
//   void features(const Pos&, int me, float* x)   ai.features (for a network)
// and may give
//   int noisy(const Pos&, int* out)               ai.noisy: the moves searched past the depth limit
// and the browser's build includes exports.h after it.
#pragma once
#include <algorithm>
#include <array>
#include <chrono>
#include <climits>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
static double nowMs() { return emscripten_get_now(); }
#else
static double nowMs() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
#endif

static inline uint32_t imul(uint32_t a, uint32_t b) { return a * b; }

// net.js tanh: + - * / only, so it rounds like the JavaScript's (std::tanh and Math.tanh differ in the
// last bit, enough to break a tie between moves the other way). Built without fused multiply-adds
// (-ffp-contract=off) for the same reason.
static double tanhSame(double x) {
  static const auto S = [] { std::array<double, 9> s{}; double c = 1; for (int k = 1; k <= 9; k++) s[k - 1] = c /= k; return s; }();
  double a = x < 0 ? -x : x;
  if (!(a <= 20)) return a > 20 ? (x < 0 ? -1 : 1) : x;
  double t = a / 128, m = S[8];
  for (int k = 7; k >= 0; k--) m = m * t + S[k];
  m *= t;
  for (int k = 0; k < 8; k++) m = m * (2 + m);
  double r = m / (m + 2);
  return x < 0 ? -r : r;
}

// A trained network (net.js), in its steps: float32 weights and layer outputs, double sums.
struct Net {
  // act: 0 relu, 1 tanh, 2 linear (net.js ACT); w input-major, w[i * out + o] (net.js keeps it output-major)
  struct Layer { int in, out, act; std::vector<float> w, b; };
  std::vector<Layer> layers;
  mutable std::vector<float> a, y;
  mutable std::vector<double> s;
  // Every output's sum runs side by side, each adding its inputs in net.js's order, so the bits match
  // and the additions don't wait on each other (three times faster than one sum after another).
  double forward(const float* x) const {
    a.assign(x, x + layers[0].in);
    for (const Layer& L : layers) {
      s.assign(L.b.begin(), L.b.end());
      for (int i = 0; i < L.in; i++) {
        const double ai = a[i]; const float* w = &L.w[i * L.out]; double* t = s.data();
        for (int o = 0; o < L.out; o++) t[o] += (double)w[o] * ai;
      }
      y.resize(L.out);
      for (int o = 0; o < L.out; o++) y[o] = (float)(L.act == 0 ? (s[o] > 0 ? s[o] : 0) : L.act == 1 ? tanhSame(s[o]) : s[o]);
      std::swap(a, y);
    }
    return a[0];
  }
};

// search.js keeps a table as five arrays; here each slot is one 16-byte entry, so a probe is one cache line.
struct Entry { uint32_t check; float value; int32_t move; int8_t depth; uint8_t flag; };
struct Table {
  uint32_t mask; std::vector<Entry> e;
  explicit Table(double mb = 16) {
    uint32_t size = 1u << std::max(10, (int)std::floor(std::log2(mb * 1048576 / 16)));
    mask = size - 1; e.assign(size, Entry{0, 0, 0, -1, 0});
  }
};
enum { EXACT = 1, LOWER = 2, UPPER = 3 };
static const double EPS = 1e-6;   // search.js: a null window's width
static const int QUIESCE = 4;     // search.js: moves of noisy play past the depth limit
// G::noisy if the game has it, else none.
template <class G> static auto noisyOf(const G& g, const typename G::Pos& p, int* out, int) -> decltype(g.noisy(p, out)) { return g.noisy(p, out); }
template <class G> static int noisyOf(const G&, const typename G::Pos&, int*, long) { return 0; }

template <class G> struct Search {
  using Pos = typename G::Pos;
  const G& g; Table& T; int me; uint32_t salt; const Net* net; long nodes = 0, maxNodes = LONG_MAX;
  double deadline = INFINITY;   // out of time or nodes: `stopped`, and every call returns at once (search.js throws STOP)
  bool soft = false, stopped = false, reduce = true;
  int killers[256][2];   // by ply, -1 none (search.js's ctx.killers; plies stay far below 256)
  Search(const G& game, Table& t, int m, const Net* n = nullptr) : g(game), T(t), me(m), salt(imul(m + 1, 0x9e3779b1u)), net(n) {
    std::fill(&killers[0][0], &killers[0][0] + 512, -1);
  }
  double evaluate(const Pos& pos) {
    if (!net) return g.evaluate(pos, me);
    float x[G::NF];
    g.features(pos, me, x);
    return 0.9 * net->forward(x);
  }
  double leaf(const Pos& pos) { int r = g.result(pos, me); return r != 2 ? r : evaluate(pos); }
  double ab(const Pos& pos, int depth, double alpha, double beta, int ply) {
    if ((++nodes & 255) == 0 && !soft && ((deadline < INFINITY && nowMs() > deadline) || nodes > maxNodes)) { stopped = true; return 0; }
    int r = g.result(pos, me);
    if (r != 2) return r > 0 ? r - ply * 1e-3 : r < 0 ? r + ply * 1e-3 : 0;
    if (depth <= 0) {   // search.js quiescence: play on through the noisy moves, either side free to stop
      double stand = evaluate(pos);
      int moves[G::MAXMOVES], k = depth > -QUIESCE ? noisyOf(g, pos, moves, 0) : 0;
      if (!k) return stand;
      bool max = g.turn(pos) == me;
      double best = stand;
      if (max ? best >= beta : best <= alpha) return best;
      if (max) alpha = std::max(alpha, best); else beta = std::min(beta, best);
      for (int x = 0; x < k; x++) {
        Pos next;
        g.play(next, pos, moves[x]);
        double v = ab(next, depth - 1, alpha, beta, ply + 1);
        if (stopped) return 0;
        if (max ? v > best : v < best) best = v;
        if (max) { if (v > alpha) alpha = v; } else if (v < beta) beta = v;
        if (alpha >= beta) break;
      }
      return best;
    }
    double prob[G::MAXCHANCE];
    if (int n = g.chances(pos, prob)) {   // expectimax: the outcomes' values, weighted by their odds
      double v = 0;
      for (int x = 0; x < n; x++) {
        Pos next;
        g.outcome(next, pos, x);
        v += prob[x] * ab(next, depth - 1, -2, 2, ply + 1);
        if (stopped) return 0;
      }
      return v;
    }
    uint32_t h, check;
    g.hash(pos, h, check);
    uint32_t slot = (h ^ salt) & T.mask;
    int ttMove = -1;
    Entry& E = T.e[slot];
    if (E.check == check && E.depth >= 0) {
      ttMove = E.move;
      if (E.depth >= depth) {
        double v = E.value; int f = E.flag;
        if (f == EXACT) return v;
        if (f == LOWER && v > alpha) alpha = v;
        else if (f == UPPER && v < beta) beta = v;
        if (alpha >= beta) return v;
      }
    }
    int moves[G::MAXMOVES], k = g.moves(pos, moves);
    int* kill = killers[ply], first = 0;
    for (int m : {ttMove, kill[0], kill[1]}) {   // to the front in this order, the rest keeping theirs
      int* at = m >= 0 ? std::find(moves + first, moves + k, m) : moves + k;
      if (at != moves + k) std::rotate(moves + first, at, at + 1), first++;
    }
    bool max = g.turn(pos) == me;
    double a0 = alpha, b0 = beta, best = max ? -2 : 2;
    int bestMove = k ? moves[0] : 0;   // no move: search.js stores undefined, which its Int32Array makes 0
    for (int x = 0; x < k; x++) {
      Pos next;
      g.play(next, pos, moves[x]);
      double v;
      if (x == 0) v = ab(next, depth - 1, alpha, beta, ply + 1);
      else {
        double lo = max ? alpha : std::max(alpha, beta - EPS), hi = max ? std::min(beta, alpha + EPS) : beta;
        int r = reduce && x >= 3 && depth >= 3 ? 1 : 0;
        v = ab(next, depth - 1 - r, lo, hi, ply + 1);
        if (!stopped && r && (max ? v > alpha : v < beta)) v = ab(next, depth - 1, lo, hi, ply + 1);
        if (!stopped && v > alpha && v < beta && hi - lo < beta - alpha) v = ab(next, depth - 1, alpha, beta, ply + 1);
      }
      if (stopped) return 0;
      if (max ? v > best : v < best) { best = v; bestMove = moves[x]; }
      if (max) { if (v > alpha) alpha = v; } else if (v < beta) beta = v;
      if (alpha >= beta) {
        if (kill[0] != moves[x]) kill[1] = kill[0], kill[0] = moves[x];
        break;
      }
    }
    E = Entry{check, (float)best, bestMove, (int8_t)std::min(127, depth), (uint8_t)(best <= a0 ? UPPER : best >= b0 ? LOWER : EXACT)};
    return best;
  }
};

// search.js search() options: ms, nodes and maxDepth the budget; temperature above 0 picks among the
// moves at random (softmax over their values), with `rnd` standing in for its one rand() call.
struct Opts { int maxDepth = 64; double ms = INFINITY, temperature = 0, rnd = 0; long nodes = LONG_MAX; const Net* net = nullptr; bool reduce = true; };
struct Found { int move; double value; int depth; long nodes; };   // move -1: none to play
// search.js rootSearch: one pass over the root moves, values[x] for moves[x]. With `all` every value
// is exact; otherwise only the best is, the rest are bounds below it (null windows). False if it ran out.
template <class G> static bool rootSearch(Search<G>& S, const typename G::Pos& pos, const int* moves, int k, int depth, bool all, double* values) {
  double best = -3;
  for (int x = 0; x < k; x++) {
    typename G::Pos next;
    S.g.play(next, pos, moves[x]);
    double v = S.ab(next, depth - 1, all ? -2 : best, all || best < -2 ? 2 : best + EPS, 1);
    if (!S.stopped && !all && best >= -2 && v > best) v = S.ab(next, depth - 1, best, 2, 1);
    if (S.stopped) return false;
    values[x] = v;
    if (v > best) best = v;
  }
  return true;
}
template <class G> static Found search(const G& g, const typename G::Pos& pos, Table& T, const Opts& o) {
  double t0 = nowMs();
  Search<G> S(g, T, g.turn(pos), o.net);
  S.deadline = t0 + o.ms; S.reduce = o.reduce; S.maxNodes = o.nodes;
  int moves[G::MAXMOVES], k = g.moves(pos, moves);
  if (!k) return {-1, S.leaf(pos), 0, 0};
  bool all = o.temperature > 0;
  Found done{moves[0], 0, 0, 0};
  int doneMoves[G::MAXMOVES], nv = 0;
  double doneValues[G::MAXMOVES], values[G::MAXMOVES];
  for (int depth = 1; depth <= o.maxDepth; depth++) {
    S.soft = depth == 1;   // the first pass always finishes, so there's always a move
    if (!rootSearch(S, pos, moves, k, depth, all, values)) break;
    double best = -3; int bestMove = moves[0];
    for (int x = 0; x < k; x++) if (values[x] > best) { best = values[x]; bestMove = moves[x]; }
    done = {bestMove, best, depth, S.nodes};
    std::copy(moves, moves + k, doneMoves); std::copy(values, values + k, doneValues); nv = k;
    int* at = std::find(moves, moves + k, bestMove);
    std::rotate(moves, at, at + 1);
    if (std::fabs(best) > 0.95 || k == 1) break;
    if (nowMs() - t0 > o.ms * 0.45) break;   // the next pass would run out of time
  }
  done.nodes = S.nodes;
  if (all && nv) {
    double top = *std::max_element(doneValues, doneValues + nv), w[G::MAXMOVES], sum = 0;
    for (int x = 0; x < nv; x++) sum += w[x] = std::exp((doneValues[x] - top) / o.temperature);
    double r = o.rnd * sum; int x = 0;
    while (x < nv - 1 && (r -= w[x]) > 0) x++;
    done.move = doneMoves[x];
  }
  return done;
}
template <class G> static Found search(const G& g, const typename G::Pos& pos, Table& T, int maxDepth) { Opts o; o.maxDepth = maxDepth; return search(g, pos, T, o); }
// search.js valueAt (the browser's review): how good pos is for me, searched depth moves deep (or as deep as ms allows).
template <class G> [[maybe_unused]] static double valueAt(const G& g, const typename G::Pos& pos, int me, int depth, Table& T, double ms, const Net* net) {
  Search<G> S(g, T, me, net);
  S.deadline = nowMs() + ms;
  double v = S.leaf(pos);
  for (int d = 1; d <= depth; d++) {
    S.soft = d == 1;
    double x = S.ab(pos, d, -2, 2, 0);
    if (S.stopped) break;
    v = x;
    if (std::fabs(v) > 0.95) break;
  }
  return v;
}
