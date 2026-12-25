// Espinho: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("espinho");

export default {
  id: "espinho",
  name: "Espinho",
  category: "action",
  sub: "2d",
  added: "2026-12-24",
  emoji: "🏐",
  icon,
  tagline: "Beach volleyball for floppy puppets, with a spear for a net.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Run and jump with <b>WASD</b> or the <b>arrow keys</b>; down throws your legs at the floor. <b>Space</b> (or Enter) serves. There is no key to hit the ball: throw your whole body at it. On a phone there are buttons under the court.",
    "Send the ball over the <b>spear</b> and onto the sand on the other side. You may touch it at most <b>three times</b> before it goes over: your lamp turns red at three, and a fourth touch gives the point away. Walls count as part of the court.",
    "Whoever wins the point serves next, within six seconds. The server can't touch the ball again until the other side has.",
    "High on each side wall is a <b>button</b>. Hit it with the ball and a <b>bone-breaker</b> drops from its trap and hunts the player on that side for a while.",
    "First to the points set in the lobby wins. Alone, you play the <b>computer</b>; add one in the lobby to pick its level. Every point you win against it is worth 100 times its level, and every one you lose costs 25 times its level.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  status(g) {
    if (g.done) return t("Game over");
    return t("{a} against {b}, first to {target}", { a: g.players[0].name, b: g.players[1].name, target: g.target });
  },
  result(g) {
    if (!g.done) return null;
    const computer = g.players[g.winner].computer, solo = g.robot[0] !== g.robot[1];
    return {
      winners: computer ? [] : [g.winner],
      ...(computer && { title: t("The computer wins") }),
      lines: g.players.map((p, i) => (solo && !g.robot[i] ? t("{name}: {n}, worth {pts} points", { name: p.name, n: g.score[i], pts: g.pts[i] }) : t("{name}: {n}", { name: p.name, n: g.score[i] })) + (p.out ? t(" (left)") : "")),
    };
  },
  view,
  sounds: SOUNDS,
  recording: { mine: true },
  demo,
  ai,
};
