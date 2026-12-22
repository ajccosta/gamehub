// The High Way: the hub-facing module (see games/index.js for the shape).
import { newGame, act, removePlayer, winners, MAX_PLAYERS, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { setup } from "./setup.js";
import { demo } from "./demo.js";

export default {
  id: "highway",
  name: "The High Way",
  category: "action",
  emoji: "🏎️",
  icon,
  tagline: "Race down the motorway against your friends.",
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "A racing game of its own, played in the browser: everyone in the room lines up on the same track. It's a big download (about 15 MB) the first time.",
    "Steer with the arrow keys, or tilt and tap on a phone. First across the line wins.",
    "The host picks the track and the car everyone drives in the lobby, where you can see both.",
  ],
  settings: SETTINGS,
  setup,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => g.places ? (g.places.indexOf(g.players[i].name) + 1 || "–") + "" : "",
  onePerDevice: true,
  // Its pause and camera buttons run along the top right, the map is top left, and the pedals and
  // steering take the bottom: the exit goes under pause, which grows with the screen's area.
  stageFullscreen: { exitTop: "calc(6vmin + 5.5vmax)" },
  status(g) {
    if (g.error) return g.error;
    if (g.done) return "Race over";
    return g.room === null ? "Setting up the race" : "Racing";
  },
  result(g) {
    if (!g.done) return null;
    return { winners: winners(g), ...(g.error && { title: "No race" }), lines: g.places || [] };
  },
  view,
  demo,
};
