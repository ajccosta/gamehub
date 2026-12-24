// Minhocas' sounds, one entry each, made with the hub's kit (src/sound.js).
// The ballpark's "Charge!": ta da da da, ta daa. When, semitones up from the G it starts on, how long.
export const CHARGE = [[0, 0, .15], [.15, 5, .15], [.3, 9, .15], [.45, 12, .3], [.75, 9, .15], [.9, 12, 1]];

export const SOUNDS = {
  // Bat meets earthworm.
  crack({ tone, noise }) {
    noise({ len: .07, filter: "highpass", f: 1600, gain: .9, attack: .001 });
    tone({ len: .09, type: "triangle", f: [[0, 1500], [1, 420]], gain: .7, attack: .001 });
    tone({ len: .16, f: [[0, 260], [1, 80]], gain: .8, attack: .002 });
  },
  // A slide whistle up and down again over the `len` seconds of a flight, the crowd holding its breath.
  flight({ tone, noise }, len) {
    tone({ len, f: [[0, 480], [.42, 1500], [1, 260]], gain: .4, attack: .04 });
    noise({ len: len + .1, f: [[0, 400], [1, 1100]], gain: .5, attack: len });
  },
  splash({ noise }) {
    noise({ len: .8, filter: "lowpass", f: [[0, 3200], [1, 250]], gain: .7 });
  },
  // The crowd on its feet: the roar, clapping and a few whoops, once the organ has called for them.
  cheer({ tone, noise }, after = 1.1) {
    noise({ at: after, len: 3, f: [[0, 700], [.2, 1300], [1, 800]], q: .5, gain: 1, attack: .25 });
    for (let i = 0; i < 45; i++) noise({ at: after + .1 + Math.random() * 2.2, len: .04, f: 1200 + Math.random() * 1400, q: 1.5, gain: .5, attack: .001 });
    for (let i = 0; i < 5; i++) { const f = 420 + Math.random() * 380; tone({ at: after + .1 + i * .28 + Math.random() * .2, len: .5, type: "triangle", f: [[0, f], [.4, f * 1.8], [1, f * 1.1]], gain: .12, attack: .08 }); }
  },
  // On an electric organ: a few pipes a note, two of them a touch apart so it shimmers, held down till the end.
  charge({ tone }) {
    for (const [at, up, len] of CHARGE) for (const [k, gain] of [[.5, .1], [1, .24], [1.006, .16], [2, .17], [3, .1], [4, .08]])
      tone({ at: .1 + at, len: len + .03, hold: len - .03, f: 392 * 2 ** (up / 12) * k, gain, attack: .012 });
  },
};
