// Parque das Nações' sounds, one entry each, made with the hub's kit (src/sound.js).
export const SOUNDS = {
  tick({ tone }) { tone({ len: .12, type: "square", f: 440, gain: .08 }); },
  go({ tone }) { tone({ len: .4, type: "square", f: 880, gain: .09 }); },
  // Doors locked: two chirps.
  park({ tone }) { for (const [at, f] of [[0, 1180], [.1, 1570]]) tone({ at, len: .11, type: "triangle", f, gain: .3, attack: .002 }); },
  bump({ tone, noise }) {
    noise({ len: .22, filter: "lowpass", f: [[0, 1800], [1, 200]], gain: .8, attack: .001 });
    tone({ len: .2, f: [[0, 170], [1, 55]], gain: .7, attack: .002 });
  },
  // A driver with nowhere to go.
  away({ tone }) { for (const at of [0, .28]) for (const f of [349, 440]) tone({ at, len: .22, type: "sawtooth", f, gain: .08, attack: .01 }); },
  floor({ tone }) { [523, 659, 784, 1047].forEach((f, i) => tone({ at: i * .09, len: .25, type: "triangle", f, gain: .25 })); },
  end({ tone }) { for (const [at, len] of [[0, .16], [.22, .6]]) for (const f of [2050, 2110]) tone({ at, len, f, gain: .12, attack: .01 }); },
};
