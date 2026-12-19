// Pool's automatic player for the hover preview: one of the few best-looking shots from the
// computer's list (a pot when there is one), without searching, so the preview stays quick.
import { shots } from "./ai.js";

export function demo(g, rand) {
  if (g.done) return null;
  const list = shots(g);
  if (!list.length) return { seat: g.turn, action: { t: "concede" } };
  // The list puts the easiest pots first, five strokes each: pick a medium one from the top three.
  const pick = Math.floor(rand() * Math.min(3, Math.ceil(list.length / 5))) * 5;
  return { seat: g.turn, action: list[Math.min(pick + 1, list.length - 1)] };
}
