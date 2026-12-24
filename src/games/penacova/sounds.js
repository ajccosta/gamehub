// Penacova's sounds, one entry per mark the rules leave in `fx` (its `k`), made with the hub's kit
// (src/sound.js) and heard by the view as the match moves (../noisy.js). `make` also gets the mark's speed.
//
// A late move has the match run again and can shift a mark by a step or two. A hit is known by its number
// in the rally, so it stays the same one; the others wait (`gap`, ms) longer than a mark stays news.
const FRESH = 200, GAP = 250;
const marks = (k, id = e => `${e.at}:${e.seat ?? ""}`) => s =>
  s.fx.filter(e => e.k === k && e.at <= s.t && s.t - e.at < FRESH).map(e => [id(e), e.v]);
const stroke = e => e.n;

const swish = ({ noise }) => noise({ len: .14, f: [[0, 700], [.6, 2600], [1, 900]], q: 1.2, gain: .05, attack: .03 });
const pock = (f, gain) => ({ tone, noise }) => {
  tone({ len: .07, type: "triangle", f: [[0, f], [1, f * .55]], gain, attack: .001 });
  noise({ len: .03, filter: "highpass", f: 2200, gain: gain * .6, attack: .001 });
};

export const SOUNDS = {
  swing: { make: swish, each: marks("swing"), gap: GAP },
  hit: { make: (kit, v) => pock(420 + v * .15, .16)(kit), each: marks("hit", stroke) },
  smash: { make: kit => { pock(820, .24)(kit); kit.noise({ len: .16, filter: "bandpass", f: [[0, 3200], [1, 700]], gain: .12, attack: .001 }); }, each: marks("smash", stroke) },
  net: { make: ({ noise }) => noise({ len: .18, filter: "lowpass", f: [[0, 900], [1, 200]], gain: .16, attack: .004 }), each: marks("net"), gap: GAP },
  cord: { make: ({ noise, tone }) => { noise({ len: .1, filter: "lowpass", f: 700, gain: .1 }); tone({ len: .12, f: 240, type: "triangle", gain: .08 }); }, each: marks("cord"), gap: GAP },
  wall: { make: ({ tone }) => tone({ len: .09, f: [[0, 190], [1, 90]], type: "triangle", gain: .16, attack: .001 }), each: marks("wall"), gap: GAP },
  point: { make: ({ tone }) => { tone({ len: .3, f: 784, gain: .1 }); tone({ at: .1, len: .4, f: 1047, gain: .1 }); }, each: marks("point"), gap: GAP },
};
