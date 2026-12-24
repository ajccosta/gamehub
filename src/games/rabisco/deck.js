// Dealing out the words of words.js, and the settings that pick them, for every game that draws.
import { LANGS, LEVELS } from "./words.js";
import { scope, language } from "../../i18n.js";

const { tr } = scope("rabisco");

export const choice = (key, label, def, values, text) =>
  ({ key, label, def, options: () => values.map(v => [v, text(v)]), summary: text });
export const WORD_SETTINGS = [
  // The lobby starts on the host's own language; where there's no page, and so no host, on the first.
  Object.defineProperty(choice("lang", "Words", 0, LANGS.map((_, i) => i), i => tr(LANGS[i].name)), "def",
    { enumerable: true, get: () => typeof document === "undefined" ? 0 : Math.max(0, LANGS.findIndex(l => l.id === language())) }),
  choice("level", "Difficulty", 0, LEVELS.map((_, i) => i), i => tr(LEVELS[i].name)),
];

// The same shuffle on every device, from a seed.
export function shuffle(list, seed) {
  const a = list.slice();
  const rand = () => {
    let t = (seed = (seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const newSeed = now => Math.floor(Math.abs(now || 0)) % 2147483646 + 1;

// The words offered in a turn, from the lists the level names. Each list is shuffled once and dealt out in
// order, so no word comes back until all have been offered.
export function deal({ lang, level }, seed, turn) {
  const { from } = LEVELS[level] || LEVELS[0], seen = {};
  return from.map(name => {
    const words = LANGS[lang][name], n = from.filter(f => f === name).length, k = turn % Math.floor(words.length / n) * n;
    seen[name] = (seen[name] ?? -1) + 1;
    return shuffle(words, seed)[k + seen[name]];
  });
}
