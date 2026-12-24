// The High Way: the hub-facing module (see games/index.js for the shape).
import { newGame, act, removePlayer, winners, MAX_PLAYERS, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { setup } from "./setup.js";
import { demo } from "./demo.js";
import { scope, who } from "../../i18n.js";

const { t, tr } = scope("highway");

export default {
  id: "highway",
  name: "The High Way",
  category: "action",
  sub: "3d",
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
  recording: false,   // the race runs in a frame of its own: the state only knows who's in it
  // Its pause and camera buttons run along the top right, the map is top left, and the pedals and
  // steering take the bottom: the exit goes under pause, which grows with the screen's area.
  stageFullscreen: { exitTop: "calc(6vmin + 5.5vmax)" },
  status(g) {
    if (g.error) return tr(g.error);
    if (g.done) return t("Race over");
    return g.room === null ? t("Setting up the race") : t("Racing");
  },
  result(g) {
    if (!g.done) return null;
    return { winners: winners(g), ...(g.error && { title: t("No race") }), lines: (g.places || []).map(who) };
  },
  view,
  demo,
};
