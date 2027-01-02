// Quem Sou Eu? ("Who am I?"): the hub-facing module (see games/index.js for the shape). The talking happens out loud;
// the hub only shows everybody the others' characters and takes down who won.
import { newGame, act, removePlayer, redact, SETTINGS } from "./rules.js";
import { nameOf } from "./characters.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { SOUNDS } from "./sounds.js";
import { scope } from "../../i18n.js";

const { t } = scope("quemsoueu");

export default {
  id: "quemsoueu",
  name: "Quem Sou Eu?",
  category: "together",
  added: "2027-01-01",
  emoji: "🤔",
  icon,
  tagline: "Everyone knows who you are, except you.",
  minPlayers: 2,
  maxPlayers: 12,
  hands: true,
  hidesOwn: true,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone gets a <b>character</b>. On your screen you see who all the others are, but <b>not who you are</b>.",
    "Take turns to ask the others <b>yes or no questions</b> about your character, out loud: “Am I real?”, “Can I fly?”. When you think you know, say who you are.",
    "Write down what you find out in <b>your notes</b>, under the players. Only you see them, and they’re gone when the game ends.",
    "When the game is over, anyone taps <b>Who won?</b> and picks the winner, or several. Then everybody sees who they were.",
    "In the lobby you can keep to some kinds of characters. With none picked, they come from all of them.",
  ],
  settings: SETTINGS,
  newGame, act, removePlayer, redact,
  turnOf: () => -1,
  score: () => "",
  status: g => g.done ? t("Game over") : t("Who am I?"),
  result(g) {
    if (!g.done) return null;
    const order = [...g.won, ...g.players.map((_, i) => i).filter(i => !g.won.includes(i))];
    return {
      winners: g.won,
      ...(!g.won.length && { title: t("Too few players are left") }),
      lines: order.map(i => t("{name} was {character}", { name: g.players[i].name, character: nameOf(g.chars[i]) })),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
};
