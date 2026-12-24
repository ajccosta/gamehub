// Penacova's sounds, one entry per mark the rules leave in `fx` (its `k`), made with the hub's kit
// (src/sound.js); `make` also gets the mark.
const swish = ({ noise }) => noise({ len: .14, f: [[0, 700], [.6, 2600], [1, 900]], q: 1.2, gain: .05, attack: .03 });
const pock = (f, gain) => ({ tone, noise }) => {
  tone({ len: .07, type: "triangle", f: [[0, f], [1, f * .55]], gain, attack: .001 });
  noise({ len: .03, filter: "highpass", f: 2200, gain: gain * .6, attack: .001 });
};

export const SOUNDS = {
  swing: { make: swish },
  hit: { make: (kit, e) => pock(420 + e.v * .15, .16)(kit) },
  smash: { make: kit => { pock(820, .24)(kit); kit.noise({ len: .16, filter: "bandpass", f: [[0, 3200], [1, 700]], gain: .12, attack: .001 }); } },
  net: { make: ({ noise }) => noise({ len: .18, filter: "lowpass", f: [[0, 900], [1, 200]], gain: .16, attack: .004 }) },
  cord: { make: ({ noise, tone }) => { noise({ len: .1, filter: "lowpass", f: 700, gain: .1 }); tone({ len: .12, f: 240, type: "triangle", gain: .08 }); } },
  wall: { make: ({ tone }) => tone({ len: .09, f: [[0, 190], [1, 90]], type: "triangle", gain: .16, attack: .001 }) },
  point: { make: ({ tone }) => { tone({ len: .3, f: 784, gain: .1 }); tone({ at: .1, len: .4, f: 1047, gain: .1 }); } },
};
