// Bombarral's sounds, one entry each, made with the hub's kit (src/sound.js) and heard by the view as the
// round goes (../noisy.js).
import { boom, thud, coin, sad, bell, buzz, chime, stone } from "../noises.js";
import { BASE } from "./rules.js";

const powers = p => Object.keys(BASE).reduce((n, k) => n + Math.max(0, (+p[k] || 0) - BASE[k]), 0);

export const SOUNDS = {
  won: { make: kit => chime(kit, { len: .3 }), each: s => s.won >= 0 ? [s.round] : [] },
  dead: { make: kit => sad(kit, { gap: .08 }), each: s => s.p.map((p, i) => [p, i]).filter(([p]) => !p.alive).map(([, i]) => `${s.round}:${i}`) },
  blast: { make: kit => boom(kit, { len: .4 }), each: s => s.flames.map(f => f.until), gap: 110 },
  sudden: { make: kit => { buzz(kit, { f: 220 }); buzz(kit, { at: .26, f: 220 }); }, each: s => s.t >= s.suddenAt ? [s.round] : [] },
  start: { make: kit => bell(kit, { f: 780 }), each: s => s.t >= s.goAt ? [s.round] : [] },
  power: { make: kit => coin(kit), each: s => s.p.map((p, i) => [powers(p), i]).filter(([n]) => n > 0).map(([n, i]) => `${s.round}:${i}:${n}`) },
  bomb: { make: kit => thud(kit, { f: 150, gain: .16 }), each: s => s.bombs.map(b => `${b.o}:${b.at}`) },
  block: { make: kit => stone(kit, { f: 240, gain: .14 }), each: s => s.fallen > 0 ? [`${s.round}:${s.fallen}`] : [], gap: 180 },
};
