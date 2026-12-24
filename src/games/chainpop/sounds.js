// Chain Pop's sounds, one entry each, made with the hub's kit (src/sound.js). The view plays them
// (../noisy.js) as it shows each wave of a chain.
import { pop, click, slide, boom } from "../noises.js";

export const SOUNDS = {
  drop: { make: kit => click(kit, { f: 520, gain: .12 }) },
  // Each wave a little higher than the one before.
  pop: { make: (kit, wave) => pop(kit, { f: 300 * 1.06 ** Math.min(wave, 18), gain: .13 }), gap: 45 },
  boom: { make: kit => boom(kit, { len: .35 }), gap: 120 },
  out: { make: kit => slide(kit, { up: false, len: .35 }) },
};
