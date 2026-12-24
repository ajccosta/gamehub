// Desenrasca's automatic player for the hover preview: goes through the look-away steps, draws one of
// Rabisco's prepared doodles a stroke at a time, and the team guesses most of them.
import { DOODLES } from "../rabisco/demo.js";
import { wordOf } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  const by = action => ({ seat: g.drawer, action: { ...action, turn: g.turn } }), { lang } = g.set;
  if (g.phase === "between") return by({ t: g.over ? "finish" : "go" });
  const doodle = DOODLES.find(d => d.words[lang] === wordOf(g));
  if (g.phase === "word" && !doodle) return by({ t: "show", word: DOODLES[(g.seed + g.turn) % DOODLES.length].words[lang] });
  if (g.phase !== "draw") return by({ t: "skip" });
  const ops = doodle ? doodle.ops : [], k = g.ops.length;
  if (k < ops.length) return by({ t: "draw", rev: g.rev, keep: k, ops: [ops[k]] });
  return by({ t: rand() < .75 ? "got" : "pass" });
}
