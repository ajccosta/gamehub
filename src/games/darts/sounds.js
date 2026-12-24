// Darts' sounds, one entry each, made with the hub's kit (src/sound.js).
export const SOUNDS = {
  // Through the air.
  throw({ noise }) { noise({ len: .16, filter: "bandpass", f: 1400, q: .8, gain: .12, attack: .04 }); },
  // Into the sisal: short, dull, with the point's tick.
  stick({ tone, noise }) {
    tone({ len: .1, f: [[0, 210], [1, 80]], gain: .55, attack: .001 });
    noise({ len: .05, filter: "lowpass", f: 1300, gain: .45, attack: .001 });
    noise({ len: .015, filter: "highpass", f: 3000, gain: .2, attack: .001 });
  },
  // Off the wall and down on the floorboards.
  drop({ tone, noise }) {
    noise({ len: .03, f: 2200, gain: .3, attack: .001 });
    for (const [at, gain] of [[.34, .25], [.45, .12]]) tone({ at, len: .05, type: "triangle", f: [[0, 900], [1, 500]], gain, attack: .001 });
  },
  bust({ tone }) { tone({ len: .3, type: "triangle", f: [[0, 220], [1, 120]], gain: .3, attack: .01 }); },
  won({ tone }) { [523, 659, 784].forEach((f, i) => tone({ at: i * .09, len: .22, type: "triangle", f, gain: .25, attack: .01 })); },
};
