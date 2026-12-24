// Penacova: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS, ROUNDS, CHARACTERS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, who } from "../../i18n.js";

const { t, tr } = scope("penacova");

export default {
  id: "penacova",
  name: "Penacova",
  category: "action",
  sub: "2d",
  added: "2026-12-24",
  emoji: "🏸",
  icon,
  tagline: "Badminton: lob it, drop it, or jump and smash.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Run with <b>A</b> and <b>D</b> or the <b>arrow keys</b>, jump with <b>W</b> or <b>up</b>, and swing with <b>space</b>, <b>S</b> or <b>down</b>. Two people can share a keyboard, and a phone has buttons.",
    "The racket goes over your head from back to front, so <b>when</b> it meets the shuttle decides where it flies. Swing early for a high lob, later for a flat drive, last of all for a <b>smash</b>. A smash needs height to clear the net: jump for it. A low shuttle you hit up from below by itself.",
    "<b>E</b> or <b>Enter</b> plays a soft shot, which drops just behind the net.",
    "Where the shuttle lands decides the point. There is no out: it comes back off the walls at both ends, more in the hall than by the river. On the hill, the ribbon on the net shows the wind.",
    "Every character runs, jumps, hits and reaches differently. Alone, you play the <b>computer</b>, or a <b>cup</b> of three matches that get harder: add a computer player in the lobby to choose how well it plays at the start.",
  ],
  settings: SETTINGS,
  sounds: SOUNDS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer: (g, seat, now) => removePlayer(g, seat, now),
  turnOf: () => -1,
  score: (g, i) => String(g.score[i]),
  stillBoard: true,
  status(g) {
    if (g.done) return t("Game over");
    if (g.phase === "pick") return t("Choose who you play as");
    return g.cup ? t("{round}: first to {n}", { round: tr(ROUNDS[g.cup.round]), n: g.points }) : t("First to {n} points", { n: g.points });
  },
  result(g) {
    if (!g.done) return null;
    const w = g.winners[0], computer = g.players[w].computer || g.robot[w] && g.cup;
    const name = i => g.cup && i !== g.cup.me ? CHARACTERS[g.c[i]].name : who(g.players[i].name);
    const title = g.cup ? (w === g.cup.me ? t("The cup is yours!") : t("Out in the {round}", { round: tr(ROUNDS[g.cup.round]).toLowerCase() })) : computer ? t("The computer wins") : null;
    return {
      winners: computer ? [] : [w], ...(title && { title }),
      lines: [...[w, 1 - w].map(i => t("{name}: {n}", { name: name(i), n: g.score[i] }) + (g.players[i].out ? t(" (left)") : "")),
        t("Longest rally: {n} {n|hit|hits}", { n: g.longest })],
    };
  },
  view,
  recording: { mine: true },
  demo,
  ai,
};
