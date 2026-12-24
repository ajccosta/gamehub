// Mini Golf's sounds, one entry each, made with the hub's kit (src/sound.js). The view plays them along
// with the ball (../noisy.js); the ends of a putt have the names the rules give them in `last.type`.
import { knock, splash, wood, chime, buzz, fanfare } from "../noises.js";

export const SOUNDS = {
  ace: { make: kit => { wood(kit, { f: 260 }); fanfare(kit, { at: .12 }); } },
  in: { make: kit => { wood(kit, { f: 260 }); wood(kit, { at: .09, f: 210, gain: .14 }); chime(kit, { at: .2 }); } },
  wet: { make: kit => splash(kit) },
  cap: { make: kit => buzz(kit) },
  putt: { make: (kit, v) => knock(kit, .3 + v * .7, { f: 850 }) },
  wall: { make: (kit, v) => knock(kit, v, { f: 420 }) },
};
