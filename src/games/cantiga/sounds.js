// Cantigas de Amigo's small sounds, one entry each (src/hear.js). The music itself is player.js and synth.js.
import { click, chime, swoosh, pop } from "../noises.js";
import { more, count, turned } from "../changed.js";

export const SOUNDS = {
  part: { make: kit => chime(kit, { gain: .07 }), when: (was, is) => is.phase === "write" && is.turn !== was.turn },
  listen: { make: kit => swoosh(kit, { gain: .07 }), when: turned(g => g.phase, "listen") },
  ready: { make: kit => click(kit, { f: 620, gain: .05 }), when: (was, is) => is.turn === was.turn && more(g => count(g.ready))(was, is) },
  clap: { make: kit => pop(kit, { f: 520, gain: .06 }), when: (was, is) => is.turn === was.turn && more(g => g.songs.reduce((n, s) => n + Object.keys(s.claps).length, 0))(was, is) },
};
