// Cascanoite: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, ANIMAL, ANIMALS, HABITATS, newGame, act, removePlayer, scores } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("cascais");

export default {
  id: "cascais",
  name: "Cascanoite",
  category: "board",
  emoji: "🦊",
  // A tile half forest, half river, with a salmon token on it.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M1.5 16 8.8 3.5h14.4L30.5 16z" fill="#2f7a43"/><path d="M1.5 16h29l-7.3 12.5H8.8z" fill="#3f86d4"/>
    <circle cx="16" cy="16" r="7.5" fill="#f6ecd2" stroke="#5b4a30" stroke-width="2"/>
    <path d="M11.5 16q4.2-4 8 0q-3.8 4-8 0zM19 16l3-2.6v5.2z" fill="#e0703a"/></svg>`,
  pickPlayer: true,  // everyone grows their own landscape: the player strip picks whose is shown
  tagline: "Grow a landscape of habitats and fill it with wildlife.",
  minPlayers: 1,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Each turn, <b>take one of the four tile-and-token pairs</b> from the market. Put the tile next to your landscape (tap again to turn it), then put the token on one of your tiles showing that animal, or put it back.",
    `Five habitats (${Object.values(HABITATS).map(h => h.name.k.toLowerCase()).join(", ")}) and five animals (${ANIMAL.map(w => ANIMALS[w].icon).join(" ")}). Each tile holds one animal, and only one it shows.`,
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
    if (g.done) return t("Game over");
    const p = g.players[g.turn], round = t("turn {n}/{total}", { n: p.turns + 1, total: g.turnsEach }), name = p.name, pick = g.phase === "pick";
    if (!ctx.mine.includes(g.turn)) return t("{name} is choosing…", { name }) + ` · ${round}`;
    if (ctx.you(g.turn)) return (pick ? t("Your turn: take a tile and a token") : t("Your turn: place the token")) + ` · ${round}`;
    return (pick ? t("{name}'s turn: take a tile and a token", { name }) : t("{name}'s turn: place the token", { name })) + ` · ${round}`;
  },
  result(g) {
    if (!g.done) return null;
    const sc = scores(g), ranked = g.players.map((_, i) => i).filter(i => !g.players[i].out).sort((a, b) => sc[b].total - sc[a].total || g.players[b].nature - g.players[a].nature);
    const tied = ranked.length > 1 && sc[ranked[0]].total === sc[ranked[1]].total;
    return {
      winners: g.winners,
      lines: [...ranked.map(i => {
        const s = sc[i], wild = ANIMAL.reduce((a, w) => a + s.animals[w], 0), land = Object.keys(HABITATS).reduce((a, h) => a + s.habitats[h] + s.bonus[h], 0);
        return t("{name}: {n} points (wildlife {wild}, habitats {land}, chestnuts {nuts})", { name: g.players[i].name, n: s.total, wild, land, nuts: s.nature });
      }), ...(tied ? [t("Tied on points: the most chestnuts left wins.")] : [])],
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
