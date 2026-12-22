// Touch Hockey: FlipSide5's iPhone air hockey, the hub-facing module (see games/index.js for the shape).
// The hub's own Air Hockey stays beside it; this one keeps the original's table, physics and themes.
import { newGame, act, tick, removePlayer, TARGETS, LEVELS } from "./rules.js";
import { icon, THEMES } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const name = (g, i, ctx) => ctx && ctx.you(i) ? "You" : g.players[i].name;

export const SETTINGS = [
  { key: "target", label: "Points to win", def: 7, options: () => TARGETS.map(v => [v, String(v)]), summary: v => `first to ${v}` },
  // Settings are numbers, so the table is its place in THEMES; the game keeps the theme's id.
  { key: "theme", label: "Table", def: 0, options: () => THEMES.map((t, i) => [i, t.name]), summary: v => (THEMES[v] || THEMES[0]).name.toLowerCase() + " table" },
];

export default {
  id: "touchhockey",
  name: "Touch Hockey",
  category: "action",
  emoji: "🥅",
  icon,
  tagline: "The iPhone classic: big paddles, a puck that hardly slows, six tables.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("../airhockey/style.css", import.meta.url).href,
  rules: [
    "Drag your <b>paddle</b> round your half (on a phone it sits a little ahead of your finger, so you can see it) and knock the <b>puck</b> into the goal at the far end. It bounces off the rim and off the goal posts.",
    "The puck hardly slows down: it keeps most of its speed off your paddle, takes on more the faster you swing, and loses a fifth of it off the rim. After a goal it drifts back towards whoever let it in.",
    `First to the points set in the lobby wins. Alone, you play the <b>computer</b>: ${LEVELS.map(l => l.name.toLowerCase()).join(", ")}, each guarding a narrower goal than the one before, as in the original. Two players on one phone each take an end.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, { ...settings, theme: (THEMES[settings.theme] || THEMES[0]).id }, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Game over";
    const sides = ctx.mine.filter(i => i < 2 && !g.robot[i]);
    return sides.length ? `First to ${g.target}: drag your paddle on your half` : `${name(g, 0)} against ${name(g, 1)}, first to ${g.target}`;
  },
  result(g) {
    if (!g.done) return null;
    const w = g.winner, computer = g.players[w].computer;
    return {
      winners: computer ? [] : [w],
      ...(computer && { title: "The computer wins" }),
      lines: g.players.map((p, i) => `${p.name}: ${g.score[i]}${p.out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
