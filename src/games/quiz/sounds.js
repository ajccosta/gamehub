// The quiz's sounds, one entry each (src/hear.js). Everybody hears the answers
// open; whether you were right only your own screen can tell, so the view plays MINE just after it.
import { chime, sad, bell, click, swoosh } from "../noises.js";
import { more, turned } from "../changed.js";

export const SOUNDS = {
  ready: { make: kit => swoosh(kit), when: turned(g => g.phase, "ready") },
  in: { make: kit => click(kit, { f: 560, gain: .06 }), when: more(g => g.answers.filter(Boolean).length) },
  reveal: { make: kit => bell(kit, { f: 660 }), when: turned(g => g.phase, "reveal") },
};
export const MINE = {
  right: kit => chime(kit, { at: .25 }),
  wrong: kit => sad(kit, { at: .25 }),
};
