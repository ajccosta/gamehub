// Cascais' sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { stone, wood, shuffle, coin } from "../noises.js";
import { more, sum, count } from "../changed.js";

export const SOUNDS = {
  animal: { make: kit => wood(kit, { f: 440 }), when: more(g => sum(g.players, p => count(Object.values(p.board), c => c.w))) },
  tile: { make: kit => stone(kit, { f: 520, gain: .18 }), when: more(g => sum(g.players, p => Object.keys(p.board).length)) },
  nature: { make: kit => coin(kit, { at: .08, f: 1200 }), when: more(g => sum(g.players, p => p.nature)) },
  cull: { make: kit => shuffle(kit), when: (was, is) => !!is.culled && !was.culled },
};
