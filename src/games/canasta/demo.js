// The home screen's automatic player: every seat plays as the computer does, a step at a time.
import { botStep } from "./bot.js";

export function demo(g) {
  if (g.done) return null;
  if (g.phase === "scored") return { seat: g.order[0], action: { t: "next" } };
  const action = botStep(g, g.turn);
  return action && { seat: g.turn, action };
}
