// The Royal Game of Ur: the hub-facing module (see games/index.js for the shape).
import { newGame, act, removePlayer, movable, offCount, PIECES } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("ur");

export default {
  id: "ur",
  name: "Royal Game of Ur",
  category: "board",
  emoji: "🏺",
  // A rosette square: eight shell petals round a red eye, on lapis.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="5" fill="#2c4f9e"/>
    <circle cx="16" cy="16" r="11.5" fill="#f3ead3"/>
    <g fill="#2c4f9e">${[0, 45, 90, 135].map(a => `<ellipse cx="16" cy="16" rx="2.2" ry="10" transform="rotate(${a + 22.5} 16 16)"/>`).join("")}</g>
    <circle cx="16" cy="16" r="4.2" fill="#f3ead3"/><circle cx="16" cy="16" r="2.6" fill="#c8442f"/></svg>`,
  tagline: "Race seven pieces down the oldest board known.",
  minPlayers: 2,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Roll the <b>four dice</b>: each shows a mark or not, and you move one piece that many squares (0–4). A roll with no legal move passes the turn.",
    "Each player's <b>seven pieces</b> enter from the gap on their own side, run four squares to the corner, along the shared <b>middle row</b>, then back up two squares and off with an <b>exact</b> roll.",
    "Land on an opponent in the middle row to send it <b>home</b>. You can't land on your own piece.",
    "Landing on a <b>rosette</b> gives you <b>another roll</b>, and the middle rosette is <b>safe</b>: nobody can be taken there.",
    "First to bear off all seven wins.",
  ],
  settings: [],
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => `${offCount(g, i)}/${PIECES}`,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const p = g.players[g.turn], mine = ctx.mine.includes(g.turn), l = g.last;
    const before = l && l.type === "roll" && l.pass
      ? (ctx.you(l.seat) ? t("You rolled {n}: no move. ", { n: l.roll }) : t("{name} rolled {n}: no move. ", { name: g.players[l.seat].name, n: l.roll }))
      : l && l.type === "move" && l.again && l.seat === g.turn ? t("Rosette! ") : "";
    if (!mine) return before + t("Waiting for {name}…", { name: p.name });
    if (g.roll === null) return before + (ctx.you(g.turn) ? t("Your turn: roll the dice") : t("{name}'s turn: roll the dice", { name: p.name }));
    return movable(g).length === 1 ? t("Rolled {n}: move a piece (one choice)", { n: g.roll }) : t("Rolled {n}: move a piece", { n: g.roll });
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, i) => [p, i]).sort((a, b) => offCount(g, b[1]) - offCount(g, a[1]));
    return {
      winners: g.winner >= 0 ? [g.winner] : [],
      lines: ranked.map(([p, i]) => t("{name}: {n} of {total} borne off", { name: p.name, n: offCount(g, i), total: PIECES }) + (p.out ? t(" (left)") : "")),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
