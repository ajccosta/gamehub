// Air hockey: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const name = (g, i, ctx) => ctx && ctx.you(i) ? "You" : g.players[i].name;

export default {
  id: "airhockey",
  name: "Air Hockey",
  category: "action",
  emoji: "🏒",
  icon,
  tagline: "Slide your mallet, bank the puck off the rim, score.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Move your <b>mallet</b> on your own half of the table (drag with a finger, or just move the mouse) and hit the <b>puck</b> into the goal at the far end.",
    "The puck bounces off the rim and slows down slowly. After a goal it waits a moment on the half of whoever let it in.",
    "First to the number of goals set in the lobby wins. Alone, you play the <b>computer</b>; add one in the lobby to pick how well it plays. Two players on one phone each take an end.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Game over";
    const sides = ctx.mine.filter(i => i < 2 && !g.robot[i]);
    return sides.length ? `First to ${g.target}: move your mallet on your half` : `${name(g, 0)} against ${name(g, 1)}, first to ${g.target}`;
  },
  result(g) {
    if (!g.done) return null;
    const w = g.winner, computer = g.players[w].computer;
    return {
      winners: computer ? [] : [w],
      ...(computer && { title: "The computer wins" }),
      lines: g.players.map((p, i) => `${p.name}: ${g.score[i]}${p.out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
