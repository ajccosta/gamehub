// Cocó Wars' computer player in C++. A line-for-line port of src/games/chainpop/ai.js (rules,
// heuristic, features), src/ai/search.js (alpha-beta, iterative deepening, transposition table) and
// src/ai/net.js: test/chainpop-cpp.test.mjs checks that both give the same moves, hashes, scores and
// searched moves. Two builds:
//   - the browser's: tools/cpp/build.sh compiles it with Emscripten into src/games/chainpop/engine.wasm.js
//     (the cp_* functions at the end; engine.js wraps them), which the computer players and the review use;
//   - native, for research runs that need many deep games (is the opening fair?) and self-play data:
//
//   g++ -O3 -march=native -ffp-contract=off -pthread -o tools/cpp/chainpop tools/cpp/chainpop.cpp
//   tools/cpp/chainpop seats --openers swap --depth 7 --games 2000      who wins by turn order
//   tools/cpp/chainpop selfplay --depth 3 --games 10000 --out data/chainpop/c1   training data
//                                         (--minutes: stop starting games after that long;
//                                          --every: checkpoint seconds, default 60)
//   tools/cpp/chainpop trace < positions.txt                           for the test
//
// seats flags: --players 2  --games 1000  --depth 4  --openers swap,skip (any of OPENERS below, or
// none)  --explore 0.02  --threads (every core)  --size / --popAt (default: the lobby's)  --seed.
// Each finished game prints "G <place in turn order of the winner, -1 nobody> <openers used>", so a
// run cut short still counts; a summary follows at the end.
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <mutex>
#include <random>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

using std::vector;
using std::string;

enum { ROCK = 1, BOMB = 2, GOLD = 3 };
constexpr int MAXN = 225, MAXP = 16, SHRINK_ROUNDS = 4;

constexpr int WORDS = (MAXN + 63) / 64;   // a set of cells as bits
// mask: each cell's neighbours as bits; firstCol, lastCol, edge (fewer than 4 neighbours): sets of cells.
struct Topo { int16_t nb[MAXN * 4]; uint8_t count[MAXN], ring[MAXN]; uint64_t mask[MAXN][WORDS], firstCol[WORDS], lastCol[WORDS], edge[WORDS]; };
static const Topo* topology(int size, bool wrap) {
  static std::mutex mu;
  static Topo* cache[16][2] = {};
  std::lock_guard<std::mutex> lock(mu);
  Topo*& t = cache[size][wrap];
  if (t) return t;
  t = new Topo();
  for (int i = 0; i < size * size; i++) {
    int r = i / size, c = i % size, out[4], k = 0;
    t->ring[i] = std::min({r, c, size - 1 - r, size - 1 - c});
    if (wrap) {
      out[k++] = ((r + size - 1) % size) * size + c; out[k++] = ((r + 1) % size) * size + c;
      out[k++] = r * size + (c + size - 1) % size; out[k++] = r * size + (c + 1) % size;
    } else {
      if (r > 0) out[k++] = i - size;
      if (r < size - 1) out[k++] = i + size;
      if (c > 0) out[k++] = i - 1;
      if (c < size - 1) out[k++] = i + 1;
    }
    t->count[i] = 0;
    for (int a = 0; a < k; a++) {   // like new Set(out): first copy only, never itself
      bool seen = out[a] == i;
      for (int b = 0; b < a; b++) if (out[b] == out[a]) seen = true;
      if (!seen) t->nb[i * 4 + t->count[i]++] = out[a];
    }
    for (int a = 0; a < t->count[i]; a++) { int k = t->nb[i * 4 + a]; t->mask[i][k >> 6] |= 1ull << (k & 63); }
    uint64_t bit = 1ull << (i & 63);
    if (c == 0) t->firstCol[i >> 6] |= bit;
    if (c == size - 1) t->lastCol[i >> 6] |= bit;
    if (t->count[i] < 4) t->edge[i >> 6] |= bit;
  }
  return t;
}

struct Pos {
  int size, N, popAt, per, spent, P, turn, winner, drops, moves, ring, shrinkAt;
  bool wrap, bombs, gold, fort, shrink, swapped;
  uint32_t ca, cb;   // the cells' share of hash(), kept up to date by every change to a cell (flip)
  int8_t o[MAXN + 7]; int16_t n[MAXN + 7]; uint8_t t[MAXN + 7];   // + 7: countStats reads 8 cells at a time
  uint8_t moved[MAXP], out[MAXP], skipped[MAXP];
  int16_t first[MAXP], firstAt[MAXP], turns[MAXP];
  const Topo* topo;
};
// Pos next = pos, but only the cells the board has (and the 7 read past them): a whole Pos is sized for
// the largest board.
static void copy(Pos& d, const Pos& s) {
  const size_t m = s.N + 7;
  memcpy((void*)&d, &s, offsetof(Pos, o));
  memcpy(d.o, s.o, m); memcpy(d.n, s.n, 2 * m); memcpy(d.t, s.t, m);
  memcpy((void*)d.moved, s.moved, sizeof(Pos) - offsetof(Pos, moved));
}

// hash() mixes each cell on its own and XORs them together, so a change to a cell is two flips of
// that cell's mix (out with the old, in with the new) instead of a pass over the board.
static inline uint32_t fmix(uint32_t h) { h ^= h >> 16; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; return h ^ h >> 16; }
static inline void flip(Pos& p, int i) {
  uint32_t v = (uint32_t)((p.o[i] + 1) | (p.n[i] << 5) | (p.t[i] << 13)) + i * 0x10000u;
  p.ca ^= fmix(v); p.cb ^= fmix(v + 0x9e3779b9u);
}
static void rehash(Pos& p) { p.ca = p.cb = 0; for (int i = 0; i < p.N; i++) flip(p, i); }

static void finish(Pos& p) {
  p.N = p.size * p.size;
  p.per = std::max(1, p.popAt / 4);
  p.spent = std::min(p.popAt, 4 * p.per);
  p.topo = topology(p.size, p.wrap);
}

static bool diagonal(int size, bool wrap, int a, int b) {
  if (a < 0 || b < 0) return false;
  int dr = std::abs(a / size - b / size), dc = std::abs(a % size - b % size);
  if (wrap) { dr = std::min(dr, size - dr); dc = std::min(dc, size - dc); }
  return dr == 1 && dc == 1;
}
static int chebyshev(int size, int a, int b) { return std::max(std::abs(a / size - b / size), std::abs(a % size - b % size)); }

// c: how many cells each player has (play() keeps it up to date through a chain reaction).
static bool settle(Pos& p, const int* c) {
  int alive = 0, last = -1;
  for (int k = 0; k < p.P; k++) {
    if (!p.out[k] && p.moved[k] && c[k] == 0) p.out[k] = 1;
    if (!p.out[k]) { alive++; last = k; }
  }
  if (alive <= 1) { p.winner = alive ? last : -2; return true; }
  return false;
}
// How many cells each player has, counted eight at a time (o is a byte each).
static void owners(const Pos& p, int* c) {
  constexpr uint64_t B1 = 0x0101010101010101ull, B7 = 0x7f7f7f7f7f7f7f7full;
  for (int k = 0; k < p.P; k++) c[k] = 0;
  for (int i = 0; i < p.N; i += 8) {
    uint64_t ov, valid = p.N - i >= 8 ? ~B7 : ~B7 & ((1ull << 8 * (p.N - i)) - 1);
    memcpy(&ov, p.o + i, 8);
    for (int k = 0; k < p.P; k++) {
      uint64_t x = ov ^ k * B1;   // a zero byte where the cell is k's
      c[k] += __builtin_popcountll(~(((x & B7) + B7) | x) & valid);
    }
  }
}
static bool settle(Pos& p) {
  int c[MAXP];
  owners(p, c);
  return settle(p, c);
}
static void advance(Pos& p) {
  for (int k = 1; k <= p.P; k++) {
    int t = (p.turn + k) % p.P;
    if (p.out[t]) continue;
    if (!p.moved[t]) {
      bool empty = false;
      for (int i = 0; i < p.N; i++) if (p.o[i] == -1) { empty = true; break; }
      if (!empty) { p.out[t] = 1; if (settle(p)) return; continue; }
    }
    p.turn = t;
    if (p.gold) {
      for (int x = 0; x < p.N; x++) if (p.t[x] == GOLD) { if (p.o[x] == t && p.n[x] < p.popAt - 1) { flip(p, x); p.n[x]++; flip(p, x); } break; }
    }
    return;
  }
}

// Opening rules, as moves past the squares: an opener switched on gets move N + its place here
// (swap and skip first, as ai.js numbers them). A new rule is one more entry.
struct Opener { const char* name; bool (*can)(const Pos&); void (*apply)(Pos&); };
static bool firstReplyIn(const Pos& p, int (*near)(const Pos&, int, int)) {
  int me = p.turn, them = 1 - me;
  return p.P == 2 && p.moved[me] && p.turns[me] == 1 && !p.skipped[me] && p.moved[them] && p.firstAt[them] > p.firstAt[me]
    && near(p, p.first[them], p.first[me]);
}
static void skipTurn(Pos& p) { p.skipped[p.turn] = 1; advance(p); }
static const Opener OPENERS[] = {
  // rules.js: once both first blobs are down, the first player (only) may swap colours; the other then moves.
  { "swap", [](const Pos& p) { return p.P == 2 && !p.swapped && p.drops == 2 && p.turns[0] == 1 && p.turns[1] == 1; },
    [](Pos& p) {
      for (int i = 0; i < p.N; i++) if (p.o[i] >= 0) p.o[i] = 1 - p.o[i];
      rehash(p);
      std::swap(p.first[0], p.first[1]); std::swap(p.firstAt[0], p.firstAt[1]);
      p.swapped = true;
      advance(p);
    } },
  // rules.js, 3+ players: skip your second turn when a later blob sits diagonal to your first.
  { "skip", [](const Pos& p) {
      int me = p.turn;
      if (p.P <= 2 || !p.moved[me] || p.turns[me] != 1 || p.skipped[me]) return false;
      for (int k = 0; k < p.P; k++)
        if (k != me && !p.out[k] && p.firstAt[k] > p.firstAt[me] && diagonal(p.size, p.wrap, p.first[k], p.first[me])) return true;
      return false;
    }, skipTurn },
  // 2 players: the first player may skip their second turn when the reply is diagonal / touching / anywhere.
  { "skipdiag", [](const Pos& p) { return firstReplyIn(p, [](const Pos& q, int a, int b) { return (int)diagonal(q.size, q.wrap, a, b); }); }, skipTurn },
  { "skipadj", [](const Pos& p) { return firstReplyIn(p, [](const Pos& q, int a, int b) { return (int)(chebyshev(q.size, a, b) == 1); }); }, skipTurn },
  { "skipany", [](const Pos& p) { return firstReplyIn(p, [](const Pos&, int, int) { return 1; }); }, skipTurn },
};
constexpr int NOPENERS = sizeof(OPENERS) / sizeof(OPENERS[0]);

struct Rules { bool on[NOPENERS] = {}; };

static int genMoves(const Pos& p, const Rules& R, int* out) {
  int k = 0;
  if (p.winner == -1 && !p.out[p.turn]) {   // your own squares, or any empty one for your first; never rock
    // Eight cells at a time, as owners() counts them: a high bit where o is `want` and t isn't rock.
    constexpr uint64_t B1 = 0x0101010101010101ull, B7 = 0x7f7f7f7f7f7f7f7full;
    const uint64_t want = (uint64_t)(uint8_t)(p.moved[p.turn] ? p.turn : -1) * B1, rock = ROCK * B1;
    for (int i = 0; i < p.N; i += 8) {
      uint64_t ov, tv;
      memcpy(&ov, p.o + i, 8); memcpy(&tv, p.t + i, 8);
      uint64_t x = ov ^ want, r = tv ^ rock;
      uint64_t hit = ~(((x & B7) + B7) | x) & (((r & B7) + B7) | r) & ~B7;
      if (p.N - i < 8) hit &= (1ull << 8 * (p.N - i)) - 1;
      for (; hit; hit &= hit - 1) out[k++] = i + (__builtin_ctzll(hit) >> 3);
    }
  }
  if (p.winner == -1) for (int j = 0; j < NOPENERS; j++) if (R.on[j] && OPENERS[j].can(p)) out[k++] = p.N + j;
  return k;
}

static void land(Pos& p, int* c, int k, int seat, int per) {
  int was = p.o[k];
  if (p.fort && was >= 0 && was != seat && p.n[k] >= std::max(2, p.popAt - 1)) { p.n[k] = std::max(1, p.n[k] - per); return; }
  p.n[k] += per;
  if (was != seat) { if (was >= 0) c[was]--; c[seat]++; p.o[k] = seat; }
}
static int blast(const Pos& p, int b, int* out) {
  int s = p.size, r = b / s, c = b % s, k = 0;
  for (int dr = -1; dr <= 1; dr++) for (int dc = -1; dc <= 1; dc++) {
    int rr = r + dr, cc = c + dc;
    if (p.wrap) { rr = (rr + s) % s; cc = (cc + s) % s; } else if (rr < 0 || cc < 0 || rr >= s || cc >= s) continue;
    int x = rr * s + cc;
    if (p.t[x] == ROCK || std::find(out, out + k, x) != out + k) continue;
    out[k++] = x;
  }
  return k;
}

static void play(Pos& p, int i) {
  int seat = p.turn, N = p.N, popAt = p.popAt;
  if (i >= N) { OPENERS[i - N].apply(p); return; }
  flip(p, i);
  if (!p.moved[seat]) { p.o[i] = seat; p.n[i] = popAt - 1; p.moved[seat] = 1; p.first[seat] = i; p.firstAt[seat] = ++p.drops; } else p.n[i]++;
  flip(p, i);
  p.turns[seat]++;
  const Topo& tp = *p.topo;
  // (A chain or a shrink rehashes the board at the end; so only a quiet move's cell is flipped.)
  // A position at rest has no full cell, so a move that doesn't fill its own cell bursts nothing: only
  // the cell played on changed, and nobody lost a cell, so nobody can be out.
  bool changed = p.n[i] >= popAt;
  // Waves of bursts, each over the full cells in board order. After the first, only cells something
  // landed on (or a burst left) can be full, so those are the ones looked at.
  int c[MAXP], full[MAXN], hit[MAXN], nf = 0, nh, boom[MAXN], area[9];
  if (changed) { owners(p, c); full[nf++] = i; }
  for (int guard = 0; guard < 2000 && nf; guard++) {
    nh = 0;
    uint64_t seen[WORDS] = {};
    auto touch = [&](int k) { uint64_t bit = 1ull << (k & 63); if (!(seen[k >> 6] & bit)) { seen[k >> 6] |= bit; hit[nh++] = k; } };
    for (int f = 0; f < nf; f++) {
      int j = full[f];
      p.n[j] -= p.spent;
      if (p.n[j] == 0 && p.o[j] >= 0) { c[p.o[j]]--; p.o[j] = -1; }
      for (int q = 0; q < tp.count[j]; q++) {
        int k = tp.nb[j * 4 + q];
        if (p.t[k] == ROCK) continue;
        land(p, c, k, seat, p.per);
        touch(k);
      }
    }
    if (p.bombs) {
      int nb = 0;
      for (int h = 0; h < nh; h++) if (p.t[hit[h]] == BOMB) boom[nb++] = hit[h];
      for (int x = 0; x < nb; x++) {
        p.t[boom[x]] = 0;
        int na = blast(p, boom[x], area);
        for (int a = 0; a < na; a++) { land(p, c, area[a], seat, 1); touch(area[a]); }
      }
    }
    if (settle(p, c)) break;
    for (int f = 0; f < nf; f++) touch(full[f]);
    nf = 0;   // the cells touched, in board order
    for (int w = 0; w < WORDS; w++) for (uint64_t left = seen[w]; left; left &= left - 1) {
      int k = w * 64 + __builtin_ctzll(left);
      full[nf] = k; nf += p.n[k] >= popAt;
    }
  }
  if (p.winner == -1 && p.shrink) {
    p.moves++;
    if (p.moves >= p.shrinkAt && p.size - 2 * (p.ring + 1) >= 2) {
      if (!changed) owners(p, c);
      for (int j = 0; j < N; j++) if (tp.ring[j] == p.ring) { if (p.o[j] >= 0) c[p.o[j]]--; p.o[j] = -1; p.n[j] = 0; p.t[j] = ROCK; }
      p.ring++;
      int alive = 0;
      for (int k = 0; k < p.P; k++) if (!p.out[k]) alive++;
      p.shrinkAt = p.moves + SHRINK_ROUNDS * alive;
      changed = true;
    }
  }
  if (changed) { rehash(p); settle(p, c); }   // a chain or a shrink: cheaper to hash it all again than cell by cell
  if (p.winner == -1) advance(p);
}

static int turnOf(const Pos& p) { return p.winner == -1 ? p.turn : -1; }
// 1 won, -1 lost or out, 0 nobody left, 2 still open.
static int result(const Pos& p, int me) {
  if (p.winner == me) return 1;
  if (p.winner == -2) return 0;
  if (p.winner != -1 || p.out[me]) return -1;
  return 2;
}
static inline uint32_t imul(uint32_t a, uint32_t b) { return a * b; }
static void hash(const Pos& p, uint32_t& ha, uint32_t& hb) {
  uint32_t a = imul(0x811c9dc5u ^ (uint32_t)p.turn ^ p.ca, 16777619u), b = imul(0x9e3779b9u ^ (uint32_t)(p.turn * 31) ^ p.cb, 0x5bd1e995u);
  b ^= b >> 15;
  for (int k = 0; k < p.P; k++) a = imul(a ^ (uint32_t)(p.moved[k] | p.out[k] << 1 | p.skipped[k] << 2 | std::min<int>(p.turns[k], 2) << 3), 16777619u);
  if (p.swapped) a = imul(a ^ 0x5a5au, 16777619u);
  ha = a; hb = b;
}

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

// The hand-written evaluation (ai.js stats/evaluate), in the same float32 steps.
constexpr int L = 10;
// Every sum is of whole numbers, so counting in ints gives the very floats ai.js adds up one by one.
// Cells are sets of bits, W words of 64 (the board's size, rounded up), and the neighbour counts are
// made for all cells at once: nb(x, d) is the set of cells whose neighbour in direction d is in x.
#define INLINE inline __attribute__((always_inline))
template <int W> static INLINE void down(const uint64_t* x, int k, uint64_t* out) {   // out[i] = x[i + k]
  int q = k >> 6, r = k & 63;
  for (int i = 0; i < W; i++) {
    uint64_t lo = i + q < W ? x[i + q] : 0, hi = i + q + 1 < W ? x[i + q + 1] : 0;
    out[i] = r ? lo >> r | hi << (64 - r) : lo;
  }
}
template <int W> static INLINE void up(const uint64_t* x, int k, uint64_t* out) {     // out[i] = x[i - k]
  int q = k >> 6, r = k & 63;
  for (int i = 0; i < W; i++) {
    uint64_t hi = i - q >= 0 ? x[i - q] : 0, lo = i - q - 1 >= 0 ? x[i - q - 1] : 0;
    out[i] = r ? hi << r | lo >> (64 - r) : hi;
  }
}
// Directions as topology() lists them: up, down, left, right; on a wrapped board around the edge.
template <int W, int d> static INLINE void nb(const Pos& p, const uint64_t* x, uint64_t* out) {
  const Topo& tp = *p.topo;
  const int s = p.size, N = p.N;
  uint64_t a[W], b[W] = {};
  if constexpr (d == 0) { up<W>(x, s, a); if (p.wrap) down<W>(x, N - s, b); }
  else if constexpr (d == 1) { down<W>(x, s, a); if (p.wrap) up<W>(x, N - s, b); }
  else if constexpr (d == 2) {
    up<W>(x, 1, a);
    for (int w = 0; w < W; w++) a[w] &= ~tp.firstCol[w];
    if (p.wrap) { down<W>(x, s - 1, b); for (int w = 0; w < W; w++) b[w] &= tp.firstCol[w]; }
  } else {
    down<W>(x, 1, a);
    for (int w = 0; w < W; w++) a[w] &= ~tp.lastCol[w];
    if (p.wrap) { up<W>(x, s - 1, b); for (int w = 0; w < W; w++) b[w] &= tp.lastCol[w]; }
  }
  for (int w = 0; w < W; w++) out[w] = a[w] | b[w];
}
template <int W> static INLINE int count(const uint64_t* a, const uint64_t* b) {
  int k = 0;
  for (int w = 0; w < W; w++) k += __builtin_popcountll(a[w] & b[w]);
  return k;
}
// Sum of the dots on the cells in `set`, from the dots' bit-planes.
template <int W> static INLINE int dotsIn(const uint64_t (*dots)[W], int planes, const uint64_t* set) {
  int k = 0;
  for (int b = 0; b < planes; b++) k += count<W>(dots[b], set) << b;
  return k;
}
// Built a word at a time in registers: the owner (o + 1, 0 for nobody) and the dots as bit-planes, OP
// of them for the owner (enough for p.P players) and DP for the dots (more dots are counted cell by cell).
template <int W, int OP, int DP = 3> static int countStats(const Pos& p, int c[][8]) {
  const Topo& tp = *p.topo;
  const int full = p.popAt - 1;
  uint64_t owner[OP][W] = {}, dots[DP][W] = {}, ready[W] = {}, rock[W] = {}, cells[W], big = 0;
  // Eight cells at a time: o, t a byte each, n two bytes; gather8 / gather4 collect bit 0 of each.
  static_assert(ROCK == 1 && BOMB == 2 && GOLD == 3, "rock: bit 0 set, bit 1 clear");
  constexpr uint64_t B1 = 0x0101010101010101ull, B7 = 0x7f7f7f7f7f7f7f7full, L1 = 0x0001000100010001ull;
  auto gather8 = [](uint64_t v) { return (v & B1) * 0x0102040810204080ull >> 56; };
  auto gather4 = [](uint64_t v) { return (v & L1) * (1ull << 48 | 1ull << 33 | 1ull << 18 | 1ull << 3) >> 48 & 15; };
  const uint64_t toReady = (0x8000ull - full) * L1;   // bit 15 of each n: n >= full
  for (int w = 0; w < W; w++) {
    uint64_t op[OP] = {}, dp[DP] = {}, rd = 0, rk = 0;
    for (int b = 0, i = w * 64, e = std::min(64, p.N - w * 64); b < e; b += 8, i += 8) {
      uint64_t ov, tv, n0, n1;
      memcpy(&ov, p.o + i, 8); memcpy(&tv, p.t + i, 8); memcpy(&n0, p.n + i, 8); memcpy(&n1, p.n + i + 4, 8);
      ov = ((ov & B7) + B1) ^ (ov & ~B7);   // o + 1 in each byte: 0 for nobody
      for (int x = 0; x < OP; x++) op[x] |= gather8(ov >> x) << b;
      for (int x = 0; x < DP; x++) dp[x] |= (gather4(n0 >> x) | gather4(n1 >> x) << 4) << b;
      rd |= (gather4((n0 + toReady) >> 15) | gather4((n1 + toReady) >> 15) << 4) << b;
      rk |= gather8(tv & ~(tv >> 1)) << b;
      big |= (n0 | n1) & ((0xffffull << DP & 0xffff) * L1);
    }
    cells[w] = w < W - 1 || p.N % 64 == 0 ? ~0ull : (1ull << p.N % 64) - 1;
    for (int x = 0; x < OP; x++) owner[x][w] = op[x];
    for (int x = 0; x < DP; x++) dots[x][w] = dp[x];
    ready[w] = rd; rock[w] = rk;
  }
  // board: owned and not rock (rocks never count as neighbours)
  uint64_t board[W];
  int playable = 0;
  for (int w = 0; w < W; w++) {
    uint64_t owned = 0;
    for (int x = 0; x < OP; x++) owned |= owner[x][w];
    board[w] = owned & ~rock[w] & cells[w];
    playable += __builtin_popcountll(cells[w] & ~rock[w]);
  }
  for (int q = 0; q < p.P; q++) {
    uint64_t mine[W], other[W], otherReady[W], mineReady[W], threatened[W] = {}, near[W];
    for (int w = 0; w < W; w++) {
      uint64_t m = cells[w];
      for (int x = 0; x < OP; x++) m &= (q + 1) >> x & 1 ? owner[x][w] : ~owner[x][w];
      mine[w] = m;
      other[w] = board[w] & ~m; otherReady[w] = other[w] & ready[w]; mineReady[w] = board[w] & m & ready[w];
    }
    int* f = c[q];
    auto look = [&](auto dir) {
      constexpr int d = decltype(dir)::value;
      nb<W, d>(p, other, near); f[5] += count<W>(mineReady, near);         // enemies next to my ready cells
      nb<W, d>(p, mineReady, near); f[6] += count<W>(mineReady, near);     // my ready cells next to each other
      nb<W, d>(p, otherReady, near);
      for (int w = 0; w < W; w++) threatened[w] |= near[w];                // next to an enemy about to burst
    };
    using std::integral_constant;
    look(integral_constant<int, 0>()); look(integral_constant<int, 2>());
    if (!(p.wrap && p.size == 2)) { look(integral_constant<int, 1>()); look(integral_constant<int, 3>()); }   // 2×2 wrapped: up is down, left is right
    for (int w = 0; w < W; w++) threatened[w] &= mine[w];
    f[0] = count<W>(mine, mine); f[2] = count<W>(mine, ready);
    if (!big) { f[1] = dotsIn<W>(dots, DP, mine); f[3] = dotsIn<W>(dots, DP, threatened); }
    else for (int i = 0; i < p.N; i++) {
      bool m = mine[i >> 6] >> (i & 63) & 1, t = threatened[i >> 6] >> (i & 63) & 1;
      f[1] += m * p.n[i]; f[3] += t * p.n[i];
    }
    for (int w = 0; w < W; w++) f[4] += __builtin_popcountll(mine[w] & ready[w] & ~threatened[w]);
    f[7] = count<W>(mine, tp.edge);
  }
  return playable;
}
static void stats(const Pos& p, float s[][L]) {
  static_assert(WORDS <= 4, "countStats is instantiated for up to 4 words");
  const int popAt = p.popAt;
  int c[MAXP][8] = {}, words = (p.N + 63) / 64;
  auto run = [&](auto words) {   // owner planes: 2 hold up to 3 players, 5 any number
    constexpr int W = decltype(words)::value;
    return p.P < 4 ? countStats<W, 2>(p, c) : countStats<W, 5>(p, c);
  };
  using std::integral_constant;
  int playable = words == 1 ? run(integral_constant<int, 1>()) : words == 2 ? run(integral_constant<int, 2>())
    : words == 3 ? run(integral_constant<int, 3>()) : run(integral_constant<int, 4>());
  int m = std::max(1, playable), d = m * std::max(1, popAt - 1);
  for (int q = 0; q < p.P; q++) {
    float* f = s[q];
    for (int k = 0; k < 8; k++) f[k] = (float)c[q][k];
    f[0] /= m; f[1] /= d; f[2] /= m; f[3] /= d; f[4] /= m; f[5] /= 4 * m; f[6] /= 4 * m; f[7] /= m;
    f[8] = p.out[q] ? 0 : 1; f[9] = p.moved[q];
  }
}
static const double W[8] = {1.2, 0.8, 0.2, -1.2, 0.5, 0.6, 0.3, 0.1};
static double evaluate(const Pos& p, int me) {
  float s[MAXP][L];
  stats(p, s);
  int opp = -1;
  auto sz = [&](int q) { return (double)s[q][0] + (double)s[q][1]; };
  for (int q = 0; q < p.P; q++) if (q != me && !p.out[q] && (opp < 0 || sz(q) > sz(opp))) opp = q;
  if (opp < 0) return 0.9;
  const float *a = s[me], *b = s[opp];
  double v = 0;
  for (int k = 0; k < 8; k++) v += W[k] * ((double)a[k] - (double)b[k]);
  v += (p.turn == me ? 1 : -1) * 0.8 * (double)(p.turn == me ? a[5] : b[5]);
  if (!a[9] || !b[9]) v *= 0.5;
  return tanhSame(4 * v) * 0.9;
}

// The network's inputs (ai.js features), in the same float32 steps; FEATURES names the version.
static const char* FEATURES = "chainpop-v1";
constexpr int NF = 3 * L + 15;
static void features(const Pos& p, int me, float* x) {
  float s[MAXP][L];
  stats(p, s);
  int playable = 0;
  for (int i = 0; i < p.N; i++) if (p.t[i] != ROCK) playable++;
  int opp = -1;
  auto sz = [&](int q) { return (double)s[q][0] + (double)s[q][1]; };
  for (int q = 0; q < p.P; q++) if (q != me && !p.out[q] && (opp < 0 || sz(q) > sz(opp))) opp = q;
  for (int k = 0; k < NF; k++) x[k] = 0;
  for (int k = 0; k < L; k++) { x[k] = s[me][k]; if (opp >= 0) x[L + k] = s[opp][k]; }
  int alive = 0, empty = 0;
  for (int q = 0; q < p.P; q++) {
    if (!p.out[q]) alive++;
    if (q != me && q != opp) for (int k = 0; k < L; k++) x[2 * L + k] += s[q][k];
  }
  for (int i = 0; i < p.N; i++) if (p.o[i] < 0 && p.t[i] != ROCK) empty++;
  int plies = 0;
  for (int k = 0, q = p.turn; k < p.P && q != me; k++, q = (q + 1) % p.P) if (!p.out[q]) plies++;
  const double rest[15] = { p.P / 12.0, (double)alive / p.P, p.popAt / 8.0, p.size / 15.0, 1 - (double)playable / p.N,
    (double)empty / std::max(1, playable), p.turn == me ? 1.0 : 0.0, p.turn == opp ? 1.0 : 0.0, (double)plies / p.P,
    (double)p.wrap, (double)p.bombs, (double)p.gold, (double)p.fort, (double)p.shrink,
    p.shrink ? std::max(0.0, 1 - (double)(p.shrinkAt - p.moves) / (SHRINK_ROUNDS * p.P)) : 0.0 };
  for (int k = 0; k < 15; k++) x[3 * L + k] = (float)rest[k];
}
static const char* FEATURE_NAMES[NF] = {
  "me.cells", "me.dots", "me.ready", "me.threatened", "me.safeReady", "me.attacks", "me.readyLinks", "me.edges", "me.alive", "me.moved",
  "top.cells", "top.dots", "top.ready", "top.threatened", "top.safeReady", "top.attacks", "top.readyLinks", "top.edges", "top.alive", "top.moved",
  "rest.cells", "rest.dots", "rest.ready", "rest.threatened", "rest.safeReady", "rest.attacks", "rest.readyLinks", "rest.edges", "rest.alive", "rest.moved",
  "players", "alive", "popAt", "size", "rock", "empty", "meToMove", "topToMove", "pliesToMe",
  "wrap", "bombs", "gold", "fort", "shrink", "shrinkSoon",
};

// ai.js order: bursts that reach an enemy, then other bursts, then the rest (stable).
static void order(const Pos& p, int* list, int k) {
  const Topo& tp = *p.topo;
  int score[MAXN + NOPENERS];
  for (int x = 0; x < k; x++) {
    int i = list[x], v = 0;
    if (i < p.N) {   // ai.js reads n[] past the board as undefined: openers score 0
      v = p.n[i] >= p.popAt - 1 ? 2 : 0;
      if (v) for (int q = 0; q < tp.count[i]; q++) { int c = tp.nb[i * 4 + q]; if (p.o[c] >= 0 && p.o[c] != p.turn) v += 2 + (p.n[c] >= p.popAt - 1 ? 2 : 0); }
    }
    score[x] = v;
  }
  constexpr int TOP = 2 + 4 * 4;   // a burst next to four ready enemies
  int at[TOP + 2] = {}, sorted[MAXN + NOPENERS];   // a stable counting sort, highest score first
  for (int x = 0; x < k; x++) at[TOP - score[x] + 1]++;
  for (int v = 1; v <= TOP + 1; v++) at[v] += at[v - 1];
  for (int x = 0; x < k; x++) sorted[at[TOP - score[x]]++] = list[x];
  std::copy(sorted, sorted + k, list);
}

// A trained network (net.js), in its steps: float32 weights and layer outputs, double sums.
struct Net {
  struct Layer { int in, out, act; vector<float> w, b; };   // act: 0 relu, 1 tanh, 2 linear (net.js ACT)
  vector<Layer> layers;
  mutable vector<float> a, y;
  double forward(const float* x) const {
    a.assign(x, x + layers[0].in);
    for (const Layer& L : layers) {
      y.resize(L.out);
      for (int o = 0; o < L.out; o++) {
        double s = L.b[o];
        for (int i = 0, k = o * L.in; i < L.in; i++, k++) s += (double)L.w[k] * a[i];
        y[o] = (float)(L.act == 0 ? (s > 0 ? s : 0) : L.act == 1 ? tanhSame(s) : s);
      }
      std::swap(a, y);
    }
    return a[0];
  }
};

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
static double nowMs() { return emscripten_get_now(); }
#else
static double nowMs() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
#endif

// search.js: alpha-beta, deepened a move at a time until the time (ms) or depth budget runs out.
// search.js keeps a table as five arrays; here each slot is one 16-byte entry, so a probe is one cache line.
struct Entry { uint32_t check; float value; int32_t move; int8_t depth; uint8_t flag; };
struct Table {
  uint32_t mask; vector<Entry> e;
  explicit Table(double mb = 16) {
    uint32_t size = 1u << std::max(10, (int)std::floor(std::log2(mb * 1048576 / 16)));
    mask = size - 1; e.assign(size, Entry{0, 0, 0, -1, 0});
  }
};
enum { EXACT = 1, LOWER = 2, UPPER = 3 };
static const double EPS = 1e-6;   // search.js: a null window's width
struct Search {
  const Rules& R; Table& T; int me; uint32_t salt; const Net* net; long nodes = 0;
  double deadline = INFINITY;   // out of time: `stopped`, and every call returns at once (search.js throws STOP)
  bool soft = false, stopped = false, reduce = true;
  int killers[256][2];   // by ply, -1 none (search.js's ctx.killers; plies stay far below 256)
  Search(const Rules& r, Table& t, int m, const Net* n = nullptr) : R(r), T(t), me(m), salt(imul(m + 1, 0x9e3779b1u)), net(n) {
    std::fill(&killers[0][0], &killers[0][0] + 512, -1);
  }
  double evaluateAt(const Pos& pos) {
    if (!net) return evaluate(pos, me);
    float x[NF];
    features(pos, me, x);
    return 0.9 * net->forward(x);
  }
  double leaf(const Pos& pos) { int r = result(pos, me); return r != 2 ? r : evaluateAt(pos); }
  double ab(const Pos& pos, int depth, double alpha, double beta, int ply) {
    if ((++nodes & 255) == 0 && !soft && deadline < INFINITY && nowMs() > deadline) { stopped = true; return 0; }
    int r = result(pos, me);
    if (r != 2) return r > 0 ? r - ply * 1e-3 : r < 0 ? r + ply * 1e-3 : 0;
    if (depth <= 0) return evaluateAt(pos);
    uint32_t h, check;
    hash(pos, h, check);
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
    int moves[MAXN + NOPENERS], k = genMoves(pos, R, moves);
    order(pos, moves, k);
    int* kill = killers[ply], first = 0;
    for (int m : {ttMove, kill[0], kill[1]}) {   // to the front in this order, the rest keeping theirs
      int* at = m >= 0 ? std::find(moves + first, moves + k, m) : moves + k;
      if (at != moves + k) std::rotate(moves + first, at, at + 1), first++;
    }
    bool max = turnOf(pos) == me;
    double a0 = alpha, b0 = beta, best = max ? -2 : 2;
    int bestMove = k ? moves[0] : 0;   // no move (a seat that can't place): search.js stores undefined, which its Int32Array makes 0
    for (int x = 0; x < k; x++) {
      Pos next;
      copy(next, pos);
      play(next, moves[x]);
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
// search.js search() options: temperature above 0 picks among the moves at random (softmax over their
// values), with `rnd` standing in for its one rand() call.
struct Opts { int maxDepth = 64; double ms = INFINITY, temperature = 0, rnd = 0; const Net* net = nullptr; bool reduce = true; };
struct Found { int move; double value; int depth; long nodes; };   // move -1: none to play
// search.js rootSearch: one pass over the root moves, values[x] for moves[x]. With `all` every value
// is exact; otherwise only the best is, the rest are bounds below it (null windows). False if it ran out of time.
static bool rootSearch(Search& S, const Pos& pos, const int* moves, int k, int depth, bool all, double* values) {
  double best = -3;
  for (int x = 0; x < k; x++) {
    Pos next;
    copy(next, pos);
    play(next, moves[x]);
    double v = S.ab(next, depth - 1, all ? -2 : best, all || best < -2 ? 2 : best + EPS, 1);
    if (!S.stopped && !all && best >= -2 && v > best) v = S.ab(next, depth - 1, best, 2, 1);
    if (S.stopped) return false;
    values[x] = v;
    if (v > best) best = v;
  }
  return true;
}
static Found search(const Pos& pos, const Rules& R, Table& T, const Opts& o) {
  double t0 = nowMs();
  Search S(R, T, turnOf(pos), o.net);
  S.deadline = t0 + o.ms; S.reduce = o.reduce;
  int moves[MAXN + NOPENERS], k = genMoves(pos, R, moves);
  if (!k) return {-1, S.leaf(pos), 0, 0};
  order(pos, moves, k);
  bool all = o.temperature > 0;
  Found done{moves[0], 0, 0, 0};
  int doneMoves[MAXN + NOPENERS], nv = 0;
  double doneValues[MAXN + NOPENERS], values[MAXN + NOPENERS];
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
    double top = *std::max_element(doneValues, doneValues + nv), w[MAXN + NOPENERS], sum = 0;
    for (int x = 0; x < nv; x++) sum += w[x] = std::exp((doneValues[x] - top) / o.temperature);
    double r = o.rnd * sum; int x = 0;
    while (x < nv - 1 && (r -= w[x]) > 0) x++;
    done.move = doneMoves[x];
  }
  return done;
}
static Found search(const Pos& pos, const Rules& R, Table& T, int maxDepth) { Opts o; o.maxDepth = maxDepth; return search(pos, R, T, o); }
// search.js valueAt (the browser's review): how good pos is for me, searched depth moves deep (or as deep as ms allows).
[[maybe_unused]] static double valueAt(const Pos& pos, int me, int depth, const Rules& R, Table& T, double ms, const Net* net) {
  Search S(R, T, me, net);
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

// A position as numbers (chainpop/engine.js pack(), the trace's lines):
//   size popAt P turn winner drops moves ring shrinkAt wrap bombs gold fort shrink swapped depth
//   then N times o n t, then P times moved out first firstAt turns skipped
// next() gives the next number; returns depth (the trace's search depth, unused by the browser).
template <class Next> static int readPos(Pos& p, Next next) {
  p = Pos{};
  p.size = next(); p.popAt = next(); p.P = next(); p.turn = next(); p.winner = next(); p.drops = next(); p.moves = next();
  p.ring = next(); p.shrinkAt = next(); p.wrap = next(); p.bombs = next(); p.gold = next(); p.fort = next(); p.shrink = next();
  p.swapped = next();
  int depth = next();
  finish(p);
  for (int i = 0; i < p.N; i++) { p.o[i] = next(); p.n[i] = next(); p.t[i] = next(); }
  for (int k = 0; k < p.P; k++) {
    p.moved[k] = next(); p.out[k] = next(); p.first[k] = next(); p.firstAt[k] = next(); p.turns[k] = next(); p.skipped[k] = next();
  }
  rehash(p);
  return depth;
}

#ifdef __EMSCRIPTEN__
// The browser's engine (chainpop/engine.js): positions come in as readPos numbers, tables and networks
// stay in the module between calls as handles.
static const Rules BROWSER = [] {   // ai.js's openers
  Rules R;
  for (int j = 0; j < NOPENERS; j++) R.on[j] = !strcmp(OPENERS[j].name, "swap") || !strcmp(OPENERS[j].name, "skip");
  return R;
}();
static Pos unpack(const int* a) { Pos p; int k = 0; readPos(p, [&] { return a[k++]; }); return p; }
extern "C" {
EMSCRIPTEN_KEEPALIVE Table* cp_table(double mb) { return new Table(mb); }
EMSCRIPTEN_KEEPALIVE void cp_free_table(Table* t) { delete t; }
// layers times (in, out, act), then each layer's weights and biases.
EMSCRIPTEN_KEEPALIVE Net* cp_net(int layers, const int* shape, const float* params) {
  Net* net = new Net();
  for (int l = 0; l < layers; l++) {
    Net::Layer L{shape[3 * l], shape[3 * l + 1], shape[3 * l + 2], {}, {}};
    L.w.assign(params, params + L.in * L.out); params += L.in * L.out;
    L.b.assign(params, params + L.out); params += L.out;
    net->layers.push_back(std::move(L));
  }
  return net;
}
EMSCRIPTEN_KEEPALIVE void cp_free_net(Net* n) { delete n; }
// out: move (-1 none), value, depth, nodes.
EMSCRIPTEN_KEEPALIVE void cp_search(const int* packed, Table* T, const Net* net, int maxDepth, double ms, double temperature, double rnd, int reduce, double* out) {
  Opts o; o.maxDepth = maxDepth; o.ms = ms; o.temperature = temperature; o.rnd = rnd; o.net = net; o.reduce = reduce;
  Found f = search(unpack(packed), BROWSER, *T, o);
  out[0] = f.move; out[1] = f.value; out[2] = f.depth; out[3] = f.nodes;
}
// One subtree of a search spread over several workers (parallel.js): pos searched depth moves deep
// for me in the window (alpha, beta), ply moves below the root. out: value, then the best move found
// there (-1 none). Returns the nodes searched, or -1 if it ran out of time.
EMSCRIPTEN_KEEPALIVE double cp_search_at(const int* packed, Table* T, const Net* net, int me, int depth, double alpha, double beta, int ply, int soft, double ms, int reduce, double* out) {
  Pos p = unpack(packed);
  Search S(BROWSER, *T, me, net);
  S.deadline = nowMs() + ms; S.soft = soft; S.reduce = reduce;
  double v = S.ab(p, depth, alpha, beta, ply);
  if (S.stopped) return -1;
  uint32_t h, check;
  hash(p, h, check);
  uint32_t slot = (h ^ S.salt) & T->mask;
  const Entry& E = T->e[slot];
  out[0] = v; out[1] = E.check == check && E.depth >= 0 ? E.move : -1;
  return S.nodes;
}
EMSCRIPTEN_KEEPALIVE double cp_value_at(const int* packed, int me, int depth, double ms, Table* T, const Net* net) {
  return valueAt(unpack(packed), me, depth, BROWSER, *T, ms, net);
}
}
#else
// A standard game as the lobby starts one (rules.js newGame with no options): empty board, random turn.
static Pos newGame(int P, int size, int popAt, std::mt19937_64& rng) {
  static const int AUTO[] = {0, 0, 6, 6, 7, 7, 8, 8, 8};
  Pos p{};
  p.size = size ? size : P <= 8 ? AUTO[P] : std::min(15, std::max(5, (int)std::ceil(std::sqrt(P * 8.0))));
  p.popAt = popAt; p.P = P; p.turn = (int)(rng() % P); p.winner = -1;
  finish(p);
  for (int i = 0; i < p.N; i++) p.o[i] = -1;
  for (int k = 0; k < P; k++) p.first[k] = -1;
  rehash(p);
  return p;
}

static Rules parseRules(const string& list) {
  Rules R;
  std::stringstream ss(list);
  for (string name; std::getline(ss, name, ',');) {
    if (name.empty() || name == "none") continue;
    int j = 0;
    while (j < NOPENERS && name != OPENERS[j].name) j++;
    if (j == NOPENERS) { fprintf(stderr, "unknown opener %s\n", name.c_str()); exit(2); }
    R.on[j] = true;
  }
  return R;
}

static int seats(int argc, char** argv) {
  int players = 2, games = 1000, depth = 4, size = 0, popAt = 4;
  unsigned threads = std::thread::hardware_concurrency();
  double explore = 0.02;
  uint64_t seed = std::random_device{}();
  string openers = "swap,skip";
  for (int i = 2; i + 1 < argc; i += 2) {
    string k = argv[i], v = argv[i + 1];
    if (k == "--players") players = std::stoi(v); else if (k == "--games") games = std::stoi(v);
    else if (k == "--depth") depth = std::stoi(v); else if (k == "--openers") openers = v;
    else if (k == "--explore") explore = std::stod(v); else if (k == "--threads") threads = std::stoi(v);
    else if (k == "--size") size = std::stoi(v); else if (k == "--popAt") popAt = std::stoi(v);
    else if (k == "--seed") seed = std::stoull(v);
    else { fprintf(stderr, "unknown flag %s\n", k.c_str()); return 2; }
  }
  const Rules R = parseRules(openers);
  std::atomic<int> next{0};
  std::mutex mu;
  vector<long> wins(players + 1, 0), used(NOPENERS, 0);
  long plies = 0, nodes = 0;
  auto t0 = std::chrono::steady_clock::now();
  auto worker = [&](unsigned id) {
    std::mt19937_64 rng(seed * 1000003 + id);
    std::uniform_real_distribution<double> U(0, 1);
    Table T(16);   // one per player, kept across games, like makeAgent's
    for (int g; (g = next++) < games;) {
      Pos pos = newGame(players, size, popAt, rng);
      int start = pos.turn, moves[MAXN + NOPENERS], ply = 0;
      long n = 0;
      vector<int> usedHere;
      for (; turnOf(pos) >= 0 && ply < 3000; ply++) {
        int k = genMoves(pos, R, moves), m;
        if (U(rng) < explore) m = moves[rng() % k];
        else { Found f = search(pos, R, T, depth); m = f.move; n += f.nodes; }
        if (m >= pos.N) usedHere.push_back(m - pos.N);
        play(pos, m);
      }
      int winner = -1;
      for (int s = 0; s < players; s++) if (result(pos, s) == 1) winner = s;
      int place = winner >= 0 ? (winner - start + players) % players : -1;
      std::lock_guard<std::mutex> lock(mu);
      wins[place >= 0 ? place : players]++;
      for (int u : usedHere) used[u]++;
      plies += ply; nodes += n;
      printf("G %d", place);
      for (int u : usedHere) printf(" %s", OPENERS[u].name);
      printf("\n");
      fflush(stdout);
    }
  };
  vector<std::thread> pool;
  for (unsigned i = 0; i < std::max(1u, threads); i++) pool.emplace_back(worker, i);
  for (auto& t : pool) t.join();
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  printf("%d games, %d players, depth %d, openers %s, %.0f s, %.0f positions/s\n", games, players, depth, openers.c_str(), secs, nodes / secs);
  auto pct = [&](long k) { double q = (double)k / games; return std::make_pair(100 * q, 196 * std::sqrt(q * (1 - q) / games)); };
  for (int k = 0; k < players; k++) { auto [a, e] = pct(wins[k]); printf("  moved %d: wins %.1f%% ± %.1f\n", k + 1, a, e); }
  if (wins[players]) printf("  nobody: %ld\n", wins[players]);
  for (int j = 0; j < NOPENERS; j++) if (used[j]) printf("  %s used %ld times\n", OPENERS[j].name, used[j]);
  return 0;
}

// For the test: positions in, what the engine makes of them out. Each input line is a position:
//   size popAt P turn winner drops moves ring shrinkAt wrap bombs gold fort shrink swapped depth
//   then N times o n t, then P times moved out first firstAt turns skipped
// Each output line: moves..., "|", hash a b, "|", evaluate for every seat, "|", features for every
// seat, "|", searched move and value.
static int trace() {
  const Rules R = parseRules("swap,skip");
  for (string line; std::getline(std::cin, line);) {
    if (line.empty()) continue;
    std::stringstream in(line);
    Pos p;
    int depth = readPos(p, [&] { int x; in >> x; return x; });
    int moves[MAXN + NOPENERS], k = genMoves(p, R, moves);
    for (int x = 0; x < k; x++) printf("%d ", moves[x]);
    uint32_t ha, hb;
    hash(p, ha, hb);
    printf("| %u %u |", ha, hb);
    for (int q = 0; q < p.P; q++) printf(" %.17g", evaluate(p, q));
    printf(" |");
    float x[NF];
    for (int q = 0; q < p.P; q++) { features(p, q, x); for (int j = 0; j < NF; j++) printf(" %.9g", x[j]); }
    if (turnOf(p) >= 0 && k) { Table T(16); Found fd = search(p, R, T, depth); printf(" | %d %.17g", fd.move, fd.value); }
    printf("\n");
  }
  return 0;
}

// ai.js training.newGame: mostly the usual set-up, sometimes another size, pop count, random starts
// or a few modifiers (rules.js MODS, in their order: walls, bombs, gold, fort, wrap, shrink).
static Pos trainingGame(std::mt19937_64& rng, int players) {
  std::uniform_real_distribution<double> U(0, 1);
  auto pick = [&](int n) { return (int)(rng() % n); };
  static const int COUNTS[] = {2, 2, 2, 2, 3, 3, 4, 4, 5, 6};
  int P = players ? players : COUNTS[pick(10)], size = 0, popAt = 4;
  if (U(rng) < 0.3) size = 4 + pick(6);
  if (U(rng) < 0.2) popAt = 3 + pick(3);
  bool randomStart = U(rng) < 0.15, mod[6];
  for (bool& m : mod) m = U(rng) < 0.08;
  Pos p = newGame(P, size, popAt, rng);
  auto scatter = [&](int t, int count, bool ring1) {
    vector<int> free;
    for (int i = 0; i < p.N; i++) if (!p.t[i] && (!ring1 || p.topo->ring[i] > 0 || p.size < 5)) free.push_back(i);
    std::shuffle(free.begin(), free.end(), rng);
    for (int k = 0; k < count && k < (int)free.size(); k++) p.t[free[k]] = t;
  };
  p.wrap = mod[4]; p.bombs = mod[1]; p.gold = mod[2]; p.fort = mod[3]; p.shrink = mod[5];
  finish(p);
  if (mod[0]) scatter(ROCK, std::max(2, (int)std::lround(p.N / 10.0)), false);
  if (mod[1]) scatter(BOMB, std::max(2, (int)std::lround(p.N / 18.0)), false);
  if (mod[2]) scatter(GOLD, 1, true);
  if (mod[5]) { p.moves = 0; p.ring = 0; p.shrinkAt = SHRINK_ROUNDS * P; }
  if (randomStart) {   // rules.js randomStarts: no two starts side by side
    vector<int> cells;
    for (int i = 0; i < p.N; i++) if (!p.t[i]) cells.push_back(i);
    for (int tries = 0; tries < 300; tries++) {
      std::shuffle(cells.begin(), cells.end(), rng);
      vector<int> chosen;
      vector<char> blocked(p.N, 0);
      for (int i : cells) {
        if (blocked[i]) continue;
        chosen.push_back(i);
        int r = i / p.size, c = i % p.size;
        blocked[i] = 1;
        if (r > 0) blocked[i - p.size] = 1;
        if (r < p.size - 1) blocked[i + p.size] = 1;
        if (c > 0) blocked[i - 1] = 1;
        if (c < p.size - 1) blocked[i + 1] = 1;
        if ((int)chosen.size() == P) break;
      }
      if ((int)chosen.size() < P) continue;
      for (int seat = 0; seat < P; seat++) {
        int cell = chosen[seat];
        p.o[cell] = seat; p.n[cell] = popAt - 1; p.moved[seat] = 1; p.first[seat] = cell; p.firstAt[seat] = ++p.drops;
      }
      break;
    }
  }
  rehash(p);
  return p;
}

// tools/selfplay.mjs in C++: the same rows (features, then "win" and "place" for that player) and the
// same <stamp>.json beside them, so tools/train.mjs reads both alike.
static int selfplay(int argc, char** argv) {
  int games = 1000, depth = 3, opening = 2, players = 0;
  unsigned threads = std::thread::hardware_concurrency();
  double explore = 0.05, sample = 0.25, minutes = 0;
  int every = 60;
  uint64_t seed = std::random_device{}();
  string out = "data/chainpop";
  for (int i = 2; i + 1 < argc; i += 2) {
    string k = argv[i], v = argv[i + 1];
    if (k == "--games") games = std::stoi(v); else if (k == "--depth") depth = std::stoi(v);
    else if (k == "--explore") explore = std::stod(v); else if (k == "--opening") opening = std::stoi(v);
    else if (k == "--sample") sample = std::stod(v); else if (k == "--threads") threads = std::stoi(v);
    else if (k == "--players") players = std::stoi(v); else if (k == "--out") out = v;
    else if (k == "--minutes") minutes = std::stod(v); else if (k == "--every") every = std::stoi(v);
    else if (k == "--seed") seed = std::stoull(v);
    else { fprintf(stderr, "unknown flag %s\n", k.c_str()); return 2; }
  }
  threads = std::max(1u, std::min<unsigned>(threads, games));
  const Rules R = parseRules("swap,skip");
  std::system(("mkdir -p '" + out + "'").c_str());
  char stamp[64];
  time_t now = time(nullptr);
  strftime(stamp, sizeof stamp, "%Y-%m-%dT%H-%M-%S-cpp", gmtime(&now));
  std::atomic<int> next{0};
  std::atomic<long> rows{0}, plies{0}, done{0};
  auto t0 = std::chrono::steady_clock::now();
  // The run's .json goes down first and is rewritten at every checkpoint (atomically), and each
  // thread appends its rows at least every `every` seconds: a run stopped any way keeps all but the
  // last checkpoint's worth, and train.mjs reads it as is.
  std::mutex metaMu;
  auto writeMeta = [&]() {
    std::lock_guard<std::mutex> lock(metaMu);
    string path = out + "/" + stamp + ".json", tmp = path + ".tmp";
    FILE* m = fopen(tmp.c_str(), "w");
    fprintf(m, "{\n \"game\": \"chainpop\",\n \"features\": \"%s\",\n \"columns\": [", FEATURES);
    for (int k = 0; k < NF; k++) fprintf(m, "\"%s\", ", FEATURE_NAMES[k]);
    fprintf(m, "\"win\", \"place\"],\n \"player\": \"heuristic@d%d (C++)\",\n \"explore\": %g,\n \"opening\": %d,\n \"sample\": %g,\n \"games\": %ld,\n \"rows\": %ld,\n \"files\": [",
      depth, explore, opening, sample, (long)done, (long)rows);
    for (unsigned i = 0; i < threads; i++) fprintf(m, "%s\"%s-%u.f32\"", i ? ", " : "", stamp, i);
    fprintf(m, "]\n}\n");
    fclose(m);
    rename(tmp.c_str(), path.c_str());
  };
  writeMeta();
  auto worker = [&](unsigned id) {
    std::mt19937_64 rng(seed * 1000003 + id);
    std::uniform_real_distribution<double> U(0, 1);
    Table T(16);
    auto saved = std::chrono::steady_clock::now();
    FILE* f = fopen((out + "/" + stamp + "-" + std::to_string(id) + ".f32").c_str(), "wb");
    vector<float> buf;
    for (int g; (g = next++) < games;) {
      if (minutes > 0 && std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() > minutes * 60) break;
      Pos pos = trainingGame(rng, players);
      int P = pos.P, outAt[MAXP], moves[MAXN + NOPENERS], ply = 0;
      std::fill(outAt, outAt + P, -1);
      vector<std::pair<int, vector<float>>> seen;
      for (; turnOf(pos) >= 0 && ply < 3000; ply++) {
        if (U(rng) < sample)
          for (int s = 0; s < P; s++) if (result(pos, s) == 2) { vector<float> x(NF); features(pos, s, x.data()); seen.emplace_back(s, std::move(x)); }
        int k = genMoves(pos, R, moves);
        int m = ply < opening || U(rng) < explore ? moves[rng() % k] : search(pos, R, T, depth).move;
        play(pos, m);
        for (int s = 0; s < P; s++) if (outAt[s] < 0 && result(pos, s) == -1) outAt[s] = ply;
      }
      int winner = -1;
      for (int s = 0; s < P; s++) if (result(pos, s) == 1) winner = s;
      // lib.mjs places(): the winner, then the last one knocked out … the first.
      vector<int> order(P), place(P);
      for (int s = 0; s < P; s++) order[s] = s;
      std::stable_sort(order.begin(), order.end(), [&](int a, int b) {
        if ((a == winner) != (b == winner)) return a == winner;
        double oa = outAt[a] < 0 ? INFINITY : outAt[a], ob = outAt[b] < 0 ? INFINITY : outAt[b];
        return oa > ob;
      });
      for (int k = 0; k < P; k++) place[order[k]] = k;
      for (auto& [s, x] : seen) {
        buf.insert(buf.end(), x.begin(), x.end());
        buf.push_back(winner == s ? 1 : winner < 0 ? 0 : -1);
        buf.push_back(P > 1 ? 1 - 2.0 * place[s] / (P - 1) : 0);
      }
      rows += seen.size(); plies += ply;
      if (buf.size() > (1 << 20) || std::chrono::steady_clock::now() - saved > std::chrono::seconds(every)) {
        fwrite(buf.data(), 4, buf.size(), f); fflush(f); buf.clear();
        saved = std::chrono::steady_clock::now();
        writeMeta();
      }
      long d = ++done;
      if (d % 200 == 0) {
        double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        fprintf(stderr, "%ld games, %ld rows, %.1f games/s\n", d, (long)rows, d / secs);
      }
    }
    fwrite(buf.data(), 4, buf.size(), f);
    fclose(f);
  };
  vector<std::thread> pool;
  for (unsigned i = 0; i < threads; i++) pool.emplace_back(worker, i);
  for (auto& t : pool) t.join();
  writeMeta();
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  fprintf(stderr, "done: %ld games, %ld rows, %.0f s\n", (long)done, (long)rows, secs);
  return 0;
}

int main(int argc, char** argv) {
  string cmd = argc > 1 ? argv[1] : "";
  if (cmd == "seats") return seats(argc, argv);
  if (cmd == "trace") return trace();
  if (cmd == "selfplay") return selfplay(argc, argv);
  fprintf(stderr, "usage: chainpop seats [flags] | chainpop trace < positions\n");
  return 2;
}
#endif
