// Aldeia: the hub-facing module (see games/index.js for the shape). A village by day and wolves by night,
// played with one suit of cards; the hub is the narrator. The roles are entries in roles.js, what the
// written rules leave open is in choices.js and SETTINGS, and redact() decides who is sent what.
import { newGame, act, tick, removePlayer, redact, hush, turnOf, winners, sideOf, isNight, SETTINGS } from "./rules.js";
import { ROLES, roleAt } from "./roles.js";
import { t, tr, nameOf } from "./village.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";

const TITLES = { village: () => t("The village wins"), wolves: () => t("The wolves win") };

export default {
  id: "aldeia",
  name: "Aldeia",
  category: "together",
  added: "2026-12-24",
  emoji: "🐺",
  icon,
  tagline: "A village hunts the wolves among its own.",
  minPlayers: 5,
  maxPlayers: 13,
  hands: true,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone gets a secret card, on their own device. The <b>wolves</b> kill somebody every night; everybody else is the <b>village</b>. Hold your card to see it.",
    "At night the narrator calls each role in turn: <b>Companion, Blinder, Wolves, Healer, Gravedigger</b>. Hold your card to read what you can do, then tap a player. Everyone can tap at night, so nobody is given away.",
    "By day the village discusses and votes. Whoever has the most votes is executed; a tie spares everyone.",
    "<b>Ace, Wolf</b>: kills at night. <b>3, Blinder</b>: at night may blind somebody, who loses that night's power and the next vote. <b>5, Companion</b>: chooses somebody on the first night, and inherits their card when they die.",
    "<b>Q, Healer</b>: learns who was attacked and may save them. <b>9, Gravedigger</b>: sees the card of whoever the wolves killed, and may bury it unseen. <b>J, Reaper</b>: saves somebody from execution, once.",
    "<b>K, Carabineer</b>: takes somebody along when killed. <b>7, Key rattler</b>: rattles the keys once dead. <b>Joker, Lunatic</b>: kills anybody at any moment, once. <b>2, 4, 6, 8, 10</b>: villagers.",
    "The village wins when no wolf is left, the wolves when they are as many as the rest. The dead stay silent until the end.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act, tick, removePlayer, redact, hush, turnOf,
  score: () => "",
  status(g) {
    if (g.done) return t("Game over");
    if (g.phase === "deal") return t("Look at your cards");
    if (g.phase === "shot") return t("{name} may take somebody along", { name: nameOf(g, g.queue[0]) });
    if (isNight(g)) return t("Night {n}", { n: g.round });
    return { talk: () => t("Day {n}: discussion", { n: g.round }), vote: () => t("Day {n}: the vote", { n: g.round }) }[g.phase]?.() ?? t("Day {n}: nightfall is near", { n: g.round });
  },
  result(g) {
    if (!g.done) return null;
    const won = winners(g), order = [...won, ...g.players.map((_, i) => i).filter(i => !won.includes(i))];
    return {
      winners: won,
      title: g.winner ? TITLES[g.winner]() : t("Nobody is left alive"),
      lines: order.map(i => {
        const v = { name: nameOf(g, i), role: tr(ROLES[roleAt(g, i)].name) };
        return g.inherited && g.inherited.seat === i ? t("{name}: Companion, then {role}", v) : t("{name}: {role}", v);
      }),
    };
  },
  view,
  demo,
};
