// A small neural network that scores positions in place of a game's hand-written heuristic: a few
// fully connected layers over the game's `features(pos, me)`, ending in one tanh output from -1 (lost)
// to 1 (won). tools/train.mjs trains one from self-play games and writes it as JSON:
//   {features: "<the game's FEATURES>", layers: [{in, out, act: "relu"|"tanh"|"linear", w: [out*in], b: [out]}], ...}
// Plain loops over Float32Arrays: small enough to run hundreds of thousands of times a second.

const ACT = { relu: x => x > 0 ? x : 0, tanh: Math.tanh, linear: x => x };

export function loadNet(json) {
  const layers = json.layers.map(l => {
    if (l.w.length !== l.in * l.out || l.b.length !== l.out || !ACT[l.act]) throw new Error("bad layer");
    return { in: l.in, out: l.out, act: l.act, f: ACT[l.act], w: Float32Array.from(l.w), b: Float32Array.from(l.b), y: new Float32Array(l.out) };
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
