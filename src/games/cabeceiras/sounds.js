// Cabeceiras' sounds, one entry each, made with the hub's kit (src/sound.js). They come from the marks the
// rules leave in `fx`: each(s) lists what is happening now by ids that stay the same when the match is run
// again, so each is heard once; [id, ...args] passes args to `make`. `gap`: ms before the same one again.
const fx = (k, args = () => [], test = () => true) => s => s.fx.filter(e => e.k === k && e.at <= s.t && test(e)).map(e => [`${e.at}:${e.s ?? ""}`, ...args(e)]);
const loud = e => [e.v];

export const SOUNDS = {
  whistle: { each: fx("whistle"), make: ({ tone }) => { for (const f of [2100, 2230]) tone({ len: .35, type: "square", f, gain: .05, hold: .28 }); } },
  end: { each: fx("end"), make: ({ tone }) => { for (const [at, len] of [[0, .2], [.28, .2], [.56, .7]]) for (const f of [2100, 2230]) tone({ at, len, type: "square", f, gain: .05, hold: len - .06 }); } },
  kick: { each: fx("kick", loud), make: ({ tone, noise }, v = .5) => { tone({ len: .13, f: [[0, 190], [1, 60]], gain: .2 + .4 * v, attack: .002 }); noise({ len: .04, f: 1300, gain: .1 + .25 * v, attack: .001 }); } },
  bounce: { each: fx("bounce", loud), make: ({ tone }, v = .5) => tone({ len: .09, f: [[0, 240], [1, 110]], gain: .06 + .24 * v, attack: .002 }) },
  bar: { each: fx("bar", loud), make: ({ tone }, v = .5) => { for (const [f, g] of [[640, 1], [1530, .5], [2710, .25]]) tone({ len: .5, f, gain: g * (.08 + .16 * v), attack: .001 }); } },
  jump: { each: fx("jump"), make: ({ tone }) => tone({ len: .13, type: "triangle", f: [[0, 240], [1, 480]], gain: .08 }) },
  shove: { each: fx("shove"), make: ({ noise }) => noise({ len: .12, filter: "lowpass", f: [[0, 900], [1, 200]], gain: .35, attack: .002 }) },
  power: { each: fx("power"), make: ({ tone }) => { tone({ len: .1, type: "triangle", f: 880, gain: .15 }); tone({ at: .08, len: .25, type: "triangle", f: 1320, gain: .15 }); } },
  boom: { each: fx("boom"), make: ({ noise, tone }) => { noise({ len: .6, filter: "lowpass", f: [[0, 1400], [1, 90]], gain: .6, attack: .002 }); tone({ len: .4, f: [[0, 120], [1, 40]], gain: .5 }); } },
  goal: { each: fx("goal"), make: ({ noise, tone }) => { noise({ len: 1.8, f: [[0, 700], [.2, 1300], [1, 800]], q: .5, gain: .5, attack: .2 }); [523, 659, 784].forEach((f, i) => tone({ at: i * .1, len: .3, type: "triangle", f, gain: .14 })); } },
  feat: { each: fx("feat"), make: ({ tone }) => [784, 988, 1175, 1568].forEach((f, i) => tone({ at: .5 + i * .08, len: .25, type: "triangle", f, gain: .1 })) },
};

// Plays a table as the match moves: hear(s) every frame. Nothing on the first frame nor after a stop (a
// hidden tab), as what happened then is old.
const GAP = 70, STOP = 400, FORGET = 5000;
export function listener(table, play) {
  let was = null, known = new Map(), last = {};
  return s => {
    const old = was === null || Math.abs(s.t - was) > STOP;
    for (const [key, e] of Object.entries(table)) for (const [id, ...args] of e.each(s)) {
      const k = key + " " + id;
      if (!known.has(k) && !old && !(s.t - last[key] < (e.gap || GAP) && s.t >= last[key])) { last[key] = s.t; play(e.make, ...args); }
      known.set(k, s.t);
    }
    for (const [k, t] of known) if (Math.abs(s.t - t) > FORGET) known.delete(k);
    was = s.t;
  };
}
