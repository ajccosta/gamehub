// The Settlers of Charlatan's computer player in C++: a line-for-line port of src/games/settlers/rules.js
// (the actions the search plays) and ai.js (moves, pruning, chance, hash, value, features), searched by
// engine.h. test/settlers-cpp.test.mjs checks that both give the same moves, positions after each move
// and each outcome, hashes, values and searched moves. Two builds:
//   - the browser's: tools/cpp/build.sh compiles it with Emscripten into src/games/settlers/engine.wasm.js
//     (exports.h, wrapped by src/ai/wasm.js), which the computer players and the review use;
//   - native, for the test:
//
//   g++ -std=c++17 -O3 -ffp-contract=off -o tools/cpp/settlers tools/cpp/settlers.cpp
//   tools/cpp/settlers trace < positions.txt
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include "engine.h"

// ---- rules.js's tables --------------------------------------------------------------------------
constexpr int NRES = 5, NDEV = 5, NH = 19, NV = 54, NE = 72, NPORTS = 9, MAXP = 4, DECK = 25;
enum { LUMBER, BRICK, WOOL, GRAIN, ORE };
enum { KNIGHT, ROADS, PLENTY, MONOPOLY, VP };   // DEV's keys, in order
enum { SETUP, ROLL, DISCARD, ROBBER, STEAL, MAIN, ROADING, DONE };   // ai.js PHASES
enum { ROAD, SETTLEMENT, CITY, DEVCARD };
static const int COST[4][NRES] = { {1, 1, 0, 0, 0}, {1, 1, 1, 1, 0}, {0, 0, 0, 2, 3}, {0, 0, 1, 1, 1} };
static const int MAXB[3] = {15, 5, 4};
constexpr int HAND_LIMIT = 7, ARMY_MIN = 3, ROAD_MIN = 5, AWARD_VP = 2;

// geometry(2): the hexes, their corners and edges, in rules.js's order.
struct Geo {
  int hexV[NH][6];
  int vHex[NV][3], vHexN[NV], vEdge[NV][3], vEdgeN[NV], vAdj[NV][3], vAdjN[NV];
  int eA[NE], eB[NE];
};
static const Geo GEO = [] {
  Geo g{};
  std::map<std::pair<long, long>, int> vAt;
  std::map<std::pair<int, int>, int> eAt;
  int nv = 0, ne = 0, nh = 0;
  auto round = [](double x) { return (long)std::floor(x + 0.5); };   // Math.round
  for (int r = -2; r <= 2; r++)
    for (int q = std::max(-2, -r - 2); q <= std::min(2, -r + 2); q++, nh++) {
      double x = std::sqrt(3.0) * (q + r / 2.0), y = 1.5 * r;
      for (int k = 0; k < 6; k++) {
        double a = M_PI / 180 * (60 * k - 90);
        auto key = std::make_pair(round((x + std::cos(a)) * 100), round((y + std::sin(a)) * 100));
        auto it = vAt.find(key);
        g.hexV[nh][k] = it != vAt.end() ? it->second : (vAt[key] = nv++);
      }
    }
  for (int i = 0; i < NH; i++)
    for (int k = 0; k < 6; k++) {
      int a = g.hexV[i][k], b = g.hexV[i][(k + 1) % 6];
      g.vHex[a][g.vHexN[a]++] = i;
      auto key = std::make_pair(std::min(a, b), std::max(a, b));
      if (eAt.count(key)) continue;
      eAt[key] = ne;
      g.eA[ne] = a; g.eB[ne] = b;
      g.vEdge[a][g.vEdgeN[a]++] = ne; g.vEdge[b][g.vEdgeN[b]++] = ne;
      g.vAdj[a][g.vAdjN[a]++] = b; g.vAdj[b][g.vAdjN[b]++] = a;
      ne++;
    }
  return g;
}();
static inline int other(int e, int v) { return GEO.eA[e] == v ? GEO.eB[e] : GEO.eA[e]; }

// What the board is and pays (ai.js board()): fixed for a game, so positions point at it.
struct Board {
  int8_t res[NH], num[NH], portE[NPORTS], portRes[NPORTS];   // res -1: desert; portRes -1: 3:1
  double hex[NH], corner[NV];
  void finish() {
    for (int h = 0; h < NH; h++) hex[h] = res[h] >= 0 && num[h] ? (6 - std::abs(7 - num[h])) / 36.0 : 0;
    for (int v = 0; v < NV; v++) { corner[v] = 0; for (int k = 0; k < GEO.vHexN[v]; k++) corner[v] += hex[GEO.vHex[v][k]]; }
  }
};

struct Player { uint8_t hand[NRES], knights, out, ndev; uint8_t devK[DECK]; int16_t devT[DECK]; };
struct Pos {
  const Board* B;
  int8_t P, me, turn, phase, winner, robber, target, back, free, devPlayed, army, longest;   // back -1: null
  int16_t turnNo, pendingM; int8_t pendingS;   // pendingM -1: nothing waiting on luck
  int8_t order[2 * MAXP], orderN, setupI, setupV;
  uint8_t bank[NRES], deck[DECK], deckN;
  int8_t town[NV], road[NE];   // town: -1, or seat * 2 + city
  uint8_t discard[MAXP], longestLen[MAXP];
  Player pl[MAXP];
};

// ---- What's where (rules.js) --------------------------------------------------------------------
static inline int handSize(const uint8_t* h) { return h[0] + h[1] + h[2] + h[3] + h[4]; }
static inline bool has(const uint8_t* h, const int* cost) { for (int r = 0; r < NRES; r++) if (h[r] < cost[r]) return false; return true; }
static inline int townSeat(const Pos& p, int v) { return p.town[v] < 0 ? -1 : p.town[v] >> 1; }
static inline bool isCity(const Pos& p, int v) { return p.town[v] >= 0 && (p.town[v] & 1); }
static int count(const Pos& p, int s, int kind) {
  int n = 0;
  if (kind == ROAD) { for (int e = 0; e < NE; e++) n += p.road[e] == s; return n; }
  for (int v = 0; v < NV; v++) n += townSeat(p, v) == s && isCity(p, v) == (kind == CITY);
  return n;
}
static bool ownsRoadAt(const Pos& p, int s, int v) {
  for (int k = 0; k < GEO.vEdgeN[v]; k++) if (p.road[GEO.vEdge[v][k]] == s) return true;
  return false;
}
static bool canSettle(const Pos& p, int s, int v) {
  if (p.town[v] >= 0) return false;
  for (int k = 0; k < GEO.vAdjN[v]; k++) if (p.town[GEO.vAdj[v][k]] >= 0) return false;
  return p.phase == SETUP || ownsRoadAt(p, s, v);
}
static bool canRoad(const Pos& p, int s, int e) {
  if (p.road[e] != -1) return false;
  if (p.phase == SETUP) return GEO.eA[e] == p.setupV || GEO.eB[e] == p.setupV;
  for (int v : {GEO.eA[e], GEO.eB[e]}) {
    if (p.town[v] >= 0) { if (townSeat(p, v) == s) return true; continue; }
    for (int k = 0; k < GEO.vEdgeN[v]; k++) { int f = GEO.vEdge[v][k]; if (f != e && p.road[f] == s) return true; }
  }
  return false;
}
static bool canCity(const Pos& p, int s, int v) { return townSeat(p, v) == s && !isCity(p, v); }
static bool anyRoad(const Pos& p, int s) { for (int e = 0; e < NE; e++) if (canRoad(p, s, e)) return true; return false; }
static int rate(const Pos& p, int s, int r) {
  int best = 4;
  for (int k = 0; k < NPORTS; k++) {
    int e = p.B->portE[k];
    if (townSeat(p, GEO.eA[e]) != s && townSeat(p, GEO.eB[e]) != s) continue;
    if (p.B->portRes[k] == r) best = std::min(best, 2);
    else if (p.B->portRes[k] < 0) best = std::min(best, 3);
  }
  return best;
}
// Longest single trail through a player's roads; another player's town breaks it.
static int walk(const Pos& p, int s, int v, uint64_t* used) {
  int m = 0;
  for (int k = 0; k < GEO.vEdgeN[v]; k++) {
    int e = GEO.vEdge[v][k];
    if (p.road[e] != s || (used[e >> 6] >> (e & 63) & 1)) continue;
    int w = other(e, v);
    used[e >> 6] |= 1ull << (e & 63);
    m = std::max(m, 1 + (p.town[w] >= 0 && townSeat(p, w) != s ? 0 : walk(p, s, w, used)));
    used[e >> 6] &= ~(1ull << (e & 63));
  }
  return m;
}
static int roadLength(const Pos& p, int s) {
  uint64_t used[2] = {0, 0};
  int best = 0;
  for (int v = 0; v < NV; v++) if (ownsRoadAt(p, s, v)) best = std::max(best, walk(p, s, v, used));
  return best;
}
static int publicVP(const Pos& p, int s) {
  int vp = 0;
  for (int v = 0; v < NV; v++) if (townSeat(p, v) == s) vp += isCity(p, v) ? 2 : 1;
  if (p.army == s) vp += AWARD_VP;
  if (p.longest == s) vp += AWARD_VP;
  return vp;
}
static int totalVP(const Pos& p, int s) {
  int vp = publicVP(p, s);
  for (int c = 0; c < p.pl[s].ndev; c++) vp += p.pl[s].devK[c] == VP;
  return vp;
}
// Players the robber on `hex` lets s steal from, in the order of its corners.
static int victims(const Pos& p, int s, int hex, int* out) {
  int n = 0, seen[MAXP], ns = 0;
  for (int k = 0; k < 6; k++) {
    int t = townSeat(p, GEO.hexV[hex][k]);
    if (t < 0 || t == s || std::find(seen, seen + ns, t) != seen + ns) continue;
    seen[ns++] = t;
  }
  for (int x = 0; x < ns; x++) if (handSize(p.pl[seen[x]].hand) > 0 && !p.pl[seen[x]].out) out[n++] = seen[x];
  return n;
}
static bool playable(const Pos& p, int s, int k) {
  if (k == VP || p.devPlayed || s != p.turn) return false;
  if (!(p.phase == MAIN || (k == KNIGHT && p.phase == ROLL))) return false;
  for (int c = 0; c < p.pl[s].ndev; c++) if (p.pl[s].devK[c] == k && p.pl[s].devT[c] < p.turnNo) return true;
  return false;
}
static int turnOf(const Pos& p) {
  if (p.winner != -1) return -1;
  if (p.phase == DISCARD) for (int s = 0; s < p.P; s++) if (p.discard[s]) return s;
  return p.turn;
}

// ---- The actions (rules.js ACTIONS), as the moves play them -------------------------------------
static inline void give(uint8_t* from, uint8_t* to, int r, int n) { from[r] -= n; to[r] += n; }
static void pay(Pos& p, int s, int kind) { for (int r = 0; r < NRES; r++) give(p.pl[s].hand, p.bank, r, COST[kind][r]); }
static void endTurn(Pos& p) {
  int live = 0;
  for (int s = 0; s < p.P; s++) live += !p.pl[s].out;
  if (!live) return;
  int t = p.turn;
  do t = (t + 1) % p.P; while (p.pl[t].out);
  p.turn = t; p.phase = ROLL; p.free = 0; p.back = -1; p.devPlayed = 0;
  std::fill(p.discard, p.discard + MAXP, 0);
  p.turnNo++;
}
static void nextSetup(Pos& p) {
  p.setupV = -1;
  do p.setupI++; while (p.setupI < p.orderN && p.pl[p.order[p.setupI]].out);
  if (p.setupI < p.orderN) { p.turn = p.order[p.setupI]; return; }
  p.phase = ROLL;
  p.turn = p.order[0];
  if (p.pl[p.turn].out) endTurn(p);
}
static void produce(Pos& p, int sum) {
  int gets[MAXP][NRES] = {};
  for (int h = 0; h < NH; h++) {
    if (p.B->num[h] != sum || h == p.robber) continue;
    for (int k = 0; k < 6; k++) { int v = GEO.hexV[h][k], t = townSeat(p, v); if (t >= 0 && !p.pl[t].out) gets[t][p.B->res[h]] += isCity(p, v) ? 2 : 1; }
  }
  // When the bank runs short of a resource, nobody gets it, unless only one player was due it.
  for (int r = 0; r < NRES; r++) {
    int due = 0, takers = 0;
    for (int s = 0; s < p.P; s++) { due += gets[s][r]; takers += gets[s][r] > 0; }
    if (due <= p.bank[r]) { for (int s = 0; s < p.P; s++) give(p.bank, p.pl[s].hand, r, gets[s][r]); }
    else if (takers == 1) { for (int s = 0; s < p.P; s++) if (gets[s][r]) give(p.bank, p.pl[s].hand, r, p.bank[r]); }
  }
}
static void afterRobber(Pos& p) { p.phase = p.back >= 0 ? p.back : MAIN; p.back = -1; }
// The steal's outcome is the resource taken (rules.js steal, its rng settled).
static void steal(Pos& p, int s, int from, int r) { if (handSize(p.pl[from].hand)) give(p.pl[from].hand, p.pl[s].hand, r, 1); }
static void awards(Pos& p) {
  int top = 0, knights[MAXP];
  for (int s = 0; s < p.P; s++) { knights[s] = p.pl[s].out ? 0 : p.pl[s].knights; top = std::max(top, knights[s]); }
  if (top >= ARMY_MIN && (p.army == -1 || knights[p.army] < top)) p.army = std::find(knights, knights + p.P, top) - knights;
  int best = 0;
  for (int s = 0; s < p.P; s++) { p.longestLen[s] = p.pl[s].out ? 0 : roadLength(p, s); best = std::max(best, (int)p.longestLen[s]); }
  if (p.longest != -1 && p.longestLen[p.longest] == best && best >= ROAD_MIN) return;
  int leaders = 0, leader = -1;
  for (int s = 0; s < p.P; s++) if (p.longestLen[s] == best) { leaders++; leader = s; }
  p.longest = best >= ROAD_MIN && leaders == 1 ? leader : -1;
}
static void settle(Pos& p) {
  awards(p);
  if (p.phase != SETUP && p.winner == -1 && totalVP(p, p.turn) >= p.target) { p.winner = p.turn; p.phase = DONE; }
}

// ---- Pruning helpers (ai.js) --------------------------------------------------------------------
static const int* const GOALS[4] = {COST[SETTLEMENT], COST[CITY], COST[DEVCARD], COST[ROAD]};
static bool useful(const uint8_t* hand, int giveR, int n, int get) {
  for (const int* c : GOALS) if (!has(hand, c) && c[get] > hand[get] && hand[giveR] - n >= c[giveR]) return true;
  return false;
}
constexpr int ROBBER_TRIES = 4;
static int robberHexes(const Pos& p, int s, int* out) {
  int vp[MAXP], list[NH], n = 0, vic[MAXP];
  double harm[NH];
  for (int q = 0; q < p.P; q++) vp[q] = publicVP(p, q);
  for (int h = 0; h < NH; h++) {
    if (h == p.robber) continue;
    double v = 0.001 * victims(p, s, h, vic);
    for (int k = 0; k < 6; k++) {
      int x = GEO.hexV[h][k], t = townSeat(p, x);
      if (t >= 0) v += (t == s ? -3 : 1 + (double)vp[t] / p.target) * (isCity(p, x) ? 2 : 1) * p.B->hex[h];
    }
    harm[h] = v; list[n++] = h;
  }
  std::stable_sort(list, list + n, [&](int a, int b) { return harm[a] > harm[b]; });
  n = std::min(n, ROBBER_TRIES);
  std::copy(list, list + n, out);
  return n;
}
// Ways to give up half your cards on a 7: keep what goes toward each purchase in turn (or nothing).
static int discards(const Pos& p, int s, uint8_t out[][NRES]) {
  static const int NONE[NRES] = {};
  const int* keeps[5] = {GOALS[0], GOALS[1], GOALS[2], GOALS[3], NONE};
  int n = p.discard[s], k = 0;
  for (const int* keep : keeps) {
    uint8_t left[NRES], g[NRES] = {};
    std::copy(p.pl[s].hand, p.pl[s].hand + NRES, left);
    for (int j = 0; j < n; j++) {
      int r = -1;
      for (int x = 0; x < NRES; x++) if (left[x] && (r < 0 || left[x] - keep[x] > left[r] - keep[r])) r = x;
      left[r]--; g[r]++;
    }
    bool seen = false;
    for (int y = 0; y < k; y++) if (!memcmp(out[y], g, NRES)) seen = true;
    if (!seen) memcpy(out[k++], g, NRES);
  }
  return k;
}

// ---- Moves (ai.js KINDS): a kind's slots start at its base, and it is tried in rank order ---------
enum Kind { K_PLACE, K_SETUPROAD, K_CITY, K_SETTLEMENT, K_KNIGHT, K_DEVROADS, K_PLENTY, K_MONOPOLY, K_BUY, K_ROAD, K_BANK, K_ROLL, K_ROBBER, K_STEAL, K_DISCARD, K_END, NKINDS };
static const int SLOTS[NKINDS] = {NV, NE, NV, NV, 1, 1, 25, 5, 1, NE, 25, 1, NH, 8, 8, 1};
static const int RANK[NKINDS] = {1, 1, 0, 1, 2, 2, 2, 2, 3, 4, 5, 6, 0, 0, 0, 7};
static const auto BASE = [] { std::array<int, NKINDS + 1> b{}; for (int k = 0; k < NKINDS; k++) b[k + 1] = b[k] + SLOTS[k]; return b; }();
constexpr int NMOVES = NV + NE + NV + NV + 1 + 1 + 25 + 5 + 1 + NE + 25 + 1 + NH + 8 + 8 + 1;
static const auto KIND_OF = [] { std::array<int8_t, NMOVES> k{}; for (int x = 0; x < NKINDS; x++) for (int i = 0; i < SLOTS[x]; i++) k[BASE[x] + i] = x; return k; }();
static bool afford(const Pos& p, int s, int kind) { return has(p.pl[s].hand, COST[kind]); }

// The slots of kind k playable now, in its list's order.
static int list(const Pos& p, int s, int k, int* out) {
  int n = 0;
  switch (k) {
    case K_PLACE: {
      if (p.phase != SETUP || p.setupV != -1) return 0;
      int all[NV], na = 0;
      for (int v = 0; v < NV; v++) if (canSettle(p, s, v)) { all[na++] = v; if (GEO.vHexN[v] > 1) out[n++] = v; }
      if (!n) { std::copy(all, all + na, out); n = na; }
      return n;
    }
    case K_SETUPROAD:
      if (p.phase == SETUP && p.setupV != -1) for (int e = 0; e < NE; e++) if (canRoad(p, s, e)) out[n++] = e;
      return n;
    case K_CITY:
      if (p.phase == MAIN && afford(p, s, CITY) && count(p, s, CITY) < MAXB[CITY]) for (int v = 0; v < NV; v++) if (canCity(p, s, v)) out[n++] = v;
      return n;
    case K_SETTLEMENT:
      if (p.phase == MAIN && afford(p, s, SETTLEMENT) && count(p, s, SETTLEMENT) < MAXB[SETTLEMENT]) for (int v = 0; v < NV; v++) if (canSettle(p, s, v)) out[n++] = v;
      return n;
    case K_KNIGHT: case K_DEVROADS:
      if (s == p.me && playable(p, s, k == K_KNIGHT ? KNIGHT : ROADS)) out[n++] = 0;
      return n;
    case K_PLENTY:
      if (s == p.me && playable(p, s, PLENTY))
        for (int i = 0; i < 25; i++) { int a = i / 5, b = i % 5; if (a <= b && p.bank[a] >= (a == b ? 2 : 1) && p.bank[b] >= 1) out[n++] = i; }
      return n;
    case K_MONOPOLY:
      if (s == p.me && playable(p, s, MONOPOLY))
        for (int r = 0; r < NRES; r++) for (int q = 0; q < p.P; q++) if (q != s && p.pl[q].hand[r]) { out[n++] = r; break; }
      return n;
    case K_BUY:
      if (p.phase == MAIN && p.deckN && afford(p, s, DEVCARD)) out[n++] = 0;
      return n;
    case K_ROAD:
      if ((p.phase == ROADING || (p.phase == MAIN && afford(p, s, ROAD))) && count(p, s, ROAD) < MAXB[ROAD])
        for (int e = 0; e < NE; e++) if (canRoad(p, s, e)) out[n++] = e;
      return n;
    case K_BANK: {
      if (p.phase != MAIN) return 0;
      const uint8_t* hand = p.pl[s].hand;
      for (int g = 0; g < NRES; g++) {
        int r = rate(p, s, g);
        if (hand[g] < r) continue;
        for (int t = 0; t < NRES; t++) if (t != g && p.bank[t] && useful(hand, g, r, t)) out[n++] = g * 5 + t;
      }
      return n;
    }
    case K_ROLL: if (p.phase == ROLL) out[n++] = 0; return n;
    case K_ROBBER: return p.phase == ROBBER ? robberHexes(p, s, out) : 0;
    case K_STEAL: return p.phase == STEAL ? victims(p, s, p.robber, out) : 0;
    case K_DISCARD: {
      if (p.phase != DISCARD) return 0;
      uint8_t d[5][NRES];
      int k2 = discards(p, s, d);
      for (int i = 0; i < k2; i++) out[n++] = i;
      return n;
    }
    case K_END: if (p.phase == MAIN) out[n++] = 0; return n;
  }
  return 0;
}

// ai.js moves() then order(): every kind's slots, stable-sorted by rank.
static int genMoves(const Pos& p, int* out) {
  if (p.pendingM >= 0 || p.winner != -1) return 0;
  int s = turnOf(p), n = 0, slots[NE];
  for (int rank = 0; rank <= 7; rank++)
    for (int k = 0; k < NKINDS; k++) {
      if (RANK[k] != rank) continue;
      int c = list(p, s, k, slots);
      for (int i = 0; i < c; i++) out[n++] = BASE[k] + slots[i];
    }
  return n;
}
// ai.js moves() in its own order (before order()), for the test.
static int rawMoves(const Pos& p, int* out) {
  if (p.pendingM >= 0 || p.winner != -1) return 0;
  int s = turnOf(p), n = 0, slots[NE];
  for (int k = 0; k < NKINDS; k++) { int c = list(p, s, k, slots); for (int i = 0; i < c; i++) out[n++] = BASE[k] + slots[i]; }
  return n;
}

// A move's action through the rules (ai.js run). `luck` settles its chance: the dice's total, the
// resource stolen, or the development card drawn (already on top of the deck).
static void run(Pos& q, int s, int m, int luck) {
  int k = KIND_OF[m], i = m - BASE[k];
  Player& me = q.pl[s];
  switch (k) {
    case K_PLACE:
      q.town[i] = s * 2; q.setupV = i;
      if (q.setupI >= q.orderN / 2)   // the second settlement pays one of each resource around it
        for (int x = 0; x < GEO.vHexN[i]; x++) { int r = q.B->res[GEO.vHex[i][x]]; if (r >= 0 && q.bank[r]) give(q.bank, me.hand, r, 1); }
      break;
    case K_SETUPROAD: q.road[i] = s; nextSetup(q); break;
    case K_CITY: case K_SETTLEMENT: case K_ROAD: {
      bool free = q.phase == ROADING;
      int kind = k == K_CITY ? CITY : k == K_SETTLEMENT ? SETTLEMENT : ROAD;
      if (!free) pay(q, s, kind);
      if (kind == ROAD) q.road[i] = s; else q.town[i] = s * 2 + (kind == CITY);
      if (free && (--q.free <= 0 || !anyRoad(q, s))) { q.free = 0; q.phase = MAIN; }
      break;
    }
    case K_KNIGHT: case K_DEVROADS: case K_PLENTY: case K_MONOPOLY: {
      int kind = k == K_KNIGHT ? KNIGHT : k == K_DEVROADS ? ROADS : k == K_PLENTY ? PLENTY : MONOPOLY, c = 0;
      while (!(me.devK[c] == kind && me.devT[c] < q.turnNo)) c++;
      if (kind == KNIGHT) { me.knights++; q.back = q.phase; q.phase = ROBBER; }
      else if (kind == ROADS) {
        q.free = std::min(2, MAXB[ROAD] - count(q, s, ROAD));
        if (q.free && anyRoad(q, s)) q.phase = ROADING; else q.free = 0;
      } else if (kind == PLENTY) { give(q.bank, me.hand, i / 5, 1); give(q.bank, me.hand, i % 5, 1); }
      else for (int o = 0; o < q.P; o++) if (o != s) give(q.pl[o].hand, me.hand, i, q.pl[o].hand[i]);
      std::copy(me.devK + c + 1, me.devK + me.ndev, me.devK + c);
      std::copy(me.devT + c + 1, me.devT + me.ndev, me.devT + c);
      me.ndev--;
      q.devPlayed = 1;
      break;
    }
    case K_BUY:
      pay(q, s, DEVCARD);
      me.devK[me.ndev] = q.deck[--q.deckN]; me.devT[me.ndev++] = q.turnNo;
      break;
    case K_BANK: { int g = i / 5, t = i % 5; give(me.hand, q.bank, g, rate(q, s, g)); give(q.bank, me.hand, t, 1); break; }
    case K_ROLL:
      if (luck == 7) {
        int any = 0;
        for (int o = 0; o < q.P; o++) { int n = handSize(q.pl[o].hand); q.discard[o] = !q.pl[o].out && n > HAND_LIMIT ? n / 2 : 0; any |= q.discard[o]; }
        q.back = MAIN;
        q.phase = any ? DISCARD : ROBBER;
      } else { produce(q, luck); q.phase = MAIN; }
      break;
    case K_ROBBER: {
      q.robber = i;
      int can[MAXP], n = victims(q, s, i, can);
      if (n == 1) steal(q, s, can[0], luck);
      if (n > 1) q.phase = STEAL; else afterRobber(q);
      break;
    }
    case K_STEAL: steal(q, s, i, luck); afterRobber(q); break;
    case K_DISCARD: {
      uint8_t d[5][NRES];
      discards(q, s, d);
      for (int r = 0; r < NRES; r++) give(me.hand, q.bank, r, d[i][r]);
      q.discard[s] = 0;
      bool left = false;
      for (int o = 0; o < q.P; o++) left |= q.discard[o] > 0;
      if (!left) q.phase = ROBBER;
      break;
    }
    case K_END: endTurn(q); break;
  }
  int phase = q.phase;
  settle(q);
  // Someone else winning on hidden points is news to me: it doesn't happen until it does.
  if (q.winner != -1 && q.winner != q.me && publicVP(q, q.winner) < q.target) { q.winner = -1; q.phase = phase; }
}

// Development cards `me` hasn't seen: the deck and everyone else's hands, by kind.
static int unseen(const Pos& p, int* pool) {
  std::fill(pool, pool + NDEV, 0);
  for (int c = 0; c < p.deckN; c++) pool[p.deck[c]]++;
  for (int s = 0; s < p.P; s++) if (s != p.me) for (int c = 0; c < p.pl[s].ndev; c++) pool[p.pl[s].devK[c]]++;
  return pool[0] + pool[1] + pool[2] + pool[3] + pool[4];
}

// The chance a move m by s waits on (ai.js KINDS chance): its outcomes' odds and what settles each
// (luck for run()); 0 if it has none.
constexpr int MAXCHANCE = 11;
static int chanceOf(const Pos& p, int s, int m, double* prob, int* luck) {
  int k = KIND_OF[m], i = m - BASE[k], n = 0;
  auto stealFrom = [&](int v) {
    const uint8_t* h = p.pl[v].hand;
    int size = handSize(h);
    for (int r = 0; r < NRES; r++) if (h[r]) { prob[n] = (double)h[r] / size; luck[n++] = r; }
  };
  if (k == K_ROLL) for (int sum = 2; sum <= 12; sum++) { prob[n] = (6 - std::abs(7 - sum)) / 36.0; luck[n++] = sum; }
  else if (k == K_ROBBER) { int can[MAXP]; if (victims(p, s, i, can) == 1) stealFrom(can[0]); }
  else if (k == K_STEAL) stealFrom(i);
  else if (k == K_BUY && s == p.me) {
    int pool[NDEV], total = unseen(p, pool);
    for (int c = 0; c < NDEV; c++) if (pool[c]) { prob[n] = (double)pool[c] / total; luck[n++] = c; }
  }
  return n;
}
// A card I draw is any I haven't seen: drawing one someone else holds swaps it with the deck's top card.
static void drawn(Pos& q, int card) {
  int top = q.deckN - 1;
  if (q.deck[top] == card) return;
  for (int j = top; j >= 0; j--) if (q.deck[j] == card) { q.deck[j] = q.deck[top]; q.deck[top] = card; return; }
  for (int s = 0; s < q.P; s++) {
    if (s == q.me) continue;
    Player& o = q.pl[s];
    for (int c = 0; c < o.ndev; c++) if (o.devK[c] == card) { o.devK[c] = q.deck[top]; q.deck[top] = card; return; }
  }
}

// ---- The value (ai.js standing / lead / evaluate / features) -------------------------------------
constexpr int NFEAT = 14;
static const double WEIGHTS[NFEAT] = {1, 6, 0.15, 1, 0.5, 0.08, 0.02, 0.03, 0.05, 0.3, 0.04, -0.3, 0.35, 0.15};
constexpr double SCALE = 3;
static void standing(const Pos& p, int s, double* f) {
  const Board& B = *p.B;
  const Player& q = p.pl[s];
  std::fill(f, f + NFEAT, 0.0);
  if (s == p.me) f[0] = totalVP(p, s);
  else {
    int pool[NDEV], total = unseen(p, pool);
    f[0] = publicVP(p, s) + (total ? (double)(q.ndev * pool[VP]) / total : 0);
  }
  uint8_t net[NV] = {}, next[NV] = {}, tiles[NH] = {};
  double made = 0;
  int kinds = 0, ntiles = 0;
  for (int v = 0; v < NV; v++) {
    if (townSeat(p, v) != s) continue;
    net[v] = 1;
    for (int x = 0; x < GEO.vHexN[v]; x++) {
      int h = GEO.vHex[v][x];
      if (B.res[h] < 0) continue;
      if (!tiles[h]) { tiles[h] = 1; ntiles++; }
      if (h == p.robber) continue;
      made += B.hex[h] * (isCity(p, v) ? 2 : 1);
      kinds |= 1 << B.res[h];
    }
  }
  f[1] = made;
  for (int r = 0; r < NRES; r++) f[2] += (kinds >> r) & 1;
  for (int e = 0; e < NE; e++) if (p.road[e] == s)
    for (int v : {GEO.eA[e], GEO.eB[e]}) if (p.town[v] < 0 || townSeat(p, v) == s) net[v] = 1;
  auto open = [&](int v) {
    if (p.town[v] >= 0) return false;
    for (int k = 0; k < GEO.vAdjN[v]; k++) if (p.town[GEO.vAdj[v][k]] >= 0) return false;
    return true;
  };
  for (int v = 0; v < NV; v++) {
    if (!net[v]) continue;
    if (open(v)) { f[3] += B.corner[v]; f[5]++; }
    for (int k = 0; k < GEO.vEdgeN[v]; k++) {
      int e = GEO.vEdge[v][k];
      if (p.road[e] != -1) continue;
      int w = other(e, v);
      if (!net[w] && !next[w]) { next[w] = 1; if (open(w)) f[4] += B.corner[w]; }
    }
  }
  f[6] = ntiles;
  f[7] = p.longestLen[s];
  f[8] = f[5] ? 0 : f[7];
  const uint8_t* h = q.hand;
  double toCity = (double)(std::max(2 - h[GRAIN], 0) + std::max(3 - h[ORE], 0)) / 5;
  double toTown = (double)(std::max(1 - h[LUMBER], 0) + std::max(1 - h[BRICK], 0) + std::max(1 - h[WOOL], 0) + std::max(1 - h[GRAIN], 0)) / 4;
  f[9] = (2 - toCity - toTown) / 2;
  f[10] = handSize(h);
  f[11] = f[10] > HAND_LIMIT ? 1 : 0;
  int devs = q.ndev;
  if (s == p.me) for (int c = 0; c < q.ndev; c++) devs -= q.devK[c] == VP;
  f[12] = devs;
  f[13] = q.knights;
}
static double score(const double* f) { double a = 0; for (int k = 0; k < NFEAT; k++) a = a + WEIGHTS[k] * f[k]; return a; }
static double lead(const Pos& p, int me) {
  double best = -INFINITY, f[NFEAT];
  for (int s = 0; s < p.P; s++) if (s != me && !p.pl[s].out) { standing(p, s, f); best = std::max(best, score(f)); }
  standing(p, me, f);
  return score(f) - best;
}
static double evaluate(const Pos& p, int me) {
  double d = lead(p, me);
  return d == INFINITY ? 0.9 : 0.95 * tanhSame(d / SCALE);
}
constexpr int NF = 2 * NFEAT + 3;
static void features(const Pos& p, int me, float* x) {
  double f[NFEAT], rival[NFEAT] = {}, best = -INFINITY;
  for (int s = 0; s < p.P; s++) {
    if (s == me || p.pl[s].out) continue;
    standing(p, s, f);
    double v = score(f);
    if (v > best) { best = v; std::copy(f, f + NFEAT, rival); }
  }
  standing(p, me, f);
  for (int k = 0; k < NFEAT; k++) { x[k] = (float)f[k]; x[NFEAT + k] = (float)rival[k]; }
  x[2 * NFEAT] = (float)(p.P / 4.0); x[2 * NFEAT + 1] = turnOf(p) == me ? 1 : 0; x[2 * NFEAT + 2] = (float)(p.target / 10.0);
}

// ---- Hashing (ai.js hash) -----------------------------------------------------------------------
static void hash(const Pos& p, uint32_t& ha, uint32_t& hb) {
  uint32_t a = 0x811c9dc5u, b = 0x9e3779b9u;
  auto mix = [&](int x) { a = imul(a ^ (uint32_t)x, 16777619u); b = imul(b ^ (uint32_t)(x + 0x7f4a7c15), 0x5bd1e995u); b ^= b >> 13; };
  for (int v = 0; v < NV; v++) mix(p.town[v] < 0 ? 0 : 2 + p.town[v]);
  for (int e = 0; e < NE; e++) mix(p.road[e] + 1);
  for (int s = 0; s < p.P; s++) {
    const Player& q = p.pl[s];
    for (int r = 0; r < NRES; r++) mix(q.hand[r]);
    mix(q.knights); mix(q.ndev);
    if (s == p.me) for (int c = 0; c < q.ndev; c++) mix(q.devK[c] * 2 + (q.devT[c] < p.turnNo ? 1 : 0));
    mix(q.out ? 1 : 0);
  }
  for (int s = 0; s < p.P; s++) mix(p.discard[s]);
  mix(p.robber); mix(p.phase); mix(p.turn); mix(p.setupV); mix(p.setupI);
  mix(p.free); mix(p.devPlayed ? 1 : 0); mix(p.deckN); mix(p.pendingM + 1);
  mix(p.army + 1); mix(p.longest + 1);
  ha = a; hb = b ^ (b >> 15);
}

// ---- The game as engine.h searches it -------------------------------------------------------------
struct Settlers {
  using Pos = ::Pos;
  static constexpr int MAXMOVES = NMOVES, MAXCHANCE = ::MAXCHANCE, NF = ::NF;
  struct Root;
  int moves(const Pos& p, int* out) const { return genMoves(p, out); }
  // ai.js play: a move whose outcome is luck waits for chance() to settle it.
  void play(Pos& q, const Pos& p, int m) const {
    q = p;
    int s = turnOf(q), luck[MAXCHANCE];
    double odds[MAXCHANCE];
    if (chanceOf(q, s, m, odds, luck)) { q.pendingM = m; q.pendingS = s; return; }
    run(q, s, m, 0);
  }
  int chances(const Pos& p, double* prob) const {
    if (p.pendingM < 0) return 0;
    int luck[MAXCHANCE];
    return chanceOf(p, p.pendingS, p.pendingM, prob, luck);
  }
  void outcome(Pos& q, const Pos& p, int x) const {
    double prob[MAXCHANCE];
    int luck[MAXCHANCE];
    chanceOf(p, p.pendingS, p.pendingM, prob, luck);
    q = p;
    q.pendingM = -1; q.pendingS = -1;
    if (KIND_OF[p.pendingM] == K_BUY) drawn(q, luck[x]);
    run(q, p.pendingS, p.pendingM, luck[x]);
  }
  int turn(const Pos& p) const { return turnOf(p); }
  int result(const Pos& p, int me) const {
    if (p.winner == me) return 1;
    if (p.winner != -1 || p.pl[me].out) return -1;
    return 2;
  }
  void hash(const Pos& p, uint32_t& a, uint32_t& b) const { ::hash(p, a, b); }
  double evaluate(const Pos& p, int me) const { return ::evaluate(p, me); }
  void features(const Pos& p, int me, float* x) const { ::features(p, me, x); }
};
static const Settlers GAME{};

// A position as numbers (settlers/engine.js pack(), the trace's lines):
//   P me turn phase winner robber target back free devPlayed army longest turnNo setupI setupV pendingM
//   pendingS deckN orderN, then 19 times res num, 9 times port edge and res, 54 towns, 72 roads, 5 bank,
//   deckN cards, orderN seats, P times discard and longestLen, then P times hand (5) knights out ndev
//   and ndev times card and turn bought.
template <class Next> static void readPos(Board& B, Pos& p, Next next) {
  p = Pos{};
  p.B = &B;
  p.P = next(); p.me = next(); p.turn = next(); p.phase = next(); p.winner = next(); p.robber = next(); p.target = next();
  p.back = next(); p.free = next(); p.devPlayed = next(); p.army = next(); p.longest = next(); p.turnNo = next();
  p.setupI = next(); p.setupV = next(); p.pendingM = next(); p.pendingS = next(); p.deckN = next(); p.orderN = next();
  for (int h = 0; h < NH; h++) { B.res[h] = next(); B.num[h] = next(); }
  for (int k = 0; k < NPORTS; k++) { B.portE[k] = next(); B.portRes[k] = next(); }
  B.finish();
  for (int v = 0; v < NV; v++) p.town[v] = next();
  for (int e = 0; e < NE; e++) p.road[e] = next();
  for (int r = 0; r < NRES; r++) p.bank[r] = next();
  for (int c = 0; c < p.deckN; c++) p.deck[c] = next();
  for (int k = 0; k < p.orderN; k++) p.order[k] = next();
  for (int s = 0; s < p.P; s++) { p.discard[s] = next(); p.longestLen[s] = next(); }
  for (int s = 0; s < p.P; s++) {
    Player& q = p.pl[s];
    for (int r = 0; r < NRES; r++) q.hand[r] = next();
    q.knights = next(); q.out = next(); q.ndev = next();
    for (int c = 0; c < q.ndev; c++) { q.devK[c] = next(); q.devT[c] = next(); }
  }
}
// The position again as those numbers, but for the board (the test compares them with pack()'s).
static void writePos(const Pos& p, std::string& o) {
  auto put = [&](int x) { o += std::to_string(x); o += ' '; };
  for (int x : {(int)p.P, (int)p.me, (int)p.turn, (int)p.phase, (int)p.winner, (int)p.robber, (int)p.target, (int)p.back, (int)p.free,
    (int)p.devPlayed, (int)p.army, (int)p.longest, (int)p.turnNo, (int)p.setupI, (int)p.setupV, (int)p.pendingM, (int)p.pendingS,
    (int)p.deckN, (int)p.orderN}) put(x);
  for (int v = 0; v < NV; v++) put(p.town[v]);
  for (int e = 0; e < NE; e++) put(p.road[e]);
  for (int r = 0; r < NRES; r++) put(p.bank[r]);
  for (int c = 0; c < p.deckN; c++) put(p.deck[c]);
  for (int k = 0; k < p.orderN; k++) put(p.order[k]);
  for (int s = 0; s < p.P; s++) { put(p.discard[s]); put(p.longestLen[s]); }
  for (int s = 0; s < p.P; s++) {
    const Player& q = p.pl[s];
    for (int r = 0; r < NRES; r++) put(q.hand[r]);
    put(q.knights); put(q.out); put(q.ndev);
    for (int c = 0; c < q.ndev; c++) { put(q.devK[c]); put(q.devT[c]); }
  }
}
// A position and the board it points at, read from those numbers.
struct Settlers::Root {
  Board board; Pos pos;
  explicit Root(const int* a) { int k = 0; readPos(board, pos, [&] { return a[k++]; }); }
  template <class Next> explicit Root(Next next) { readPos(board, pos, next); }
  Root(const Root&) = delete;
};

#ifdef __EMSCRIPTEN__
#include "exports.h"
#else
// For the test: positions in, what the engine makes of them out. Each input line is a search depth
// and a position (readPos). Each output line, split by "|": the moves (ai.moves' order), the moves as
// searched (ai.order's), hash a b, evaluate for every seat, features for every seat, then for each
// move the position after it (writePos, ";" between), then for a chance waiting here each outcome's
// odds and position, then the searched move and value.
static int trace() {
  for (std::string line; std::getline(std::cin, line);) {
    if (line.empty()) continue;
    std::stringstream in(line);
    auto next = [&] { int x; in >> x; return x; };
    int depth = next();
    Settlers::Root root(next);
    const Pos& p = root.pos;
    std::string o;
    int moves[NMOVES], k = rawMoves(p, moves);
    for (int x = 0; x < k; x++) o += std::to_string(moves[x]) + " ";
    o += "|";
    k = GAME.moves(p, moves);
    for (int x = 0; x < k; x++) o += " " + std::to_string(moves[x]);
    uint32_t ha, hb;
    hash(p, ha, hb);
    char buf[64];
    snprintf(buf, sizeof buf, " | %u %u |", ha, hb); o += buf;
    for (int q = 0; q < p.P; q++) { snprintf(buf, sizeof buf, " %.17g", evaluate(p, q)); o += buf; }
    o += " |";
    float x[NF];
    for (int q = 0; q < p.P; q++) { features(p, q, x); for (int j = 0; j < NF; j++) { snprintf(buf, sizeof buf, " %.9g", x[j]); o += buf; } }
    o += " | ";
    for (int y = 0; y < k; y++) { Pos q; GAME.play(q, p, moves[y]); writePos(q, o); o += "; "; }
    o += "| ";
    double prob[MAXCHANCE];
    int n = GAME.chances(p, prob);
    for (int y = 0; y < n; y++) { Pos q; GAME.outcome(q, p, y); snprintf(buf, sizeof buf, "%.17g ", prob[y]); o += buf; writePos(q, o); o += "; "; }
    if (turnOf(p) >= 0 && k && depth > 0) {
      Table T(16);
      Found f = search(GAME, p, T, depth);
      snprintf(buf, sizeof buf, "| %d %.17g", f.move, f.value); o += buf;
    }
    puts(o.c_str());
  }
  return 0;
}

int main(int argc, char** argv) {
  std::string cmd = argc > 1 ? argv[1] : "";
  if (cmd == "trace") return trace();
  fprintf(stderr, "usage: settlers trace < positions\n");
  return 2;
}
#endif
