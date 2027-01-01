// Quem Sou Eu?'s sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { fanfare } from "../noises.js";
import { turned } from "../changed.js";

export const SOUNDS = {
  won: { make: kit => fanfare(kit), when: turned(g => g.done && g.won.length > 0, true) },
};
