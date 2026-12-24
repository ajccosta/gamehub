// Rabisco's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { chime, pop, bell, click, swoosh } from "../noises.js";
import { more, turned } from "../changed.js";

const top = g => (g.log || []).reduce((n, e) => Math.max(n, e.n), 0);
const fresh = test => (was, is) => { const n = top(was); return (is.log || []).some(e => e.n > n && test(e)); };

export const SOUNDS = {
  right: { make: kit => chime(kit), when: more(g => (g.got || []).length) },
  reveal: { make: kit => bell(kit, { f: 660 }), when: turned(g => g.phase, "reveal") },
  draw: { make: kit => swoosh(kit), when: turned(g => g.phase, "draw") },
  close: { make: kit => pop(kit, { f: 620 }), when: fresh(e => e.k === "close") },
  guess: { make: kit => click(kit, { f: 520, gain: .05 }), when: fresh(e => e.k !== "right" && e.k !== "close") },
};
