// Mortágua's sounds, one entry each, made with the hub's kit (src/sound.js) and heard by the view as the
// arena moves (../noisy.js). They come from the marks the rules leave in `fx`. A crowd falls and an uzi
// fires many times a second, so these are short, and some wait longer (`gap`, ms) before the next.
import { boom, thud, pop, buzz, bell, fanfare, sad, swoosh, coin } from "../noises.js";
import { WEAPONS } from "./rules.js";

// A bang: a hiss that closes, `f` its pitch and `len` how long.
const bang = (f, len, gain = .13) => ({ noise }) => noise({ len, filter: "lowpass", f: [[0, f], [1, f * .15]], gain, attack: .001 });
const zap = ({ tone }) => tone({ len: .3, type: "sawtooth", f: [[0, 1800], [1, 140]], gain: .1, attack: .002 });

const fx = (k, test = () => true) => s => s.fx.filter(e => e.k === k && e.at <= s.t && test(e)).map(e => `${e.at}:${e.seat ?? Math.round(e.x) + "," + Math.round(e.y)}`);
const gun = w => fx("shot", e => e.w === w);

export const SOUNDS = {
  wave: { make: kit => bell(kit, { f: 330, gain: .14 }), each: s => s.fx.filter(e => e.k === "wave" && e.at <= s.t).map(e => e.n) },
  fall: { make: kit => sad(kit, { gap: .09 }), each: fx("fall") },
  boom: { make: kit => boom(kit), each: fx("boom"), gap: 120 },
  earn: { make: kit => fanfare(kit, { gap: .06, gain: .07 }), each: fx("earn") },
  hurt: { make: kit => buzz(kit, { len: .12 }), each: fx("hurt"), gap: 200 },
  pick: { make: kit => coin(kit), each: fx("pick") },
  pistol: { make: bang(2600, .1), each: gun("pistol") },
  uzi: { make: bang(3400, .05, .08), each: gun("uzi") },
  shotgun: { make: bang(1500, .2, .2), each: gun("shotgun"), gap: 150 },
  railgun: { make: zap, each: gun("railgun"), gap: 150 },
  throw: { make: kit => swoosh(kit, { len: .2 }), frame: (was, is) => is.shells > was.shells },
  place: { make: kit => thud(kit, { gain: .16 }), frame: (was, is) => is.ammo < was.ammo },
  die: { make: kit => pop(kit, { f: 160, gain: .1 }), each: fx("die"), gap: 90 },
};

// What `frame` compares: the shells in the air, and what the players have left to put down.
const PLACED = Object.keys(WEAPONS).filter(k => WEAPONS[k].kind === "place");
export const heard = s => ({
  t: s.t,
  shells: s.shots.length,
  ammo: s.p.reduce((n, p) => n + PLACED.reduce((m, k) => m + (p.ammo[k] || 0), 0), 0),
});
