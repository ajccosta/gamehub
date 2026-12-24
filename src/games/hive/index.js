// Hive: the hub-facing module (see games/index.js for the shape).
import { newGame, act, removePlayer, besieged, queenDown, placeable, QUEEN_BY, SETTINGS } from "./rules.js";
import { BUG_ART, SIDES, hexPoints } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t } = scope("hive");

const onTile = (bug, seat, cx, cy, r) => `<polygon points="${hexPoints(cx, cy, r)}" fill="${SIDES[seat].fill}" stroke="${SIDES[seat].ink}" stroke-opacity=".4" stroke-width=".8"/>
  <svg x="${cx - r * .62}" y="${cy - r * .62}" width="${r * 1.24}" height="${r * 1.24}" viewBox="0 0 10 10" style="color:${SIDES[seat].ink}">${BUG_ART[bug]}</svg>`;

export default {
  id: "hive",
  name: "Hive",
  category: "board",
  emoji: "🐝",
  // The two queens' tiles side by side, the light one in front.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true">${onTile("ant", 1, 20.5, 11.5, 9.5)}${onTile("queen", 0, 11.5, 19.5, 10.5)}</svg>`,
  tagline: "Surround the other Queen Bee. The pieces are the board.",
  minPlayers: 2,
  maxPlayers: 2,
  stillBoard: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "There's no board: take turns to <b>place</b> a piece from your hand or <b>move</b> one already down. Win by <b>surrounding the other Queen Bee</b> on all six sides, with pieces of either colour.",
    "A new piece must touch your own colour and <b>not</b> the other's (except the very first two). Your Queen Bee must be down by your <b>fourth</b> turn, and nothing of yours moves until she is.",
    "<b>One hive</b>: no move may split the pieces in two, even for a moment. Pieces on the ground <b>slide</b>, and can't squeeze through a gap closed on both sides.",
    "Queen Bee: one step. Beetle: one step, and may climb on top of the hive, pinning what it covers. Grasshopper: jumps in a straight line over pieces. Spider: exactly three steps. Soldier Ant: any number of steps.",
    "Expansions: the Mosquito moves like any bug it touches; the Ladybug goes two steps over the hive and one down.",
    "If you can't do anything you pass. Both queens surrounded at once is a draw.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  // How hemmed in each player's queen is.
  score: (g, i) => queenDown(g, i) ? t("queen {n}/6", { n: besieged(g, i) }) : "",
  status(g, ctx) {
    if (g.done) return t("Game over");
    const p = g.players[g.turn], l = g.last;
    const before = l && l.passed !== undefined
      ? (ctx.you(l.passed) ? t("You can't move: passes. ") : t("{name} can't move: passes. ", { name: g.players[l.passed].name })) : "";
    if (!ctx.mine.includes(g.turn)) return before + t("Waiting for {name}…", { name: p.name });
    if (g.hand[g.turn].queen && g.turns[g.turn] === QUEEN_BY - 1) return before + t("Place your Queen Bee now");
    const yours = ctx.you(g.turn) && ctx.mine.length === 1, name = p.name;
    if (!queenDown(g, g.turn)) return before + (yours ? t("Your turn: place a piece") : t("{name}'s turn: place a piece", { name }));
    if (placeable(g, g.turn).length) return before + (yours ? t("Your turn: place or move a piece") : t("{name}'s turn: place or move a piece", { name }));
    return before + (yours ? t("Your turn: move a piece") : t("{name}'s turn: move a piece", { name }));
  },
  result(g) {
    if (!g.done) return null;
    return {
      winners: g.winner >= 0 ? [g.winner] : [],
      title: g.winner < 0 ? t("A draw") : undefined,
      lines: g.players.map((p, i) => t("{name}: queen {n} of 6 surrounded", { name: p.name, n: besieged(g, i) }) + (p.out ? t(" (left)") : "")),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
};
