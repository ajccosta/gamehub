// Snakes and Ladders: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, TWISTS, newGame, act, removePlayer, boardOf, choices, deltaOf } from "./rules.js";
import { ICON } from "./art.js";
import { view, diceText } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("snakes");

const N = g => g.size * g.size;

export default {
  id: "snakes",
  name: "Snakes and Ladders",
  category: "dice",
  emoji: "🐍",
  icon: ICON,
  tagline: "A new board every game: roll one die, or risk two.",
  minPlayers: 2,
  maxPlayers: 6,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Race your counter from the start up the winding board to the <b>last square</b>. Every game deals a <b>new board</b>, checked to take about as long as a board without snakes or ladders.",
    "Land at the foot of a <b>ladder</b> to climb it; land on a <b>snake's head</b> to slide down to its tail.",
    "Each turn, roll <b>one die</b> or <b>two</b> (unless the game is set to one): two move you by their sum, but <b>doubles move you back</b> that much (two 5s: back 10).",
    "With <b>more than one counter</b>, pick which to move; get them all home to win.",
    ...TWISTS.map(t => `<b>${t.name}</b> (twist${t.def ? ", on unless switched off" : ""}): ${t.hint}`),
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => g.tokens[i].map(x => x === N(g) ? t("home") : x ? String(x) : t("start")).join(" · "),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const p = g.players[g.turn], mine = ctx.mine.includes(g.turn), l = g.last;
    let before = "";
    if (l && l.type === "move") {
      const you = ctx.you(l.seat), v = { name: g.players[l.seat].name, n: Math.abs(l.delta), to: l.to };
      if (l.delta < 0) before = l.to !== l.land
        ? (you ? t("Doubles: You went back {n}, then slid to {to}.", v) : t("Doubles: {name} went back {n}, then slid to {to}.", v))
        : (you ? t("Doubles: You went back {n}.", v) : t("Doubles: {name} went back {n}.", v));
      else if (l.jump === "ladder") before = you ? t("You climbed to {to}!", v) : t("{name} climbed to {to}!", v);
      else if (l.jump === "snake") before = you ? t("You slid down to {to}.", v) : t("{name} slid down to {to}.", v);
      if (before) before += " ";
      for (const d of l.duels) {
        const [a, b] = d.rolls[d.rolls.length - 1], lost = d.loser[0], v = { a, b, name: g.players[lost].name, head: d.head, to: d.to };
        before += (d.head
          ? (ctx.you(lost) ? t("Duel, {a} to {b}: You went down the snake at {head} to {to}.", v) : t("Duel, {a} to {b}: {name} went down the snake at {head} to {to}.", v))
          : (ctx.you(lost) ? t("Duel, {a} to {b}: You went back to the start.", v) : t("Duel, {a} to {b}: {name} went back to the start.", v))) + " ";
      }
    }
    if (!mine) return before + t("Waiting for {name}…", { name: p.name });
    if (g.dice === null) return before + (ctx.you(g.turn) ? t("Your turn: roll") : t("{name}'s turn: roll", { name: p.name }));
    const count = choices(boardOf(g), g.tokens[g.turn]).length, d = deltaOf(g.dice), v = { dice: diceText(g.dice), n: Math.abs(d), count };
    return before + (d < 0 ? t("Rolled {dice} (back {n}): pick one of {count} counters", v) : t("Rolled {dice} (+{n}): pick one of {count} counters", v));
  },
  result(g) {
    if (!g.done) return null;
    const left = (i) => g.tokens[i].reduce((a, x) => a + N(g) - x, 0);
    const ranked = g.players.map((p, i) => [p, i]).sort((a, b) => left(a[1]) - left(b[1]));
    return {
      winners: g.winner >= 0 ? [g.winner] : [],
      lines: ranked.map(([p, i]) => i === g.winner ? t("{name}: home", { name: p.name })
        : p.out ? t("{name}: {n} {n|square|squares} to go (left)", { name: p.name, n: left(i) })
          : t("{name}: {n} {n|square|squares} to go", { name: p.name, n: left(i) })),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
