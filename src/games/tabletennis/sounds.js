// The sounds of the ball, by what it met (an event's `k` in rules.js); `k` is how hard, 0..1.
const tap = (hz, len, gain) => ({ tone, noise }, k = .5) => {
  tone({ len, type: "triangle", f: [[0, hz], [1, hz * .8]], gain: gain * (.4 + .6 * k), attack: .001 });
  noise({ len: len * .5, f: hz * 2, q: 1.5, gain: gain * .5 * k, attack: .001 });
};
export const SOUNDS = {
  hit: tap(980, .07, .5),
  toss: ({ noise }) => noise({ len: .12, f: 900, q: .7, gain: .08 }),
  caught: tap(300, .06, .25),
  table: tap(1500, .05, .3),
  net: ({ noise }) => noise({ len: .18, f: 700, q: .8, gain: .2 }),
  cord: tap(500, .05, .25),
  point: ({ tone }) => [660, 880].forEach((f, i) => tone({ at: i * .1, len: .16, f, gain: .12 })),
};
// What the guided recording (recorder.js) tells a player who isn't looking at the phone.
const beep = (...notes) => ({ tone }) => notes.forEach((f, i) => tone({ at: i * .16, len: .14, f, gain: .3 }));
export const CUES = { tick: beep(520), start: beep(1040), end: beep(780, 520), tap: beep(1560) };
