// The soccer games, hub-facing (see games/index.js for the shape): Soccer, run about in real time with
// a device each, and Button Soccer, flicking discs in turns, devices shared or not.
import * as live from "./rules.js";
import * as flick from "./flick.js";
import { icon, flickIcon } from "./art.js";
import { view } from "./view.js";
import { view as flickView } from "./flickview.js";
import { demo, flickDemo } from "./demo.js";

const css = new URL("./style.css", import.meta.url).href;
const name = (g, i, ctx) => ctx && ctx.you(i) ? "You" : g.players[i].name;
// Both games: seat i plays for team i % 2; the result lists each team's goals.
function result(g, members) {
  if (!g.done) return null;
  const w = g.winner, winners = members(g, w);
  return {
    winners,
    ...(!winners.length && { title: "The computer wins" }),
    lines: [0, 1].map(t => `${members(g, t).map(i => g.players[i].name).join(", ") || "Computer"}: ${g.score[t]}`),
  };
}
const liveMembers = (g, team) => g.players.map((_, i) => i).filter(i => i % 2 === team && !g.players[i].out);

export default {
  id: "soccer",
  name: "Soccer",
  category: "action",
  emoji: "⚽",
  icon,
  tagline: "Run, pass and shoot, up to five a side, a phone each.",
  minPlayers: 1,
  maxPlayers: 10,
  onePerDevice: true,
  css,
  rules: [
    "Each person runs one <b>player</b> on their own phone or computer: drag a finger, move the mouse or use the arrow keys. Touch the <b>ball</b> to dribble it; tap, click or press space beside it to <b>kick</b>.",
    "Players take turns joining the two teams. Every place nobody plays is the <b>computer's</b>, keeper included, so you can play one person against a full team.",
    "After a goal everyone lines up again and the ball waits on the centre spot. First to the number of goals set in the lobby wins.",
  ],
  settings: live.SETTINGS,
  newGame: (players, settings, now) => live.newGame(players, settings, now),
  act: (g, seat, a, now) => live.act(g, seat, a, now),
  tick: live.tick,
  removePlayer: live.removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.score[i % 2]),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Full time";
    const playing = ctx.mine.some(i => live.discOf(g, i) >= 0);
    return playing ? `First to ${g.target}: run at the ball, tap beside it to kick` : `${g.size} a side, first to ${g.target}`;
  },
  result: g => result(g, liveMembers),
  view,
  demo,
};

export const buttonSoccer = {
  id: "buttonsoccer",
  lang: "soccer",   // both games' words are in this folder's lang/
  name: "Button Soccer",
  category: "action",
  emoji: "🔘",
  icon: flickIcon,
  tagline: "Flick your discs at the ball, one turn at a time.",
  minPlayers: 1,
  maxPlayers: 10,
  css,
  rules: [
    "On your turn, press on one of your team's <b>discs</b>, pull back and let go to flick it. Everything it hits rolls on, the <b>ball</b> too.",
    "Hit the ball with the disc you flicked and you flick again, up to three times; otherwise it's the other team's turn. A team's people take its turns in rotation.",
    "Alone, you play the <b>computer</b>. Several people can share one phone. First to the number of goals set in the lobby wins.",
  ],
  settings: flick.SETTINGS,
  newGame: (players, settings, now) => flick.newGame(players, settings, now),
  act: (g, seat, a, now) => flick.act(g, seat, a, now),
  tick: flick.tick,
  removePlayer: flick.removePlayer,
  turnOf: flick.turnOf,
  score: (g, i) => String(g.score[i % 2]),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Full time";
    const seat = flick.turnOf(g);
    if (seat < 0) return "The computer is flicking";
    const again = g.flicks ? ` (flick ${g.flicks + 1} of ${flick.FLICKS})` : "";
    return ctx.you(seat) ? `Your flick${again}: pull back from a disc and let go` : `${name(g, seat, ctx)} flicks${again}`;
  },
  result: g => result(g, (g, team) => g.members[team]),
  view: flickView,
  demo: flickDemo,
};
