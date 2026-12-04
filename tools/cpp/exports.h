// The browser's engine (src/ai/wasm.js wraps it): what a game's .cpp built with Emscripten exports, after
// defining `GAME`, its game object (engine.h), whose class has a Root: a position read from the numbers
// the game's engine.js pack() gives, holding all it points to. Tables and networks stay in the module
// between calls as handles.
#pragma once
#include <memory>
#include <type_traits>
#include "engine.h"

using GameT = std::remove_cv_t<decltype(GAME)>;

extern "C" {
EMSCRIPTEN_KEEPALIVE Table* engine_table(double mb) { return new Table(mb); }
EMSCRIPTEN_KEEPALIVE void engine_free_table(Table* t) { delete t; }
// net.js loadNet: subnormal weights (weight decay leaves many) are zero, and tens of times slower on x86.
static float normal(float v) { return std::fpclassify(v) == FP_SUBNORMAL ? 0.0f : v; }
// layers times (in, out, act), then each layer's weights and biases.
EMSCRIPTEN_KEEPALIVE Net* engine_net(int layers, const int* shape, const float* params) {
  Net* net = new Net();
  for (int l = 0; l < layers; l++) {
    Net::Layer L{shape[3 * l], shape[3 * l + 1], shape[3 * l + 2], {}, {}};
    L.w.resize(L.in * L.out);
    for (int o = 0; o < L.out; o++) for (int i = 0; i < L.in; i++) L.w[i * L.out + o] = normal(params[o * L.in + i]);
    params += L.in * L.out;
    for (int o = 0; o < L.out; o++) L.b.push_back(normal(params[o]));
    params += L.out;
    net->layers.push_back(std::move(L));
  }
  return net;
}
EMSCRIPTEN_KEEPALIVE void engine_free_net(Net* n) { delete n; }
// out: move (-1 none), value, depth, nodes. nodes < 0: no node budget.
EMSCRIPTEN_KEEPALIVE void engine_search(const int* packed, Table* T, const Net* net, int maxDepth, double ms, double nodes, double temperature, double rnd, int reduce, double* out) {
  Opts o; o.maxDepth = maxDepth; o.ms = ms; o.temperature = temperature; o.rnd = rnd; o.net = net; o.reduce = reduce;
  if (nodes >= 0) o.nodes = (long)nodes;
  const auto root = std::make_unique<GameT::Root>(packed);
  Found f = search(GAME, root->pos, *T, o);
  out[0] = f.move; out[1] = f.value; out[2] = f.depth; out[3] = f.nodes;
}
// One subtree of a search spread over several workers (parallel.js): pos searched depth moves deep
// for me in the window (alpha, beta), ply moves below the root. out: value, then the best move found
// there (-1 none). Returns the nodes searched, or -1 if it ran out of time.
EMSCRIPTEN_KEEPALIVE double engine_search_at(const int* packed, Table* T, const Net* net, int me, int depth, double alpha, double beta, int ply, int soft, double ms, int reduce, double* out) {
  const auto root = std::make_unique<GameT::Root>(packed);
  const auto& p = root->pos;
  Search<GameT> S(GAME, *T, me, net);
  S.deadline = nowMs() + ms; S.soft = soft; S.reduce = reduce;
  double v = S.ab(p, depth, alpha, beta, ply);
  if (S.stopped) return -1;
  uint32_t h, check;
  GAME.hash(p, h, check);
  const Entry& E = T->e[(h ^ S.salt) & T->mask];
  out[0] = v; out[1] = E.check == check && E.depth >= 0 ? E.move : -1;
  return S.nodes;
}
EMSCRIPTEN_KEEPALIVE double engine_value_at(const int* packed, int me, int depth, double ms, Table* T, const Net* net) {
  const auto root = std::make_unique<GameT::Root>(packed);
  return valueAt(GAME, root->pos, me, depth, *T, ms, net);
}
}
