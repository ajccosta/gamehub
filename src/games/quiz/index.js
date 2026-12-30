// The Quiz: the hub-facing module (see games/index.js for the shape). Many kinds of quiz in one game, all from the one
// table in types.js; everybody answers the same question at the same time, against the clock.
import { newGame, act, tick, removePlayer, redact, ranking, winners, active } from "./rules.js";
import { SETTINGS } from "./settings.js";
import { typeById } from "./types.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { setup } from "./setup.js";
import { SOUNDS } from "./sounds.js";
import { ai } from "./ai.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("quiz");

export default {
  id: "quiz",
  name: "Quiz",
  category: "together",
  added: "2026-12-30",
  emoji: "❓",
  icon,
  tagline: "Flags, maps, animals, sums: everyone answers at once.",
  minPlayers: 2,
  maxPlayers: 12,
  hands: true,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone gets the <b>same question at the same time</b> and answers on their own screen. Nobody sees your answer until the question closes: when all have answered, or time runs out.",
    "A right answer scores up to 1000 points: half for being right, the rest for being <b>fast</b>. An answer can't be changed.",
    "Where you put things in order or pick several, a partly right answer scores part of the points.",
    "For places on the map, years and other big numbers, speed doesn't matter: the nearer the better, and the <b>closest</b> gets 500 more.",
    "Some flags are uncovered <b>bit by bit</b>: the sooner you dare, the more it pays.",
    "Choose in the lobby which quizzes the questions come from. The most points after the last question wins.",
  ],
  settings: SETTINGS,
  setup,
  newGame, act, tick, removePlayer, redact,
  turnOf: () => -1,
  ai,
  score: (g, i) => String(g.scores[i]),
  note: (g, i) => g.done || g.players[i].out || g.phase !== "ask" || !g.answers[i] ? "" : t("answered"),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const name = tr(typeById(g.type).name);
    if (g.phase === "ready") return t("Next: {quiz}", { quiz: name });
    if (g.phase === "reveal") return t("The answers are in");
    if (!ctx.mine.some(i => !g.players[i].out)) return t("{n} of {all} answered", { n: active(g).filter(i => g.answers[i]).length, all: active(g).length });
    return ctx.mine.some(i => !g.players[i].out && !g.answers[i]) ? t("Answer the question") : t("Your answer is in");
  },
  result(g) {
    if (!g.done) return null;
    return { winners: winners(g), lines: ranking(g).map(i => {
      const v = { name: g.players[i].name, n: g.scores[i] };
      return g.players[i].out ? t("{name}: {n} (left)", v) : t("{name}: {n}", v);
    }) };
  },
  view,
  sounds: SOUNDS,
  demo,
};
