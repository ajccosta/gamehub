// Desenrasca (Portuguese for "work it out", with "desenha", draw, in it): the hub-facing module (see
// games/index.js for the shape). The draw-and-guess party game in teams, playable on one shared screen;
// the drawing itself is Rabisco's.
import { SETTINGS, newGame, act, tick, removePlayer, turnOf, teamOf, mates, ranking, winners } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { scope, who } from "../../i18n.js";

const { t } = scope("desenrasca");

export default {
  id: "desenrasca",
  name: "Desenrasca",
  category: "together",
  added: "2026-12-24",
  emoji: "🎨",
  icon,
  tagline: "Draw and guess in teams on one screen: the others look away while you read the word.",
  minPlayers: 4,
  maxPlayers: 12,
  hands: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone can play on <b>one screen</b>. The teams take turns: one player draws and their team guesses <b>out loud</b>. Nobody types. The players in the list go to the teams in turn: first, second, first, second…",
    "The screen names who draws. Everyone else <b>looks away</b> while it counts down; then the word shows for a few seconds, only for the drawer. Once it's hidden again, everyone looks and the drawing time starts.",
    "Draw the word: no letters, numbers or talking. If your team says it, press <b>Guessed it</b> for one point. You can also pass. Then everyone sees the word.",
    "Forgot the word? <b>See the word</b> stops the time, and the others look away again.",
    "In a round each team draws as many times as the biggest team has players. The team with the most points after the last round wins.",
    "With more devices, the drawing shows on all of them. If you're the only player on yours, the word shows only there and nobody has to look away.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act,
  tick,
  removePlayer,
  turnOf,
  score: (g, i) => String(g.scores[teamOf(g, i)]),
  note(g, i) {
    if (g.done || g.players[i].out) return "";
    const team = t("Team {n}", { n: teamOf(g, i) + 1 });
    return i !== g.drawer || g.over ? team : `${team} · ${g.phase === "between" ? t("draws next") : t("drawing")}`;
  },
  status(g) {
    if (g.done) return t("Game over");
    const v = { name: g.players[g.drawer].name, n: teamOf(g, g.drawer) + 1 };
    if (g.phase === "between") return g.over ? t("That was the last drawing") : t("{name} draws next, for team {n}", v);
    if (g.phase === "draw") return t("{name} is drawing: team {n}, say what it is!", v);
    if (g.phase === "look") return t("Everyone can look!");
    return g.alone ? t("{name} is reading the word", v) : t("Look away, everyone but {name}!", v);
  },
  result(g) {
    if (!g.done) return null;
    const best = ranking(g), tie = best.length > 1 && g.scores[best[0]] === g.scores[best[1]];
    return { winners: winners(g), title: tie ? t("It's a tie!") : t("Team {n} won!", { n: best[0] + 1 }), lines: best.map(k =>
      t("Team {n} ({names}): {pts}", { n: k + 1, names: mates(g, k).map(i => who(g.players[i].name)).join(", "), pts: g.scores[k] })) };
  },
  view,
  demo,
};
