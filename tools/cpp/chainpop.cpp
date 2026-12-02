// Cocó Wars' computer player in C++, for research runs that need many deep games (is the opening
// fair?). A line-for-line port of src/games/chainpop/ai.js (rules, heuristic) and src/ai/search.js
// (alpha-beta, iterative deepening, transposition table): test/chainpop-cpp.test.mjs checks that both
// give the same moves, hashes, scores and searched moves. The browser keeps the JavaScript.
//
//   g++ -O3 -march=native -pthread -o tools/cpp/chainpop tools/cpp/chainpop.cpp
//   tools/cpp/chainpop seats --openers swap --depth 7 --games 2000      who wins by turn order
//   tools/cpp/chainpop trace < positions.txt                           for the test
//
// seats flags: --players 2  --games 1000  --depth 4  --openers swap,skip (any of OPENERS below, or
// none)  --explore 0.02  --threads (every core)  --size / --popAt (default: the lobby's)  --seed.
// Each finished game prints "G <place in turn order of the winner, -1 nobody> <openers used>", so a
// run cut short still counts; a summary follows at the end.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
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

struct Topo { int16_t nb[MAXN * 4]; uint8_t count[MAXN], ring[MAXN]; };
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
  }
  return t;
}

struct Pos {
  int size, N, popAt, per, spent, P, turn, winner, drops, moves, ring, shrinkAt;
  bool wrap, bombs, gold, fort, shrink, swapped;
  int8_t o[MAXN]; int16_t n[MAXN]; uint8_t t[MAXN];
  uint8_t moved[MAXP], out[MAXP], skipped[MAXP];
  int16_t first[MAXP], firstAt[MAXP], turns[MAXP];
  const Topo* topo;
};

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

static bool settle(Pos& p) {
  int c[MAXP] = {};
  for (int i = 0; i < p.N; i++) if (p.o[i] >= 0) c[p.o[i]]++;
  int alive = 0, last = -1;
  for (int k = 0; k < p.P; k++) {
    if (!p.out[k] && p.moved[k] && c[k] == 0) p.out[k] = 1;
    if (!p.out[k]) { alive++; last = k; }
  }
  if (alive <= 1) { p.winner = alive ? last : -2; return true; }
  return false;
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
      for (int x = 0; x < p.N; x++) if (p.t[x] == GOLD) { if (p.o[x] == t && p.n[x] < p.popAt - 1) p.n[x]++; break; }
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
  // rules.js: once both first blobs are down, the first player may swap colours; the other then moves.
  { "swap", [](const Pos& p) { return p.P == 2 && !p.swapped && p.drops == 2 && p.moved[0] && p.moved[1] && p.turns[p.turn] == 1; },
    [](Pos& p) {
      for (int i = 0; i < p.N; i++) if (p.o[i] >= 0) p.o[i] = 1 - p.o[i];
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

static bool canPlay(const Pos& p, int i) {
  if (p.winner != -1 || p.out[p.turn] || p.t[i] == ROCK) return false;
  return p.moved[p.turn] ? p.o[i] == p.turn : p.o[i] == -1;
}
static int genMoves(const Pos& p, const Rules& R, int* out) {
  int k = 0;
  for (int i = 0; i < p.N; i++) if (canPlay(p, i)) out[k++] = i;
  if (p.winner == -1) for (int j = 0; j < NOPENERS; j++) if (R.on[j] && OPENERS[j].can(p)) out[k++] = p.N + j;
  return k;
}

static void land(Pos& p, int k, int seat, int per) {
  if (p.fort && p.o[k] >= 0 && p.o[k] != seat && p.n[k] >= std::max(2, p.popAt - 1)) { p.n[k] = std::max(1, p.n[k] - per); return; }
  p.n[k] += per;
  p.o[k] = seat;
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
  if (!p.moved[seat]) { p.o[i] = seat; p.n[i] = popAt - 1; p.moved[seat] = 1; p.first[seat] = i; p.firstAt[seat] = ++p.drops; } else p.n[i]++;
  p.turns[seat]++;
  const Topo& tp = *p.topo;
  int full[MAXN], hit[MAXN], nf, nh, boom[MAXN], area[9];
  uint32_t marks[MAXN] = {};
  for (int guard = 0, stamp = 1; guard < 2000; guard++, stamp++) {
    nf = 0;
    for (int j = 0; j < N; j++) if (p.n[j] >= popAt) full[nf++] = j;
    if (!nf) break;
    nh = 0;
    for (int f = 0; f < nf; f++) {
      int j = full[f];
      p.n[j] -= p.spent;
      if (p.n[j] == 0) p.o[j] = -1;
      for (int q = 0; q < tp.count[j]; q++) {
        int k = tp.nb[j * 4 + q];
        if (p.t[k] == ROCK) continue;
        land(p, k, seat, p.per);
        if (marks[k] != (uint32_t)stamp) { marks[k] = stamp; hit[nh++] = k; }
      }
    }
    if (p.bombs) {
      int nb = 0;
      for (int h = 0; h < nh; h++) if (p.t[hit[h]] == BOMB) boom[nb++] = hit[h];
      for (int x = 0; x < nb; x++) {
        p.t[boom[x]] = 0;
        int na = blast(p, boom[x], area);
        for (int a = 0; a < na; a++) land(p, area[a], seat, 1);
      }
    }
    if (settle(p)) break;
  }
  if (p.winner == -1 && p.shrink) {
    p.moves++;
    if (p.moves >= p.shrinkAt && p.size - 2 * (p.ring + 1) >= 2) {
      for (int j = 0; j < N; j++) if (tp.ring[j] == p.ring) { p.o[j] = -1; p.n[j] = 0; p.t[j] = ROCK; }
      p.ring++;
      int alive = 0;
      for (int k = 0; k < p.P; k++) if (!p.out[k]) alive++;
      p.shrinkAt = p.moves + SHRINK_ROUNDS * alive;
    }
  }
  settle(p);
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
  uint32_t a = 0x811c9dc5u ^ (uint32_t)p.turn, b = 0x9e3779b9u ^ (uint32_t)(p.turn * 31);
  for (int i = 0; i < p.N; i++) {
    uint32_t v = (uint32_t)(((p.o[i] + 1) | (p.n[i] << 5) | (p.t[i] << 13)) + i * 0x10000);
    a = imul(a ^ v, 16777619u);
    b = imul(b ^ v, 0x5bd1e995u); b ^= b >> 15;
  }
  for (int k = 0; k < p.P; k++) a = imul(a ^ (uint32_t)(p.moved[k] | p.out[k] << 1 | p.skipped[k] << 2 | std::min<int>(p.turns[k], 2) << 3), 16777619u);
  if (p.swapped) a = imul(a ^ 0x5a5au, 16777619u);
  ha = a; hb = b;
}

// The hand-written evaluation (ai.js stats/evaluate), in the same float32 steps.
constexpr int L = 10;
static void stats(const Pos& p, float s[][L]) {
  const Topo& tp = *p.topo;
  int playable = 0, popAt = p.popAt;
  for (int q = 0; q < p.P; q++) for (int k = 0; k < L; k++) s[q][k] = 0;
  for (int i = 0; i < p.N; i++) {
    if (p.t[i] != ROCK) playable++;
    int q = p.o[i];
    if (q < 0) continue;
    float* f = s[q];
    bool ready = p.n[i] >= popAt - 1, threat = false;
    int enemies = 0, links = 0;
    for (int j = 0; j < tp.count[i]; j++) {
      int k = tp.nb[i * 4 + j];
      if (p.t[k] == ROCK) continue;
      int ok = p.o[k];
      if (ok >= 0 && ok != q) { enemies++; if (p.n[k] >= popAt - 1) threat = true; }
      else if (ok == q && ready && p.n[k] >= popAt - 1) links++;
    }
    f[0] += 1; f[1] += p.n[i];
    if (ready) f[2] += 1;
    if (threat) f[3] += p.n[i]; else if (ready) f[4] += 1;
    if (ready) f[5] += enemies;
    f[6] += links;
    if (tp.count[i] < 4) f[7] += 1;
  }
  int m = std::max(1, playable), d = m * std::max(1, popAt - 1);
  for (int q = 0; q < p.P; q++) {
    float* f = s[q];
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
  return std::tanh(4 * v) * 0.9;
}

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
  vector<std::pair<int, int>> idx(k);
  for (int x = 0; x < k; x++) idx[x] = {score[x], list[x]};
  std::stable_sort(idx.begin(), idx.end(), [](auto& a, auto& b) { return a.first > b.first; });
  for (int x = 0; x < k; x++) list[x] = idx[x].second;
}

// search.js, without the clock: a depth budget only.
struct Table {
  uint32_t mask; vector<uint32_t> check; vector<float> value; vector<int8_t> depth; vector<uint8_t> flag; vector<int32_t> move;
  explicit Table(double mb = 16) {
    uint32_t size = 1u << std::max(10, (int)std::floor(std::log2(mb * 1048576 / 16)));
    mask = size - 1; check.assign(size, 0); value.assign(size, 0); depth.assign(size, -1); flag.assign(size, 0); move.assign(size, 0);
  }
};
enum { EXACT = 1, LOWER = 2, UPPER = 3 };
struct Search {
  const Rules& R; Table& T; int me; uint32_t salt; long nodes = 0;
  Search(const Rules& r, Table& t, int m) : R(r), T(t), me(m), salt(imul(m + 1, 0x9e3779b1u)) {}
  double ab(const Pos& pos, int depth, double alpha, double beta, int ply) {
    nodes++;
    int r = result(pos, me);
    if (r != 2) return r > 0 ? r - ply * 1e-3 : r < 0 ? r + ply * 1e-3 : 0;
    if (depth <= 0) return evaluate(pos, me);
    uint32_t h, check;
    hash(pos, h, check);
    uint32_t slot = (h ^ salt) & T.mask;
    int ttMove = -1;
    if (T.check[slot] == check && T.depth[slot] >= 0) {
      ttMove = T.move[slot];
      if (T.depth[slot] >= depth) {
        double v = T.value[slot]; int f = T.flag[slot];
        if (f == EXACT) return v;
        if (f == LOWER && v > alpha) alpha = v;
        else if (f == UPPER && v < beta) beta = v;
        if (alpha >= beta) return v;
      }
    }
    int moves[MAXN + NOPENERS], k = genMoves(pos, R, moves);
    order(pos, moves, k);
    if (ttMove >= 0) {
      int* at = std::find(moves, moves + k, ttMove);
      if (at != moves + k) std::rotate(moves, at, at + 1);
    }
    bool max = turnOf(pos) == me;
    double a0 = alpha, b0 = beta, best = max ? -2 : 2;
    int bestMove = moves[0];
    for (int x = 0; x < k; x++) {
      Pos next = pos;
      play(next, moves[x]);
      double v = ab(next, depth - 1, alpha, beta, ply + 1);
      if (max ? v > best : v < best) { best = v; bestMove = moves[x]; }
      if (max) { if (v > alpha) alpha = v; } else if (v < beta) beta = v;
      if (alpha >= beta) break;
    }
    T.check[slot] = check;
    T.value[slot] = (float)best;
    T.depth[slot] = (int8_t)std::min(127, depth);
    T.flag[slot] = best <= a0 ? UPPER : best >= b0 ? LOWER : EXACT;
    T.move[slot] = bestMove;
    return best;
  }
};
struct Found { int move; double value; int depth; long nodes; };
static Found search(const Pos& pos, const Rules& R, Table& T, int maxDepth) {
  Search S(R, T, turnOf(pos));
  int moves[MAXN + NOPENERS], k = genMoves(pos, R, moves);
  order(pos, moves, k);
  Found done{moves[0], 0, 0, 0};
  for (int depth = 1; depth <= maxDepth; depth++) {
    double best = -3; int bestMove = moves[0];
    for (int x = 0; x < k; x++) {
      Pos next = pos;
      play(next, moves[x]);
      double v = S.ab(next, depth - 1, best, 2, 1);
      if (v > best) { best = v; bestMove = moves[x]; }
    }
    done = {bestMove, best, depth, S.nodes};
    int* at = std::find(moves, moves + k, bestMove);
    std::rotate(moves, at, at + 1);
    if (std::fabs(best) > 0.95 || k == 1) break;
  }
  done.nodes = S.nodes;
  return done;
}

// A standard game as the lobby starts one (rules.js newGame with no options): empty board, random turn.
static Pos newGame(int P, int size, int popAt, std::mt19937_64& rng) {
  static const int AUTO[] = {0, 0, 6, 6, 7, 7, 8, 8, 8};
  Pos p{};
  p.size = size ? size : P <= 8 ? AUTO[P] : std::min(15, std::max(5, (int)std::ceil(std::sqrt(P * 8.0))));
  p.popAt = popAt; p.P = P; p.turn = (int)(rng() % P); p.winner = -1;
  finish(p);
  for (int i = 0; i < p.N; i++) p.o[i] = -1;
  for (int k = 0; k < P; k++) p.first[k] = -1;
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
// Each output line: moves..., "|", hash a b, "|", evaluate for every seat, "|", searched move and value.
static int trace() {
  const Rules R = parseRules("swap,skip");
  for (string line; std::getline(std::cin, line);) {
    if (line.empty()) continue;
    std::stringstream in(line);
    Pos p{};
    int w, b, g, f, s, sw, depth;
    in >> p.size >> p.popAt >> p.P >> p.turn >> p.winner >> p.drops >> p.moves >> p.ring >> p.shrinkAt >> w >> b >> g >> f >> s >> sw >> depth;
    p.wrap = w; p.bombs = b; p.gold = g; p.fort = f; p.shrink = s; p.swapped = sw;
    finish(p);
    for (int i = 0; i < p.N; i++) { int o, n, t; in >> o >> n >> t; p.o[i] = o; p.n[i] = n; p.t[i] = t; }
    for (int k = 0; k < p.P; k++) { int a[6]; for (int& x : a) in >> x; p.moved[k] = a[0]; p.out[k] = a[1]; p.first[k] = a[2]; p.firstAt[k] = a[3]; p.turns[k] = a[4]; p.skipped[k] = a[5]; }
    int moves[MAXN + NOPENERS], k = genMoves(p, R, moves);
    for (int x = 0; x < k; x++) printf("%d ", moves[x]);
    uint32_t ha, hb;
    hash(p, ha, hb);
    printf("| %u %u |", ha, hb);
    for (int q = 0; q < p.P; q++) printf(" %.17g", evaluate(p, q));
    if (turnOf(p) >= 0 && k) { Table T(16); Found fd = search(p, R, T, depth); printf(" | %d %.17g", fd.move, fd.value); }
    printf("\n");
  }
  return 0;
}

int main(int argc, char** argv) {
  string cmd = argc > 1 ? argv[1] : "";
  if (cmd == "seats") return seats(argc, argv);
  if (cmd == "trace") return trace();
  fprintf(stderr, "usage: chainpop seats [flags] | chainpop trace < positions\n");
  return 2;
}
