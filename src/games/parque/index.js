// Parque das Nações: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, ranking, winners, SETTINGS, MAX_PLAYERS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("parque");

export default {
  id: "parque",
  name: "Parque das Nações",
  category: "action",
  added: "2026-12-24",
  emoji: "🅿️",
  icon,
  tagline: "Park car after car, neatly and fast: the fullest car park wins.",
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone gets the <b>same car park and the same cars</b>, one after another. Drive each one from the entrance into a free bay: once it <b>stands inside the lines</b>, nose first or backed in, it's parked and the next one comes.",
    "Steer with the <b>arrow keys</b> or <b>WASD</b>: up is the accelerator, down brakes and then backs up, and <b>space</b> only brakes. On a phone, slide a thumb on the left to steer and use the pedals on the right.",
    "Bays are small, medium or large, and each floor has <b>exactly one that suits each car</b>. The best ones for the car you're driving light up brightly. Put a small car in a large bay and a van may later find no room: it's turned away, which costs you 3 seconds.",
    "Hitting something at speed stops you for a second; a gentle touch is free. When a floor's cars have all come, you go up to the next, empty one.",
    "When time runs out, <b>the most cars parked wins</b>; if level, whoever got there first. Alone, you play a computer; add more in the lobby.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.p[i].n),
  stillBoard: true,
  onePerDevice: true,
  status: g => g.done ? t("Game over") : t("Most cars parked wins"),
  result(g) {
    if (!g.done) return null;
    const w = winners(g), people = w.filter(i => !g.players[i].computer);
    return {
      winners: people,
      ...(w.length && !people.length && { title: t("The computer wins") }),
      lines: ranking(g).map(i => g.players[i].out ? t("{name}: {n} {n|car|cars} (left)", { name: g.players[i].name, n: g.p[i].n }) : t("{name}: {n} {n|car|cars}", { name: g.players[i].name, n: g.p[i].n })),
    };
  },
  view,
  demo,
  ai,
};
