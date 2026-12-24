// Lissabonne's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { stone, wood, chime, card } from "../noises.js";
import { more, sum } from "../changed.js";

const points = g => sum(g.players, p => p.score);
const moved = by => (was, is) => is.players.some((p, i) => was.players[i] && Math.sign(p.left - was.players[i].left) === by);

export const SOUNDS = {
  tile: { make: kit => { card(kit); stone(kit, { at: .06, f: 520, gain: .18 }); }, when: more(g => Object.keys(g.board).length) },
  scored: { make: kit => chime(kit, { at: .15 }), when: more(points) },
  follower: { make: kit => wood(kit, { f: 480 }), when: moved(-1) },
};
