// Cascais: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, ANIMAL, ANIMALS, HABITATS, newGame, act, removePlayer, scores } from "./rules.js";
import { view } from "./view.js";

const PHASE = { pick: "take a tile and a token", token: "place the token" };

export default {
  id: "cascais",
  name: "Cascais",
  emoji: "🦊",
  pickPlayer: true,  // everyone grows their own landscape: the player strip picks whose is shown
  stillBoard: true,  // hexes seen from above, panned and zoomed
  tagline: "Grow a landscape of habitats and fill it with wildlife.",
  minPlayers: 1,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Each turn, <b>take one of the four tile-and-token pairs</b> from the market. Put the tile next to your landscape (tap again to turn it), then put the token on one of your tiles showing that animal, or put it back.",
    `Five habitats (${Object.values(HABITATS).map(h => h.name.toLowerCase()).join(", ")}) and five animals (${ANIMAL.map(w => ANIMALS[w].icon).join(" ")}). Each tile holds one animal, and only one it shows.`,
    "Put an animal on a single-habitat <b>keystone</b> tile and you earn a <b>chestnut</b> 🌰. Spend one to take any tile with any token, or to swap any tokens in the market.",
    "If all four tokens in the market match they're swapped for free; if three match, you may swap those three once a turn.",
    "After 20 turns each: every animal scores by its <b>scoring card</b>, each habitat scores its largest <b>corridor</b> (tiles joined where the habitats meet), with a bonus for the largest of each among the players, and every chestnut is a point.",
  ],
  settings: SETTINGS,
  newGame: (players, settings) => newGame(players, settings),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(g.final ? g.final[i] : scores(g)[i].total),
  note: (g, i) => g.players[i].out ? "" : `${g.players[i].nature} 🌰`,
  status(g, ctx) {
    if (g.done) return "Game over";
    const p = g.players[g.turn], round = `turn ${p.turns + 1}/${g.turnsEach}`;
    if (!ctx.mine.includes(g.turn)) return `${p.name} is choosing… · ${round}`;
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    return `${who} turn: ${PHASE[g.phase]} · ${round}`;
  },
  result(g) {
    if (!g.done) return null;
    const sc = scores(g), ranked = g.players.map((_, i) => i).filter(i => !g.players[i].out).sort((a, b) => sc[b].total - sc[a].total || g.players[b].nature - g.players[a].nature);
    const tied = ranked.length > 1 && sc[ranked[0]].total === sc[ranked[1]].total;
    return {
      winners: g.winners,
      lines: [...ranked.map(i => {
        const s = sc[i], wild = ANIMAL.reduce((a, w) => a + s.animals[w], 0), land = Object.keys(HABITATS).reduce((a, h) => a + s.habitats[h] + s.bonus[h], 0);
        return `${g.players[i].name}: ${s.total} points (wildlife ${wild}, habitats ${land}, chestnuts ${s.nature})`;
      }), ...(tied ? ["Tied on points: the most chestnuts left wins."] : [])],
    };
  },
  view,
};
