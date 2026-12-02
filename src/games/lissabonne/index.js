// Lissabonne: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, FOLLOWERS, newGame, act, removePlayer } from "./rules.js";
import { view } from "./view.js";

export default {
  id: "lissabonne",
  name: "Lissabonne",
  emoji: "🏰",
  stillBoard: true,  // a map seen from above: turning it would only get in the way of panning it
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
    if (g.done) return "Game over";
    const p = g.players[g.turn], left = `${g.deck.length + 1} tile${g.deck.length ? "s" : ""} left`;
    if (!ctx.mine.includes(g.turn)) return `${p.name} is ${g.phase === "place" ? "placing a tile" : "choosing where to put a follower"}… · ${left}`;
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    return `${who} turn: ${g.phase === "place" ? "place the tile" : "put a follower on the tile, or skip"} · ${left}`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((_, i) => i).filter(i => !g.players[i].out).sort((a, b) => g.players[b].score - g.players[a].score);
    return { winners: g.winners, lines: ranked.map(i => `${g.players[i].name}: ${g.players[i].score} points`) };
  },
  view,
};
