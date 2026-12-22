// Rabisco (Portuguese for doodle): the hub-facing module (see games/index.js for the shape). A
// draw-and-guess party game in the manner of skribbl.io and Draw Something.
import { SETTINGS, newGame, act, tick, removePlayer, turnOf, hasGot, winners } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t } = scope("rabisco");

export default {
  id: "rabisco",
  name: "Rabisco",
  category: "together",
  emoji: "✏️",
  icon,
  tagline: "One draws, the rest race to guess the word.",
  minPlayers: 2,
  maxPlayers: 10,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone draws once a round. On your turn, pick one of <b>three words</b> and draw it: no letters or numbers.",
    "The others type <b>guesses</b> while you draw; capitals, accents and punctuation don't matter. Wrong guesses show to everyone, and only you are told when yours is <b>close</b>. Letters of the word appear as time runs.",
    "A right guess scores 300 points at the start, down to 100 at the end. The drawer scores up to 200, by how many players guessed it.",
    "The turn ends when everybody has it or time runs out. The highest score after the last round wins.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf,
  score: (g, i) => String(g.scores[i]),
  note: (g, i) => g.done || g.players[i].out ? "" : i === g.drawer ? t("drawing") : hasGot(g, i) ? t("got it") : "",
  status(g, ctx) {
    if (g.done) return t("Game over");
    const mine = ctx.mine.includes(g.drawer), name = g.players[g.drawer].name;
    if (g.phase === "pick") return mine ? t("Your turn to draw: pick a word") : t("{name} is picking a word…", { name });
    if (g.phase === "reveal") return t("The word was “{word}”", { word: g.word });
    if (mine) return t("Draw your word");
    return ctx.mine.some(i => hasGot(g, i)) ? t("You got it!") : t("{name} is drawing: what is it?", { name });
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((_, i) => i).sort((a, b) => g.scores[b] - g.scores[a]);
    return { winners: winners(g), lines: ranked.map(i => {
      const v = { name: g.players[i].name, n: g.scores[i] };
      return g.players[i].out ? t("{name}: {n} (left)", v) : t("{name}: {n}", v);
    }) };
  },
  view,
  demo,
};
