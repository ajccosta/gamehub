// Avelar's automatic player for the hover preview: the first seat the game waits on plays what the
// computer players would.
import { pending } from "./rules.js";
import { decide } from "./brain.js";

export function demo(g) {
  const seat = pending(g)[0];
  return seat === undefined ? null : { seat, action: decide(g, seat) };
}
