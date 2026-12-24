// Cinfães: the hub-facing module (see games/index.js for the shape). Five dice and a sheet of boxes.
import { SETTINGS, UPPER_GOAL, UPPER_BONUS, JOKER_BONUS, MAX_ROLLS, boxById, newGame, act, removePlayer, total } from "./rules.js";
import { ICON, die, boxPic } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("cinfaes");

const inline = svg => `<span class="cf-inline">${svg}</span>`;
const box = id => inline(boxPic(boxById(id)));

export default {
  id: "cinfaes",
  name: "Cinfães",
  category: "dice",
  added: "2026-12-22",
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
    if (g.done) return t("Game over");
    const p = g.players[g.turn], l = g.last;
    let before = "";
    if (l && l.type === "score") {
      const n = l.pts + l.extra, box = tr(boxById(l.box).name).toLowerCase();
      before = ctx.you(l.seat) ? t("You scored {n} in {box}. ", { n, box }) : t("{name} scored {n} in {box}. ", { name: g.players[l.seat].name, n, box });
    }
    if (!ctx.mine.includes(g.turn)) return before + t("Waiting for {name}…", { name: p.name });
    const yours = ctx.you(g.turn), name = p.name;
    if (!g.dice) return before + (yours ? t("Your turn: roll") : t("{name}'s turn: roll", { name }));
    if (g.rolls < MAX_ROLLS) return yours ? t("Your turn: keep dice and roll again, or pick a box") : t("{name}'s turn: keep dice and roll again, or pick a box", { name });
    return yours ? t("Your turn: pick a box") : t("{name}'s turn: pick a box", { name });
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, i) => i).sort((a, b) => g.players[a].out - g.players[b].out || total(g, b) - total(g, a));
    return {
      winners: g.winners,
      lines: ranked.map(i => t("{name}: {n}", { name: g.players[i].name, n: total(g, i) }) + (g.players[i].out ? t(" (left)") : "")),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
