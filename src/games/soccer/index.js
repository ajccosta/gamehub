// The soccer games, hub-facing (see games/index.js for the shape): Soccer, run about in real time with
// a device each, and Button Soccer, flicking discs in turns, devices shared or not.
import * as live from "./rules.js";
import * as flick from "./flick.js";
import { icon, flickIcon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS, BUTTON_SOUNDS } from "./sounds.js";
import { view as flickView } from "./flickview.js";
import { demo, flickDemo } from "./demo.js";
import { scope, many } from "../../i18n.js";

const { t: tx, msg } = scope("soccer");

const css = new URL("./style.css", import.meta.url).href;

// Both games: seat i plays for team i % 2; the result lists each team's goals.
function result(g, members) {
  if (!g.done) return null;
  const w = g.winner, winners = members(g, w);
  return {
    winners,
    ...(!winners.length && { title: tx("The computer wins") }),
    lines: [0, 1].map(t => {
      const m = members(g, t);
      return tx("{team}: {n}", { team: m.length ? many(m.map(i => g.players[i].name), ", ") : msg("Computer"), n: g.score[t] });
    }),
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
  watch: "own",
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
    if (g.done) return tx("Full time");
    const playing = ctx.mine.some(i => live.discOf(g, i) >= 0);
    return playing ? tx("First to {target}: run at the ball, tap beside it to kick", { target: g.target }) : tx("{n} a side, first to {target}", { n: g.size, target: g.target });
  },
  result: g => result(g, liveMembers),
  view,
  sounds: SOUNDS,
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
  watch: "own",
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
    if (g.done) return tx("Full time");
    const seat = flick.turnOf(g);
    if (seat < 0) return tx("The computer is flicking");
    const name = g.players[seat].name, k = g.flicks + 1, n = flick.FLICKS;
    if (ctx.you(seat)) return g.flicks ? tx("Your flick (flick {k} of {n}): pull back from a disc and let go", { k, n }) : tx("Your flick: pull back from a disc and let go");
    return g.flicks ? tx("{name} flicks (flick {k} of {n})", { name, k, n }) : tx("{name} flicks", { name });
  },
  result: g => result(g, (g, team) => g.members[team]),
  view: flickView,
  sounds: BUTTON_SOUNDS,
  demo: flickDemo,
};
