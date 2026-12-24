// Minhocas ("earthworms"), hub-facing (see games/index.js for the shape): teams of worms lobbing things
// at each other across a landscape that comes apart.
import { newGame, act, tick, removePlayer, turnOf, health, alive, result, SETTINGS, SUDDEN } from "./rules.js";
import { WEAPONS, WEAPON_KEYS } from "./weapons.js";
import { icon, itemSvg } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("minhocas");

// The weapons as the rules list them; a translation (lang/) gives `name`, the name in its language.
export const legend = (name = x => x.k) => WEAPON_KEYS.map(k => `${itemSvg(k, "mn-inline")} ${name(WEAPONS[k].name)}${WEAPONS[k].ammo > 0 ? ` (${WEAPONS[k].ammo})` : ""}`).join(", ");

export default {
  id: "minhocas",
  name: "Minhocas",
  category: "action",
  added: "2026-12-22",
  emoji: "🪱",
  icon,
  tagline: "Earthworms with bazookas take turns blowing up the garden.",
  minPlayers: 2,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Teams take turns, a different earthworm of theirs each time. Walk, aim and use <b>one weapon</b> before the time runs out, then get away in the few seconds that are left. The last team with an earthworm wins.",
    "Walk with <b>← →</b>, aim with <b>↑ ↓</b> (or drag the sight), jump with <b>Enter</b> and backflip with <b>Backspace</b>. Hold <b>space</b> for power and let go to fire. <b>Q</b>, <b>E</b> and <b>R</b> choose a weapon, <b>1–5</b> the fuse, <b>X</b> ends the turn. On a phone, use the buttons; drag the map to look round.",
    "Each team has: " + legend() + ". Those without a number never run out. The wind, new every turn, pushes the bazooka's rockets; the shotgun fires twice; dynamite goes off once you've run; for the air strike and the teleport, tap a spot and fire.",
    "Blasts dig <b>craters</b>, hurt more the nearer they are and throw earthworms about. Long falls hurt too, and the <b>water</b> drowns. After round " + SUDDEN + " the sea starts to rise. If nobody is left, it's a draw.",
    "Knock an earthworm off the map and it's a <b>home run</b>. A truly rare shot gets an <b>instant replay</b> once the turn is over. Tap it, or press <b>space</b>, to skip it; it can be turned off in the settings.",
    "With the <b>swinging aim</b> setting, the sight won't hold still: set the power with <b>↑ ↓</b> (or drag the sight), then hold <b>space</b> and the aim swings up and down. Let go to fire where it points. Dots and a circle show <b>more or less</b> where the shot will land. On a phone, hold the fire button.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf,
  score: (g, i) => g.worms[i] ? String(health(g, i)) : "",
  note: (g, i) => g.worms[i] && !alive(g, i) ? t("out") : "",
  clock: (g, seat, now) => seat === turnOf(g) && g.phase === "aim" ? Math.max(0, Math.min(g.time * 1000, g.until - now)) : null,
  status(g, ctx) {
    if (g.done) return t("Game over");
    if (!ctx.you(g.turn)) return t("{name}'s turn", { name: g.players[g.turn].name });
    return g.phase === "retreat" ? t("Get away!") : g.using ? t("One more shot") : t("Your turn: walk, aim and fire");
  },
  result,
  view,
  demo,
  ai,
};
