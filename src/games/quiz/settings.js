// What the lobby asks. Each quiz type has its own on/off setting, made from types.js; setup.js shows them as tiles.
import { TYPES } from "./types.js";
import { choice } from "../rabisco/deck.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("quiz");

const LEVEL_NAMES = { mixed: msg("Mixed"), easy: msg("Easy"), medium: msg("Medium"), hard: msg("Hard") };
export const typeKey = id => "t_" + id;
export const picked = st => TYPES.filter(x => st[typeKey(x.id)]);

export const BASICS = [
  choice("questions", "Questions", 10, [5, 10, 15, 20, 30], n => t("{n} questions", { n })),
  choice("secs", "Time to answer", 20, [10, 15, 20, 30, 45], n => t("{n} s to answer", { n })),
  choice("level", "Difficulty", "mixed", Object.keys(LEVEL_NAMES), id => tr(LEVEL_NAMES[id])),
];
const ofType = (x, i) => ({
  key: typeKey(x.id), label: x.name.k, group: "Quizzes", def: 1, options: () => [[1, t("On")], [0, t("Off")]],
  // One line for them all, on the first.
  summary(v, n, st) {
    const on = picked(st).length;
    return i ? "" : !on || on === TYPES.length ? t("all {n} quizzes", { n: TYPES.length }) : t("{n} {n|quiz|quizzes}", { n: on });
  },
});
export const SETTINGS = [...BASICS, ...TYPES.map(ofType)];
