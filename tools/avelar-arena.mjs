// Plays Avelar's computer levels against each other: one side's seats at one level, the other's at
// another, over tables of 5 to 10 with the usual characters, and prints how often good wins.
//   node tools/avelar-arena.mjs [goodLevel=hard] [evilLevel=normal] [games=40] [first=0]
import { newGame, act, pending, sideOf } from "../src/games/avelar/rules.js";
import { choose } from "../src/games/avelar/plan.js";

const [good = "hard", evil = "normal", games = 40, first = 0] = process.argv.slice(2);
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" }));
let won = 0;
for (let k = +first; k < +first + +games; k++) {
  const n = 5 + k % 6;
  let g = newGame(players(n), { percival: 1, morgana: k % 2, lady: k % 3 ? 1 : 0 }, k * 7919 + 13);
  const level = g.roles.map((_, i) => sideOf(g, i) === "good" ? good : evil);
  while (!g.done) { const s = pending(g)[0]; g = act(g, s, choose(g, s, level[s])); }
  if (g.winner === "good") won++;
}
console.log(JSON.stringify({ good, evil, games: +games, first: +first, goodWins: won }));
