// Pool's sounds, one entry each, made with the hub's kit (src/sound.js). Each is given how hard the
// knock was, 0..1, and gets louder and brighter with it.
import { MAX_SPEED } from "./physics.js";

export const SOUNDS = {
  // The tip on the white: a short woody tap.
  cue({ tone, noise }, k) {
    tone({ len: .06, type: "triangle", f: [[0, 520 + 300 * k], [1, 240]], gain: .15 + .5 * k, attack: .001 });
    noise({ len: .03, f: 1500 + 900 * k, gain: .1 + .4 * k, attack: .001 });
  },
  // Two balls: a hard, high click.
  ball({ tone, noise }, k) {
    tone({ len: .035 + .03 * k, f: [[0, 2300 + 900 * k], [1, 1700]], gain: .5 * k, attack: .001 });
    noise({ len: .02, filter: "highpass", f: 2600, gain: .45 * k, attack: .001 });
  },
  // The cushion: a dull thud.
  rail({ tone, noise }, k) {
    tone({ len: .12, f: [[0, 170 + 60 * k], [1, 75]], gain: .7 * k, attack: .003 });
    noise({ len: .07, filter: "lowpass", f: 500 + 500 * k, gain: .5 * k, attack: .002 });
  },
  // Into the pocket: a knock on the back of it, then the ball settling.
  pocket({ tone, noise }, k) {
    tone({ len: .13, f: [[0, 230], [1, 85]], gain: .3 + .5 * k, attack: .002 });
    for (const [at, gain] of [[.09, .3], [.17, .18], [.23, .1]]) {
      tone({ at, len: .05, type: "triangle", f: [[0, 760], [1, 520]], gain, attack: .001 });
      noise({ at, len: .04, filter: "lowpass", f: 900, gain: gain * .8, attack: .001 });
    }
  },
};

// How hard a knock at speed v sounds: soft touches still carry.
export const loudness = v => Math.min(1, Math.sqrt(v / (MAX_SPEED * .8)));
