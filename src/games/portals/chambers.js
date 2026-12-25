// Every chamber of Portals. Each number of players has a set of its own, in the order they are played.
import one from "./levels/one.js";
import two from "./levels/two.js";
import three from "./levels/three.js";
import four from "./levels/four.js";

export { W, H } from "./kit.js";

export const SETS = [one, two, three, four];
export const MAX_PLAYERS = SETS.length;
export const CHAMBERS = SETS.flat();

const places = SETS.map(set => set.map(ch => CHAMBERS.indexOf(ch)));
/** The places in CHAMBERS of the set for this many players. */
export const setOf = players => places[Math.min(Math.max(players, 1), MAX_PLAYERS) - 1];
