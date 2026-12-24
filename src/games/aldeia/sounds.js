// Aldeia's sounds, one entry each, made with the hub's kit (src/sound.js). All of them play for everyone at
// once, so a sound in the room gives nobody away.
const metal = (tone, at, f, gain) => { for (const k of [1, 2.76, 5.4]) tone({ at, len: .16 / Math.sqrt(k), f: f * k, gain: gain / k, attack: .001 }); };

export const SOUNDS = {
  // A dead Key rattler's keys.
  rattle({ tone, noise }) {
    for (let i = 0; i < 22; i++) metal(tone, i * .07 + Math.random() * .03, 1500 + Math.random() * 1400, .28);
    noise({ len: 1.6, filter: "highpass", f: 5200, gain: .16, attack: .05 });
  },
  // A far howl as the village falls asleep.
  night({ tone }) {
    tone({ len: 2.4, type: "triangle", f: [[0, 230], [.25, 430], [.7, 400], [1, 210]], gain: .22, attack: .3 });
    tone({ at: .05, len: 2.3, f: [[0, 232], [.25, 436], [.7, 404], [1, 212]], gain: .18, attack: .3 });
  },
  // The next role is called.
  call({ tone }) { tone({ len: .9, f: 392, gain: .16, attack: .01 }); },
  // The rooster, more or less.
  dawn({ tone }) {
    for (const [at, len, a, b] of [[0, .16, 500, 720], [.2, .16, 560, 800], [.4, .22, 640, 980], [.66, .8, 900, 420]])
      tone({ at, len, type: "sawtooth", f: [[0, a], [.4, b], [1, (a + b) / 2.4]], gain: .1, attack: .02 });
  },
  shot({ noise, tone }) {
    noise({ len: .5, filter: "lowpass", f: [[0, 4200], [1, 180]], gain: .8, attack: .001 });
    tone({ len: .3, f: [[0, 170], [1, 45]], gain: .6, attack: .001 });
  },
};
