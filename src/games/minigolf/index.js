// Mini Golf, hub-facing (see games/index.js for the shape): a course of putting holes, everyone on the
// same hole in turn, the computer joining in if the lobby asks.
import * as rules from "./rules.js";
import { HOLES } from "./holes.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";

const name = (g, i, ctx) => ctx && ctx.you(i) ? "You" : g.players[i].name;

export default {
  id: "minigolf",
  name: "Mini Golf",
  category: "action",
  emoji: "⛳",
  icon,
  tagline: "Putt round walls, sand, water and moving bars.",
  minPlayers: 1,
  maxPlayers: rules.MAX_PLAYERS,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "On your turn, press on your <b>ball</b>, pull back and let go: it goes the other way, harder the further you pull. Everyone plays the same hole, one putt each in turn.",
    "Walls bounce, <b>sand</b> slows the ball, <b>slopes</b> push it downhill and <b>bars</b> slide back and forth. In the <b>water</b>, the ball goes back where you hit it from and you take a stroke extra.",
    "Once your ball is in, wait for the others; at " + rules.CAP + " strokes it is picked up. The lowest total over the course (3 or 9 holes) wins. Add <b>computer</b> players in the lobby.",
  ],
  settings: rules.SETTINGS,
  newGame: (players, settings, now) => rules.newGame(players, settings, now),
  act: (g, seat, a, now) => rules.act(g, seat, a, now),
  tick: rules.tick,
  removePlayer: rules.removePlayer,
  turnOf: rules.turnOf,
  score: (g, i) => g.players[i] ? String(rules.total(g, i)) : "",
  note: (g, i) => g.players[i] && !g.done && g.balls[i].in ? "in" : "",
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Round over";
    const where = `Hole ${g.hole + 1} of ${g.holes.length}, par ${HOLES[rules.holeOf(g)].par}`;
    if (rules.computerTurn(g)) return `${where}: ${g.players[g.turn].name} is putting`;
    const seat = rules.turnOf(g);
    return ctx.you(seat) ? `${where}: pull back from your ball and let go` : `${where}: ${name(g, seat, ctx)} putts`;
  },
  result: rules.result,
  view,
  demo,
};
