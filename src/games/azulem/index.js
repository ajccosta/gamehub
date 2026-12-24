// Azulém: the hub-facing module (see games/index.js for the shape).
import { newGame, act, removePlayer, bonuses, SETTINGS, BONUS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("azulem");

export default {
  id: "azulem",
  name: "Azulém",
  category: "board",
  emoji: "🟦",
  icon,
  pickPlayer: true, // everyone tiles their own wall: the player strip picks whose board is shown
  tagline: "Draft coloured tiles and lay a palace wall, row by row.",
  minPlayers: 2,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "On your turn, <b>take every tile of one colour</b> from one plate (the rest slide to the centre) or from the centre. The first to take from the centre also takes the <b>1</b> marker: it costs a floor space, but they start the next round.",
    "Put the tiles on one of your five <b>pattern lines</b> (holding 1 to 5): a line takes one colour, and not a colour already on that row of your wall. Tiles that don't fit fall to the <b>floor</b>, each space costing 1 to 3 points.",
    "When the plates and centre are empty, each full line moves one tile across to its row of the <b>wall</b>; it scores 1, or the length of the row and column of tiles it joins. Then the floor costs, and new tiles come out.",
    `The game ends after a round in which someone completes a row. Bonuses: ${BONUS.row} per complete row, ${BONUS.column} per column, ${BONUS.colour} per colour laid five times. Most points wins; ties go to the most complete rows.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(g.boards[i].score),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const v = { name: g.players[g.turn].name, n: g.round };
    if (!ctx.mine.includes(g.turn)) return t("{name} is choosing tiles… · round {n}", v);
    return ctx.you(g.turn) ? t("Your turn: take tiles of one colour, then pick a line · round {n}", v)
      : t("{name}'s turn: take tiles of one colour, then pick a line · round {n}", v);
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((_, i) => i).sort((a, b) => (g.players[a].out - g.players[b].out) || g.boards[b].score - g.boards[a].score);
    return {
      winners: g.winners,
      lines: ranked.map(i => {
        const x = { ...bonuses(g.boards[i].wall), name: g.players[i].name, n: g.boards[i].score };
        return g.players[i].out ? t("{name}: {n} {n|point|points} ({rows} {rows|row|rows}, {cols} {cols|column|columns}, {colours} {colours|colour|colours} complete) (left)", x)
          : t("{name}: {n} {n|point|points} ({rows} {rows|row|rows}, {cols} {cols|column|columns}, {colours} {colours|colour|colours} complete)", x);
      }),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
