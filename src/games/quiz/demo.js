// The quiz's automatic players for the hover preview and the tests: they skip the waiting and answer, right more often
// than not when they can see what is right.
import { KINDS } from "./kinds.js";
import { active } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  const by = (seat, action) => ({ seat, action: { ...action, turn: g.n } }), on = active(g).filter(i => !g.players[i].ai);
  if (g.phase === "ready") return by(on[0], { t: "start" });
  const left = on.filter(i => g.phase === "ask" ? !g.answers[i] : !g.went.includes(i));
  if (!left.length) return null;
  const seat = left[Math.floor(rand() * left.length)];
  return g.phase === "reveal" ? by(seat, { t: "next" }) : by(seat, { t: "answer", v: KINDS[g.q.kind].guess(g.q, rand() < .65, rand) });
}
