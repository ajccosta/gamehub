// Cinfães: the hub-facing module (see games/index.js for the shape). Five dice and a sheet of boxes.
import { SETTINGS, UPPER_GOAL, UPPER_BONUS, JOKER_BONUS, MAX_ROLLS, boxById, newGame, act, removePlayer, total } from "./rules.js";
import { ICON, die, boxPic } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const inline = svg => `<span class="cf-inline">${svg}</span>`;
const box = id => inline(boxPic(boxById(id)));

export default {
  id: "cinfaes",
  name: "Cinfães",
  category: "dice",
  emoji: "🎲",
  icon: ICON,
  tagline: "Five dice, three rolls, thirteen boxes: fill them well.",
  minPlayers: 1,
  maxPlayers: 6,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    `On your turn, <b>roll five dice</b> ${inline([5, 5, 2, 5, 3].map(v => die(v)).join(""))} up to <b>three times</b>. Between rolls, tap the dice you want to keep. Then write the result in one of your open boxes, even if it scores zero there. Each box is used once.`,
    `<b>Ones to sixes</b> ${box("n1")}${box("n6")} score the sum of that face. Get ${UPPER_GOAL} or more there (three of each) for <b>${UPPER_BONUS} more</b>.`,
    `<b>Three</b> ${box("three")} and <b>four of a kind</b> ${box("four")} and <b>chance</b> ${box("chance")} score the sum of all five dice. A <b>full house</b> ${box("full")} (three and two) is 25, a <b>small straight</b> ${box("small")} (four in a row) 30, a <b>large straight</b> ${box("large")} (five in a row) 40, and <b>five of a kind</b> ${box("five")} 50.`,
    `Once your five of a kind box is filled, another five of a kind is a <b>joker</b>: <b>${JOKER_BONUS} more</b> if that box holds its 50. Write it in that face's own box if it's open; if not, in any lower box, where it counts as a full house or a straight too; if those are full, it's a zero in another box. (A setting turns this off.)`,
    "When every box is full, the highest total wins. The quick game leaves out ones to sixes: seven turns each.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(total(g, i)),
  status(g, ctx) {
    if (g.done) return "Game over";
    const p = g.players[g.turn], l = g.last;
    let before = "";
    if (l && l.type === "score") before = `${ctx.you(l.seat) ? "You" : g.players[l.seat].name} scored ${l.pts + l.extra} in ${boxById(l.box).name.toLowerCase()}. `;
    if (!ctx.mine.includes(g.turn)) return `${before}Waiting for ${p.name}…`;
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    if (!g.dice) return `${before}${who} turn: roll`;
    return `${who} turn: ${g.rolls < MAX_ROLLS ? "keep dice and roll again, or pick a box" : "pick a box"}`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, i) => i).sort((a, b) => g.players[a].out - g.players[b].out || total(g, b) - total(g, a));
    return {
      winners: g.winners,
      lines: ranked.map(i => `${g.players[i].name}: ${total(g, i)}${g.players[i].out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
