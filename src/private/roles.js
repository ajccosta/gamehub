// What a device can do in a private game that has a controller's page (src/roles.js). The first seat's device
// opens the race, so it always has the game; it may leave the driving to the controllers.
import { msg } from "../i18n.js";

export const PAD = "pad", SCREEN = "screen", PLAY = "play";
const first = i => i === 0;
export const ROLES = [
  { id: PLAY, name: msg("Plays here") },
  // Usual once somebody is a controller, or a key pressed on the computer would make it a player too.
  { id: SCREEN, name: msg("Screen only"), at: first, idle: true, usual: seats => seats.slice(1).some(s => s.role === PAD) },
  { id: PAD, name: msg("Controller only"), at: i => !first(i) },
];
