// Cinfães's automatic player for the hover preview: the Medium computer, quick to think and with
// rolls enough that no two games look alike.
import { decide } from "./ai.js";

export function demo(g) {
  return g.done ? null : { seat: g.turn, action: decide(g, g.turn, "normal") };
}
