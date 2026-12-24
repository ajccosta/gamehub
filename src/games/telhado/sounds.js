// Telhado's sounds, one entry each. `make` plays it with the hub's kit (src/sound.js); `each` finds the times
// it was made in a state, by when: the view plays each once.
import { CRUMBLE_AT } from "./physics.js";
import { WEAPONS, byId } from "./tables.js";

const of = (...kinds) => s => s.fx.filter(e => kinds.includes(e.k)).map(e => e.at);
const shotWith = sound => s => s.fx.filter(e => e.k === "shot" && byId(WEAPONS, e.w).sound === sound).map(e => e.at);
const crack = (noise, len, f, gain) => noise({ len, filter: "lowpass", f: [[0, f], [1, f / 8]], gain, attack: .001 });

export const SOUNDS = {
  // The weapons, by the `sound` in their table.
  pop: { each: shotWith("pop"), make({ tone, noise }) { crack(noise, .13, 5200, .6); tone({ len: .1, type: "triangle", f: [[0, 620], [1, 140]], gain: .4, attack: .001 }); } },
  boom: { each: shotWith("boom"), make({ tone, noise }) { crack(noise, .34, 3600, .9); tone({ len: .28, f: [[0, 170], [1, 45]], gain: .7, attack: .001 }); } },
  crack: { each: shotWith("crack"), make({ tone, noise }) { noise({ len: .05, filter: "highpass", f: 2400, gain: .7, attack: .001 }); crack(noise, .42, 6800, .6); tone({ len: .16, f: [[0, 300], [1, 60]], gain: .5, attack: .001 }); } },
  tack: { each: shotWith("tack"), make({ tone, noise }) { noise({ len: .05, f: 3200, q: 2, gain: .6, attack: .001 }); tone({ len: .05, type: "square", f: [[0, 900], [1, 300]], gain: .12, attack: .001 }); } },
  whoosh: { each: shotWith("whoosh"), make({ tone, noise }) { noise({ len: .5, f: [[0, 700], [1, 3400]], gain: .5, attack: .03 }); tone({ at: .05, len: .45, f: [[0, 700], [1, 1900]], gain: .08, attack: .05 }); } },
  thunk: { each: shotWith("thunk"), make({ tone, noise }) { tone({ len: .16, f: [[0, 260], [1, 90]], gain: .7, attack: .002 }); crack(noise, .08, 1400, .4); } },
  swish: { each: shotWith("swish"), make({ noise }) { noise({ len: .24, f: [[0, 500], [.5, 1500], [1, 600]], q: 1.2, gain: .55, attack: .06 }); } },
  // What happens to people.
  hit: { each: of("hit"), make({ tone, noise }) { crack(noise, .09, 1800, .7); tone({ len: .13, type: "triangle", f: [[0, 240], [1, 80]], gain: .55, attack: .001 }); } },
  jump: { each: of("jump"), make({ tone }) { tone({ len: .14, type: "triangle", f: [[0, 260], [1, 560]], gain: .22, attack: .006 }); } },
  land: { each: of("land"), make({ tone, noise }) { tone({ len: .08, f: [[0, 150], [1, 70]], gain: .4, attack: .002 }); crack(noise, .05, 900, .25); } },
  spring: { each: of("spring"), make({ tone }) { tone({ len: .4, type: "triangle", f: [[0, 180], [.25, 420], [.5, 260], [.75, 380], [1, 300]], gain: .35, attack: .004 }); } },
  fall: { each: of("fall"), make({ tone, noise }) { tone({ len: .55, f: [[0, 1100], [1, 180]], gain: .22, attack: .02 }); noise({ at: .5, len: .22, filter: "lowpass", f: [[0, 900], [1, 120]], gain: .7, attack: .002 }); } },
  // And to things.
  chip: { each: of("chip"), make({ noise }) { noise({ len: .06, f: 2100, q: 1.5, gain: .3, attack: .001 }); } },
  bounce: { each: of("bounce"), make({ tone }) { tone({ len: .09, f: [[0, 420], [1, 210]], gain: .35, attack: .002 }); } },
  blast: { each: of("blast"), make({ tone, noise }) { crack(noise, .5, 4200, .9); tone({ len: .3, f: [[0, 130], [1, 40]], gain: .7, attack: .002 }); for (let i = 0; i < 9; i++) noise({ at: .16 + i * .05, len: .03, filter: "highpass", f: 3200 + i * 260, gain: .22, attack: .001 }); } },
  // The round.
  go: { each: s => [s.go], make({ tone }) { tone({ len: .1, type: "triangle", f: 660, gain: .25, attack: .004 }); tone({ at: .1, len: .2, type: "triangle", f: 990, gain: .28, attack: .004 }); } },
  crumble: { each: s => [s.from + CRUMBLE_AT], make({ noise }) { noise({ len: 1.1, filter: "lowpass", f: [[0, 260], [.4, 520], [1, 140]], gain: .8, attack: .12 }); } },
  point: { each: s => s.over && s.over.to >= 0 ? [s.over.at + 350] : [], make({ tone }) { [0, 4, 7, 12].forEach((up, i) => tone({ at: i * .08, len: i === 3 ? .4 : .12, type: "triangle", f: 523 * 2 ** (up / 12), gain: .24, attack: .004 })); } },
};
