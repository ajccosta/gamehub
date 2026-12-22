// Pool: the hub-facing module (see games/index.js for the shape). 8-ball, 9-ball or snooker, picked
// in the lobby; each is one entry in rules.js's VARIANTS.
import { newGame, act, removePlayer, SETTINGS, VARIANTS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, who } from "../../i18n.js";

const { t, tr } = scope("pool");

export default {
  id: "pool",
  name: "Pool",
  category: "action",
  emoji: "🎱",
  icon,
  tagline: "Pull back, aim, pot: 8-ball, 9-ball or snooker.",
  minPlayers: 2,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "On your turn, <b>press anywhere and pull away from the white</b>: the cue points through it, and the further you pull the harder you hit. A guide shows the first ball you'll touch and where it goes. Let go to strike, or come back to cancel. Tap the little white ball to put <b>follow</b> (top) or <b>draw</b> (bottom) on it.",
    "<b>8-ball</b>: after the break, the first ball you pot makes your group, solids or stripes. Pot all of yours, then the 8. Pot the 8 early, or with a foul, and you lose. <b>9-ball</b>: always hit the lowest ball first; whoever pots the 9 legally wins.",
    "<b>Snooker</b>: pot a red (1 point), then a colour (2–7, put back on its spot), and so on; when the reds are gone, the colours in order. A foul gives your opponent at least 4.",
    "You keep shooting while you pot legally. After a foul (the white in, the wrong ball first, nothing hit, or no ball reaching a cushion) the other player has the white in hand: drag it where they like.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => VARIANTS[g.variant].score(g, i),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const V = VARIANTS[g.variant], mine = ctx.mine.includes(g.turn) && !g.players[g.turn].computer;
    const what = { game: V.name, target: V.target(g, g.turn) };
    if (!mine) return t("{game}, {target}: waiting for {name}…", { ...what, name: g.players[g.turn].name });
    return g.inHand ? t("{game}, {target}: place the white, then pull back from the white to shoot", what)
      : t("{game}, {target}: pull back from the white to shoot", what);
  },
  result(g) {
    if (!g.done) return null;
    const V = VARIANTS[g.variant], w = g.winner, line = i => V.score(g, i);
    // A ranking, winner first; how it ended goes on the line of whoever ended it.
    const ender = g.conceded !== undefined ? g.conceded : g.last ? g.last.seat : -1;
    const why = g.conceded !== undefined ? t("conceded") : g.last && tr(g.last.text);
    const order = w >= 0 ? [w, 1 - w] : [0, 1];
    return {
      winners: w >= 0 ? [w] : [],
      lines: order.map(i => { const p = g.players[i];
        return `${who(p.name)}${line(i) ? ": " + line(i) : ""}${i === ender && why ? ` (${why.replace(/[.!]$/, "").toLowerCase()})` : ""}${p.out ? t(" (left)") : ""}`; }),
    };
  },
  view,
  demo,
  ai,
};
