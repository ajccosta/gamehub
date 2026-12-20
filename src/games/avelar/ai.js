// Avelar's computer players. There is nothing to search in a game of hidden roles, so the seat on turn
// (the leader, the Lady, the Assassin) has a single move, the brain's choice, and the votes and quest
// cards, which everyone plays at once, come through respond().
import { newGame, act, turnOf, pending, sideOf } from "./rules.js";
import { decide } from "./brain.js";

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
export function respond(g, seat) {
  if (g.done || turnOf(g) >= 0 || !pending(g).includes(seat)) return null;
  return decide(g, seat);
}

const names = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" }));
export const ai = {
  encode, moves, play, turn, result, hash, respond,
  evaluate: () => 0,
  action: (m, p) => decide(p.g, turn(p)),
  moveOf: (a, p) => turn(p) >= 0 ? 0 : null,
  describe: (m, p) => p.g.phase,
  nets: [],
  training: {
    newGame: rand => newGame(names(5 + Math.floor(rand() * 6)), { percival: 1, morgana: rand() < .5 ? 1 : 0, lady: rand() < .5 ? 1 : 0 }, Math.floor(rand() * 1e9)),
  },
};
