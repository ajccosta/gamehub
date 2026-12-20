// The home screen's automatic player: mostly the computer's card, now and then another legal one so
// the preview's games differ.
import { legal } from "./rules.js";
import { choose } from "./ai.js";

export function demo(g, rand) {
  if (g.done) return null;
  const cards = legal(g, g.turn);
  const card = rand() < .8 ? choose(g) : cards[Math.floor(rand() * cards.length)];
  return { seat: g.turn, action: { type: "play", card } };
}
