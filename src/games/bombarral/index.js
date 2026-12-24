// Bombarral: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS, SPAWNS, POWERS, POWER_KEYS } from "./rules.js";
import { icon, picSvg } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("bombarral");

// The power-ups as the rules list them; a translation (lang/) gives `name`, the name in its language.
export const legend = (name = x => x.k) => POWER_KEYS.map(k => `${picSvg(k, "bb-ico bb-inline")} ${name(POWERS[k].name).toLowerCase()}`).join(", ");

export default {
  id: "bombarral",
  name: "Bombarral",
  category: "action",
  added: "2026-12-22",
  emoji: "🍐",
  icon,
  tagline: "Lay bombs, break crates, corner the others: last one standing.",
  minPlayers: 1,
  maxPlayers: SPAWNS.length,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Walk with the <b>arrow keys</b> or <b>WASD</b> and lay a bomb with <b>space</b>; hold two ways at once to take the next corner. On a phone, a stick walks and a button lays the bomb.",
    "A bomb goes off after a few seconds in a <b>cross of flames</b> that stone stops, and sets off any bomb it reaches. Flames knock out anyone they touch, whoever laid the bomb. Once you step off a bomb it blocks the way.",
    "Crates break and may hide a power-up: " + legend() + " (walk into a bomb to send it sliding).",
    "The <b>last one standing</b> takes the round; if the last ones go together, nobody does. When time runs out, blocks fall from the rim inwards. The first to win enough rounds wins. Alone, you play a computer; add more in the lobby.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.wins[i]),
  stillBoard: true,
  status: g => g.done ? t("Game over") : t("Round {n}: first to {rounds}", { n: g.round, rounds: g.rounds }),
  result(g) {
    if (!g.done) return null;
    const w = g.players[g.winner], computer = w.computer || w.out;
    return {
      winners: computer ? [] : [g.winner],
      ...(computer && { title: t("The computer wins") }),
      lines: g.players.map((p, i) => p.out ? t("{name}: {n} {n|round|rounds} (left)", { name: p.name, n: g.wins[i] }) : t("{name}: {n} {n|round|rounds}", { name: p.name, n: g.wins[i] })),
    };
  },
  view,
  sounds: SOUNDS,
  recording: { mine: false, waits: true },
  demo,
  ai,
};
