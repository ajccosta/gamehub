// Rabisco (Portuguese for doodle): the hub-facing module (see games/index.js for the shape). A
// draw-and-guess party game in the manner of skribbl.io and Draw Something.
import { SETTINGS, newGame, act, tick, removePlayer, turnOf, hasGot, isGuesser, teamOf, winners, TEAMS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { scope, who } from "../../i18n.js";

const { t } = scope("rabisco");
const team = (g, i) => t("Team {n}", { n: teamOf(g, i) + 1 });
const doing = (g, i) => i === g.drawer ? t("drawing") : hasGot(g, i) ? t("got it") : "";

export default {
  id: "rabisco",
  name: "Rabisco",
  category: "together",
  added: "2026-12-22",
  emoji: "✏️",
  icon,
  tagline: "One draws, the rest race to guess the word.",
  minPlayers: 2,
  maxPlayers: 10,
  hands: true,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone draws once a round. On your turn, pick one of <b>three words</b> and draw it: no letters or numbers.",
    "The others type <b>guesses</b> while you draw; capitals, accents and punctuation don't matter. Wrong guesses show to everyone, and only you are told when yours is <b>close</b>. Letters of the word appear as time runs.",
    "A right guess scores 300 points at the start, down to 100 at the end. The drawer scores up to 200, by how many players guessed it.",
    "The turn ends when everybody has it or time runs out. The highest score after the last round wins.",
    "<b>Teams</b> (4 players or more): every other player in the list is on the same team. The teams take turns; only the drawer's own team guesses, and the first right guess ends the turn and scores its points for the team.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf,
  score: (g, i) => String(g.scores[i]),
  note: (g, i) => g.done || g.players[i].out ? "" : [g.teams && team(g, i), doing(g, i)].filter(Boolean).join(" · "),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const mine = ctx.mine.includes(g.drawer), name = g.players[g.drawer].name;
    if (g.phase === "pick") return mine ? t("Your turn to draw: pick a word") : t("{name} is picking a word…", { name });
    if (g.phase === "reveal") return t("The word was “{word}”", { word: g.word });
    if (mine) return t("Draw your word");
    if (ctx.mine.length && !ctx.mine.some(i => isGuesser(g, i))) return t("{name} is drawing for the other team", { name });
    return ctx.mine.some(i => hasGot(g, i)) ? t("You got it!") : t("{name} is drawing: what is it?", { name });
  },
  result(g) {
    if (!g.done) return null;
    if (g.teams) {
      const sides = Array.from({ length: TEAMS }, (_, k) => g.players.map((_, i) => i).filter(i => teamOf(g, i) === k));
      const won = winners(g), tie = new Set(won.map(i => teamOf(g, i))).size > 1;
      return { winners: won, title: tie ? t("The teams tied!") : t("Team {n} won!", { n: teamOf(g, won[0]) + 1 }), lines: sides.sort((a, b) => g.scores[b[0]] - g.scores[a[0]]).map(side =>
        t("{team} ({names}): {n}", { team: team(g, side[0]), names: side.map(i => who(g.players[i].name)).join(", "), n: g.scores[side[0]] })) };
    }
    const ranked = g.players.map((_, i) => i).sort((a, b) => g.scores[b] - g.scores[a]);
    return { winners: winners(g), lines: ranked.map(i => {
      const v = { name: g.players[i].name, n: g.scores[i] };
      return g.players[i].out ? t("{name}: {n} (left)", v) : t("{name}: {n}", v);
    }) };
  },
  view,
  sounds: SOUNDS,
  demo,
};
