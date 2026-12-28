// Table tennis: phones are the paddles and a tablet shows the table (see games/index.js for the
// shape, ./TRY.md for how to try it).
import { newGame, act, tick, removePlayer, net, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, who } from "../../i18n.js";

const { t } = scope("tabletennis");

export default {
  id: "tabletennis",
  name: "Table Tennis",
  category: "action",
  sub: "3d",
  added: "2026-12-25",
  emoji: "🏓",
  icon,
  tagline: "Your phone is the paddle: move it like one, and watch the ball on the big screen.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Open the room on a tablet or laptop: it shows the table. Each player joins with a <b>phone</b>, which is their paddle.",
    "<b>Hold the phone firmly</b>, at the bottom, with a clear space around you. Its back is the side that hits the ball.",
    "<b>On your serve</b>, hold the phone still, then lift it sharply: that throws the ball up. Swing as it comes down to the ring, about a second later. The phone has buttons that throw it, or serve, for you, and a ball you don't hit is caught, to throw again.",
    "<b>Carry the paddle to the ring</b> with your arm and swing through the ball as the ring closes: where the paddle is, how fast it goes and how you tilt it make the shot. Held still, it blocks.",
    "A swing that brushes <b>up</b> the ball gives it topspin, which pulls it down on to the table, so you can hit harder; brushing <b>down</b> gives backspin. Too hard goes long and too softly goes in the net. On a serve, a quicker lift throws the ball higher.",
    "Whoever sends the ball into the net or off the table, or doesn't get to it, loses the point. Two points clear at the target wins.",
    "Alone, you play the <b>computer</b>; add one in the lobby to pick how well it plays.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  shared: net,
  removePlayer: (g, seat, now) => removePlayer(g, seat, now),
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  onePerDevice: true,
  bigScreen: true,
  stageFullscreen: {},
  recording: false,
  status: g => t("{a} against {b}, first to {target}", { a: who(g.players[0].name), b: who(g.players[1].name), target: g.target }),
  result(g) {
    if (!g.done) return null;
    const w = g.winner, computer = g.players[w].computer;
    return {
      winners: computer ? [] : [w], ...(computer && { title: t("The computer wins") }),
      lines: [w, 1 - w].map(i => [g.players[i], i]).map(([p, i]) => t("{name}: {n}", { name: who(p.name), n: g.score[i] }) + (p.out ? t(" (left)") : "")),
    };
  },
  view, demo, ai,
};
