// Pandemónio's automatic player for the hover preview: each action, the best-looking one a step
// ahead by the computer's evaluation, with a little noise, so the preview moves pawns, treats cubes
// and finds the odd cure without searching.
import { legal, apply, clone, turnOf } from "./rules.js";
import { evaluate } from "./ai.js";

export function demo(g, rand) {
  const seat = turnOf(g);
  if (seat < 0) return null;
  const list = legal(g);
  if (!list.length) return null;
  let best = list[0], top = -Infinity;
  for (const a of list) {
    // Played on a quiet copy: the draws wait, so nothing random is peeked at.
    const s = apply({ ...clone(g), sim: true }, a);
    const v = (s.done ? (s.won ? 9 : -9) : evaluate(s)) + rand() * 0.04 - (a.t === "pass" && g.actions > 1 ? 0.05 : 0);
    if (v > top) { top = v; best = a; }
  }
  return { seat, action: best };
}
