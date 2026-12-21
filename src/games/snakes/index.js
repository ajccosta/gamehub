// Snakes and Ladders: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, TWISTS, newGame, act, removePlayer, boardOf, choices, deltaOf } from "./rules.js";
import { ICON } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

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
  score: (g, i) => g.tokens[i].map(x => x === N(g) ? "home" : x ? String(x) : "start").join(" · "),
  status(g, ctx) {
    if (g.done) return "Game over";
    const p = g.players[g.turn], mine = ctx.mine.includes(g.turn), l = g.last;
    const name = i => ctx.you(i) ? "You" : g.players[i].name;
    let before = "";
    if (l && l.type === "move") {
      before = l.jump === "ladder" ? `${name(l.seat)} climbed to ${l.to}! ` : l.jump === "snake" ? `${name(l.seat)} slid down to ${l.to}. ` : "";
      if (l.delta < 0) before = `Doubles: ${name(l.seat)} went back ${-l.delta}${l.to !== l.land ? ", then slid to " + l.to : ""}. `;
      for (const d of l.duels) {
        const [a, b] = d.rolls[d.rolls.length - 1], lost = d.loser[0];
        before += `Duel, ${a} to ${b}: ${name(lost)} went ${d.head ? `down the snake at ${d.head} to ${d.to}` : "back to the start"}. `;
      }
    }
    if (!mine) return `${before}Waiting for ${p.name}…`;
    if (g.dice === null) return `${before}${ctx.you(g.turn) ? "Your" : p.name + "'s"} turn: roll`;
    const n = choices(boardOf(g), g.tokens[g.turn]).length, d = deltaOf(g.dice);
    return `${before}Rolled ${g.dice.join(" and ")} (${d < 0 ? "back " + -d : "+" + d}): pick one of ${n} counters`;
  },
  result(g) {
    if (!g.done) return null;
    const left = (i) => g.tokens[i].reduce((a, x) => a + N(g) - x, 0);
    const ranked = g.players.map((p, i) => [p, i]).sort((a, b) => left(a[1]) - left(b[1]));
    return {
      winners: g.winner >= 0 ? [g.winner] : [],
      lines: ranked.map(([p, i]) => `${p.name}: ${i === g.winner ? "home" : `${left(i)} squares to go`}${p.out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
