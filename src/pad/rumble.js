// The controller shakes along with a game's sounds: a game's `pad.rumble` names the ones that are felt,
//   sound id -> [strong 0..1, weak 0..1, ms]
// and every sound the page makes passes by here (sound.js), also when it's muted.
import { onPlay } from "../sound.js";
import { pref } from "../prefs.js";

let felt = new Map(), pads = () => [];
// `active()` gives the controllers in use, as the browser does.
export function startRumble(active) { pads = active; onPlay(make => { const how = felt.get(make); if (how) shake(...how); }); }
export function feel(game) {
  felt = new Map();
  const table = game && game.view.pad && game.view.pad.rumble;
  for (const id in table) if (game.sounds && game.sounds[id]) felt.set(game.sounds[id].make, table[id]);
}
export function shake(strong, weak, ms) {
  if (!pref("rumble")) return;
  for (const raw of pads()) {
    const v = raw.vibrationActuator, h = raw.hapticActuators && raw.hapticActuators[0];
    try {
      const p = v && v.playEffect ? v.playEffect("dual-rumble", { duration: ms, startDelay: 0, strongMagnitude: strong, weakMagnitude: weak }) : h && h.pulse ? h.pulse(Math.max(strong, weak), ms) : null;
      if (p && p.catch) p.catch(() => {});
    } catch {}
  }
}
