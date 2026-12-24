// Minhocas' sounds, one entry each, made with the hub's kit (src/sound.js).
const RIFF = [[0, 0, .13], [.14, 5, .13], [.28, 9, .13], [.42, 7, .13], [.56, 9, .13], [.7, 12, .9]];   // when, semitones up, how long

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
  // The crowd on its feet: the roar, clapping and a few whoops.
  cheer({ tone, noise }) {
    noise({ len: 3, f: [[0, 700], [.2, 1300], [1, 800]], q: .5, gain: 1, attack: .25 });
    for (let i = 0; i < 45; i++) noise({ at: .1 + Math.random() * 2.2, len: .04, f: 1200 + Math.random() * 1400, q: 1.5, gain: .5, attack: .001 });
    for (let i = 0; i < 5; i++) { const f = 420 + Math.random() * 380; tone({ at: .1 + i * .28 + Math.random() * .2, len: .5, type: "triangle", f: [[0, f], [.4, f * 1.8], [1, f * 1.1]], gain: .12, attack: .08 }); }
  },
  // The ballpark's organ.
  organ({ tone }) {
    for (const [at, up, len] of RIFF) for (const [k, gain] of [[1, .3], [2, .17], [3, .1], [4, .07]])
      tone({ at: .15 + at, len: len + .08, f: 262 * 2 ** (up / 12) * k, gain, attack: .012 });
  },
};
