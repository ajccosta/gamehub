// The hover preview's automatic player (games/index.js `demo`): the computer's own aim, in a hurry.
import { choose, DEMO } from "./ai.js";
export function demo(g) {
  return g.done ? null : { seat: g.turn, action: choose(g, g.turn, DEMO) };
}
