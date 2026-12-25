// Telhado: a duel on the rooftops, the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, net, SETTINGS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("telhado");

export default {
  id: "telhado",
  name: "Telhado",
  category: "action",
  sub: "2d",
  added: "2026-12-24",
  emoji: "🏠",
  icon,
  tagline: "Two buttons, one rooftop: jump, shoot and knock the other one off.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Two people on a <b>rooftop</b>, two buttons each. Whoever falls off gives the other a point; first to the number of points set in the lobby wins.",
    "<b>Jump</b>: you sway on your feet all the time, and jump the way you're leaning. That is how you get about, so pick your moment.",
    "<b>Shoot</b>: hold the button and your arm comes up; let go to fire. Hold it longer to aim higher. The shot knocks back whoever it hits, further on the head, and the recoil knocks you.",
    "Every round brings another rooftop, another weapon and sometimes a <b>twist</b>: wind, low gravity, falling flower pots… Take too long and the roof starts to crumble from the ends.",
    "On a keyboard: <b>W</b> jumps and <b>E</b> shoots; the second player on the same keyboard has <b>I</b> and <b>O</b>. On a phone, use the two big buttons. Alone, you play the <b>computer</b>; add one in the lobby to pick how well it plays.",
  ],
  settings: SETTINGS,
  newGame,
  act,
  tick,
  shared: net,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const mine = ctx.mine.filter(i => i < 2 && !g.robot[i]);
    return mine.length ? t("First to {target}: knock the other one off the roof", { target: g.target }) : t("{a} against {b}, first to {target}", { a: g.players[0].name, b: g.players[1].name, target: g.target });
  },
  result(g) {
    if (!g.done) return null;
    const w = g.winner, computer = g.players[w].computer;
    return {
      winners: computer ? [] : [w],
      ...(computer && { title: t("The computer wins") }),
      lines: [w, 1 - w].map(i => t("{name}: {n}", { name: g.players[i].name, n: g.score[i] }) + (g.players[i].out ? t(" (left)") : "")),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
