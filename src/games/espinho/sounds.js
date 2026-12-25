// Espinho's sounds, one entry each, made with the hub's kit (src/sound.js): `make` plays it and `each`
// lists what is happening now by ids that stay the same when a late move has the match run again, so
// each is heard once. They come from the marks the rules leave in `fx`.
const fx = (k, ...args) => s => s.fx.filter(e => e.k === k).map(e => [`${Math.round(e.at / 150)}:${e.seat ?? ""}`, ...args.map(a => a(e))]);

export const SOUNDS = {
  hit: {
    make: ({ tone, noise }, v = 1) => { tone({ len: .12, f: [[0, 260 + 120 * v], [1, 130]], gain: .12 + .14 * v, attack: .002 }); noise({ len: .04, f: 1500, gain: .1 + .1 * v, attack: .001 }); },
    each: fx("hit", e => Math.min(1, e.hard / 600)),
  },
  serve: { make: ({ tone, noise }) => { tone({ len: .1, f: [[0, 420], [1, 200]], gain: .2, attack: .002 }); noise({ len: .18, f: [[0, 500], [1, 1800]], gain: .08 }); }, each: fx("serve") },
  thud: { make: ({ tone }) => tone({ len: .12, f: [[0, 150], [1, 60]], gain: .25, attack: .002 }), each: fx("thud"), gap: 120 },
  button: { make: ({ tone }) => { for (const at of [0, .16]) tone({ at, len: .13, type: "square", f: 330, gain: .07 }); }, each: fx("button") },
  point: { make: ({ tone }) => [[0, 660], [.12, 880]].forEach(([at, f]) => tone({ at, len: .3, type: "triangle", f, gain: .16 })), each: fx("point") },
  boom: { make: ({ tone, noise }) => { noise({ len: .7, filter: "lowpass", f: [[0, 1800], [1, 90]], gain: .35, attack: .002 }); tone({ len: .3, f: [[0, 120], [1, 40]], gain: .3 }); }, each: fx("boom") },
};
