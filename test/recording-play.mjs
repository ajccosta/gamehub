// Plays a game with its demo players into a recording, as a device would have kept it: for the tests,
// and for trying the player in a browser.
import { GameLog } from "../src/recording/log.js";

export const SEATS = n => Array.from({ length: n }, (_, i) => ({ name: "Player " + (i + 1), color: ["#d85a30", "#378add", "#5a9e3a", "#b45ad8"][i % 4], online: true }));
const seeded = seed => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

// {parts, last, start}: the log's texts, and the state the game ended (or was left) in.
export function playDemo(game, { players = 3, mine = [0], settings = {}, max = 4000, seed = 7, start = 1.7e12, limits, step = 250, every = 4 } = {}) {
  const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, players)), seats = SEATS(n), rand = seeded(seed);
  const chosen = { ...Object.fromEntries((game.settings || []).map(s => [s.key, s.def])), ...settings };
  const texts = [], log = new GameLog({ latest: !!game.view?.latest, limits, out: (i, text) => { texts[i] = text; } });
  let now = start, g = game.newGame(seats.map(({ name, color }) => ({ name, color })), chosen, now), states = 1;
  const keep = () => log.update({ seats, game: g }, mine, chosen, now);
  keep();
  for (let i = 1, refused = 0; !game.result(g) && states < max && refused < 3000; i++) {
    now += step;
    const was = g;
    if (i % every === 0) {
      const d = game.demo(g, rand), next = d && game.act(g, d.seat ?? game.turnOf(g), d.action, now);
      if (next) { g = next; refused = 0; } else refused++;
    }
    g = (game.tick && game.tick(g, now)) || g;
    if (g !== was) { keep(); states++; }
  }
  log.end(now);
  return { parts: texts.filter(Boolean), last: g, start, states, seats };
}
