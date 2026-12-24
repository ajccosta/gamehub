// Portals' sounds, one entry per moment the rules report (their `fx`), made with the hub's kit
// (src/sound.js). Each is given the moment too: a portal's two ends sound a fifth apart.
const PITCH = [330, 494];
export const SOUNDS = {
  open({ tone, noise }, { slot }) {
    const f = PITCH[slot] || PITCH[0];
    noise({ len: .12, filter: "bandpass", f: [[0, 3200], [1, 900]], q: 2, gain: .25, attack: .002 });
    tone({ len: .3, type: "triangle", f: [[0, f * 2], [.35, f], [1, f * 1.02]], gain: .28 });
  },
  // A shot that found no white panel.
  fizzle({ noise, tone }) {
    noise({ len: .16, filter: "highpass", f: 2600, gain: .14, attack: .002 });
    tone({ len: .14, type: "square", f: [[0, 240], [1, 120]], gain: .06 });
  },
  close({ tone }) { tone({ len: .35, type: "triangle", f: [[0, 520], [1, 110]], gain: .22 }); },
  jump({ tone }) { tone({ len: .13, f: [[0, 210], [1, 400]], gain: .16 }); },
  transit({ noise, tone }) {
    noise({ len: .28, filter: "bandpass", f: [[0, 500], [.5, 2400], [1, 700]], q: 1.5, gain: .3, attack: .02 });
    tone({ len: .25, f: [[0, 180], [.5, 420], [1, 240]], gain: .16, attack: .02 });
  },
  bounce({ tone }) { tone({ len: .28, f: [[0, 140], [.3, 420], [1, 300]], gain: .3 }); },
  // Thrown by a plate.
  pad({ tone, noise }) {
    tone({ len: .3, type: "triangle", f: [[0, 150], [.25, 620], [1, 480]], gain: .3, attack: .003 });
    noise({ len: .1, filter: "lowpass", f: 1400, gain: .3, attack: .001 });
  },
  grab({ tone }) { for (const [at, f] of [[0, 520], [.07, 700]]) tone({ at, len: .09, type: "triangle", f, gain: .2 }); },
  drop({ tone, noise }) {
    tone({ len: .14, f: [[0, 190], [1, 80]], gain: .4, attack: .002 });
    noise({ len: .06, filter: "lowpass", f: 900, gain: .3, attack: .001 });
  },
  dissolve({ noise, tone }) {
    noise({ len: .45, filter: "highpass", f: [[0, 1200], [1, 6000]], gain: .16, attack: .01 });
    tone({ len: .4, type: "triangle", f: [[0, 900], [1, 1800]], gain: .1 });
  },
  goo({ noise, tone }) {
    noise({ len: .4, filter: "lowpass", f: [[0, 1400], [1, 200]], gain: .5, attack: .005 });
    tone({ at: .05, len: .3, f: [[0, 260], [.4, 120], [1, 170]], gain: .25 });
  },
  on({ tone }) { for (const [at, f] of [[0, 660], [.1, 880]]) tone({ at, len: .16, type: "triangle", f, gain: .24 }); },
  off({ tone }) { for (const [at, f] of [[0, 660], [.1, 440]]) tone({ at, len: .16, type: "triangle", f, gain: .18 }); },
  reset({ tone }) { tone({ len: .3, type: "triangle", f: [[0, 600], [1, 200]], gain: .2 }); },
  clear({ tone }) { [523, 659, 784].forEach((f, i) => tone({ at: i * .09, len: .3, type: "triangle", f, gain: .26 })); },
  won({ tone }) { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ at: i * .11, len: .45, type: "triangle", f, gain: .26 })); },
};
