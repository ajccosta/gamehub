// Avelar's computer players. A game of hidden characters can't be searched like chess, so the hub's
// search sees one move per turn, the brain's choice; the players themselves come through decide()
// (any seat the game waits on, at any level: plan.js plays the stronger ones out ahead) and the review
// through rate().
import { newGame, act, turnOf, pending, sideOf } from "./rules.js";
import { decide } from "./brain.js";
import { choose, rate, describe, actionOf } from "./plan.js";

export const encode = g => ({ g });
export const turn = p => turnOf(p.g);
export const moves = p => turn(p) >= 0 ? [0] : [];
export const play = (p, m) => ({ g: act(p.g, turn(p), decide(p.g, turn(p))) || p.g });
export const result = (p, me) => p.g.done ? (sideOf(p.g, me) === p.g.winner ? 1 : -1) : null;
export function hash(p) {
  const s = JSON.stringify([p.g.phase, p.g.quest, p.g.proposals.length, p.g.team, p.g.results.length]);
  let a = 0x811c9dc5, b = 7;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b + s.charCodeAt(i), 31); }
  return [a >>> 0, b >>> 0];
}
// A seat off its turn with a vote or a quest card to play: the Normal player's choice.
export function respond(g, seat) {
  if (g.done || turnOf(g) >= 0 || !pending(g).includes(seat)) return null;
  return decide(g, seat);
}

const names = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" }));
export const ai = {
  encode, moves, play, turn, result, hash, respond, rate,
  decide: (g, seat, level) => choose(g, seat, level),
  evaluate: () => 0,
  action: (m, p) => decide(p.g, turn(p)),
  moveOf: (a, p) => turn(p) >= 0 ? 0 : null,
  // 0 is the search's one move; the rest are rate()'s. An older review kept places in a list there: it
  // throws, and the review shows the name it stored.
  describe: (m, p) => describe(p.g, m ? actionOf(m) : decide(p.g, turn(p))),
  nets: [],
  training: {
    newGame: rand => newGame(names(5 + Math.floor(rand() * 6)), { percival: 1, morgana: rand() < .5 ? 1 : 0, lady: rand() < .5 ? 1 : 0 }, Math.floor(rand() * 1e9)),
  },
};
