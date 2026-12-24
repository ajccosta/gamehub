// Lissabonne: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, FOLLOWERS, newGame, act, removePlayer } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("lissabonne");

export default {
  id: "lissabonne",
  name: "Lissabonne",
  category: "board",
  emoji: "🏰",
  // A tile: a city across the top with its shield, a road running out of it, field around.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="3" fill="#7fae4f" stroke="rgb(0 0 0 / .2)" stroke-width="1.5"/>
    <path d="M16 30V17" stroke="#5e5a4e" stroke-width="6"/><path d="M16 30V17" stroke="#efe6cf" stroke-width="3.5"/>
    <path d="M2 5a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v4Q16 19 2 9z" fill="#c98b4d" stroke="#7a4e25" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M13.5 4.5h5V7q0 2.6-2.5 3.6Q13.5 9.6 13.5 7z" fill="#2f6fd1" stroke="#fff" stroke-width="1"/></svg>`,
  tagline: "Lay tiles, build cities and roads, claim them.",
  minPlayers: 2,
  maxPlayers: 5,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Each turn, <b>place the tile you drew</b> next to the map so every edge matches: city to city, road to road, field to field. Tap a glowing square, tap again to turn the tile, then confirm.",
    `Then you may put one of your ${FOLLOWERS} <b>followers</b> on a city, road, cloister or field of that tile, if nobody already holds that city, road or field.`,
    "A finished <b>road</b> scores 1 a tile, a finished <b>city</b> 2 a tile and 2 a shield, a <b>cloister</b> with all 8 squares around it filled 9. The most followers on it take the points (ties all score), and the followers come back.",
    "When the tiles run out, unfinished roads, cities (half) and cloisters score what they have, and each <b>field</b> pays its farmers 3 for every finished city it borders. Most points wins.",
  ],
  settings: SETTINGS,
  newGame: (players, settings) => newGame(players, settings),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(g.players[i].score),
  note: (g, i) => g.players[i].out ? "" : `${g.players[i].left} ♟`,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const p = g.players[g.turn], left = t("{n} {n|tile|tiles} left", { n: g.deck.length + 1 }), place = g.phase === "place", name = p.name;
    if (!ctx.mine.includes(g.turn)) return (place ? t("{name} is placing a tile…", { name }) : t("{name} is choosing where to put a follower…", { name })) + ` · ${left}`;
    if (ctx.you(g.turn)) return (place ? t("Your turn: place the tile") : t("Your turn: put a follower on the tile, or skip")) + ` · ${left}`;
    return (place ? t("{name}'s turn: place the tile", { name }) : t("{name}'s turn: put a follower on the tile, or skip", { name })) + ` · ${left}`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((_, i) => i).filter(i => !g.players[i].out).sort((a, b) => g.players[b].score - g.players[a].score);
    return { winners: g.winners, lines: ranked.map(i => t("{name}: {n} points", { name: g.players[i].name, n: g.players[i].score })) };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
