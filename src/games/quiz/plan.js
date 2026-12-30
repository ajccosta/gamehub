// Which questions a game asks: the types picked in the lobby take turns, and games one after the other ask other things.
import { TYPES, typeById, ask } from "./types.js";
import { random, mix, shuffled } from "./chance.js";

// The levels each difficulty asks first; a type that runs out goes on with its others.
export const DIFFICULTY = { easy: [1], medium: [1, 2], hard: [2, 3], mixed: [1, 2, 3] };
export const typesOn = set => { const on = TYPES.filter(t => set["t_" + t.id] && t.items.length); return on.length ? on : TYPES.filter(t => t.items.length); };

const SPAN = 8000;   // a question takes at least about this long, so the next game starts past what this one asked
// All questions stand in one endless line: the types in turn, each going through its items (those of the wanted levels
// first, in an order of its own). A game takes a stretch of it that starts where the clock says, and mixes it, a round
// of the types at a time. Gives [type id, item] each.
export function plan(set, seed, now) {
  const wanted = DIFFICULTY[set.level] || DIFFICULTY.mixed, used = new Set(), out = [];
  const types = shuffled(random(7), typesOn(set)).map(t => {
    const all = shuffled(random(mix("order", t.id)), t.items.map((_, i) => i)), fits = i => wanted.includes(t.items[i].level);
    return { id: t.id, first: all.filter(fits), rest: all.filter(i => !fits(i)) };
  });
  const next = (t, round) => {
    for (const list of [t.first, t.rest]) for (let k = 0; k < list.length; k++) {
      const i = list[(round + k) % list.length];
      if (!used.has(`${t.id} ${i}`)) return i;
    }
    return -1;
  };
  for (let at = Math.floor(Math.abs(now) / SPAN); out.length < set.questions; at += types.length) {
    let round = [];
    for (let k = 0; k < types.length && out.length + round.length < set.questions; k++) {
      const t = types[(at + k) % types.length], i = next(t, Math.floor((at + k) / types.length));
      if (i >= 0) { used.add(`${t.id} ${i}`); round.push([t.id, i]); }
    }
    if (!round.length) break;
    round = shuffled(random(mix(seed, "round", at)), round);
    if (round.length > 1 && out.length && round[0][0] === out[out.length - 1][0]) round.push(round.shift());
    out.push(...round);
  }
  return out;
}
// The nth question. One made up as it goes is made again if it was asked already.
export function question(g, n) {
  const [id, item] = g.plan[n], type = typeById(id);
  for (let k = 0; ; k++) {
    const q = ask(type, type.items[item], random(mix(g.seed, n, id, k)));
    if (k > 40 || !g.asked.includes(q.key)) return q;
  }
}
