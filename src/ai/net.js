// A small neural network that scores positions in place of a game's hand-written heuristic: a few
// fully connected layers over the game's `features(pos, me)`, ending in one tanh output from -1 (lost)
// to 1 (won). tools/train.mjs trains one from self-play games and writes it as JSON:
//   {features: "<the game's FEATURES>", layers: [{in, out, act: "relu"|"tanh"|"linear", w: [out*in], b: [out]}], ...}
// Plain loops over Float32Arrays: small enough to run hundreds of thousands of times a second.

// tanh made of + - * / only, which IEEE 754 rounds the same in every language: Math.tanh and C's tanh
// differ in the last bit, which is enough for the C++ engine to break a tie between two moves the other
// way. Both engines use this one (chainpop.cpp has the same steps). e^2a = (e^t)^256 with t = a/128,
// e^t - 1 from its series, then squared up 8 times as (1 + m)^2 - 1 = m (2 + m).
const SERIES = [];
for (let k = 1, c = 1; k <= 9; k++) SERIES.push(c /= k);   // 1/k!
export function tanh(x) {
  const a = x < 0 ? -x : x;
  if (!(a <= 20)) return a > 20 ? (x < 0 ? -1 : 1) : x;   // tanh(20) is 1 in doubles; NaN stays NaN
  const t = a / 128;
  let m = SERIES[8];
  for (let k = 7; k >= 0; k--) m = m * t + SERIES[k];
  m *= t;
  for (let k = 0; k < 8; k++) m = m * (2 + m);
  const r = m / (m + 2);
  return x < 0 ? -r : r;
}

const ACT = { relu: x => x > 0 ? x : 0, tanh, linear: x => x };

// Float32 numbers below this are subnormal: weight decay leaves many weights there, and x86 works them
// out tens of times slower. They are zero to the net's output, so they load as 0 (engine.h's Net does too).
const MIN_NORMAL = 1.1754943508222875e-38;
const params = a => Float32Array.from(a, v => Math.abs(Math.fround(v)) < MIN_NORMAL ? 0 : v);

export function loadNet(json) {
  const layers = json.layers.map(l => {
    if (l.w.length !== l.in * l.out || l.b.length !== l.out || !ACT[l.act]) throw new Error("bad layer");
    return { in: l.in, out: l.out, act: l.act, f: ACT[l.act], w: params(l.w), b: params(l.b), y: new Float32Array(l.out) };
  });
  return { ...json, layers };
}

export function forward(net, x) {
  let a = x;
  for (const L of net.layers) {
    const { w, b, y, f } = L, n = L.in;
    for (let o = 0; o < L.out; o++) {
      let s = b[o];
      for (let i = 0, k = o * n; i < n; i++, k++) s += w[k] * a[i];
      y[o] = f(s);
    }
    a = y;
  }
  return a[0];
}

// An `evaluate(pos, me)` for the search engine, from a game's ai hook and a loaded network. Kept a
// little short of ±1 so only a game actually won or lost reads as certain.
export function netEvaluator(ai, net) {
  if (net.features !== ai.FEATURES) throw new Error(`network was trained on ${net.features}, the game now gives ${ai.FEATURES}`);
  return (pos, me) => 0.9 * forward(net, ai.features(pos, me));
}
