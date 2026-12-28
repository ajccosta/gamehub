// The Settlers of Charlatan: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, newGame, act, removePlayer, turnOf, publicVP, totalVP, handSize } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("settlers");

// One line per phase for the status bar: [what you see on your move, the same for another player on
// this device, what everyone else sees]. `v` is {name, n}: the player and how many cards they owe.
const STATUS = {
  setup: (g, v) => g.setup.v === -1
    ? [t("Your turn: place a settlement"), t("{name}'s turn: place a settlement", v), t("{name} is placing a settlement…", v)]
    : [t("Your turn: build a road from it"), t("{name}'s turn: build a road from it", v), t("{name} is placing a road…", v)],
  roll: (g, v) => [t("Your turn: roll the dice"), t("{name}'s turn: roll the dice", v), t("{name} is about to roll…", v)],
  discard: (g, v) => [t("Your turn: discard {n} {n|card|cards}", v), t("{name}'s turn: discard {n} {n|card|cards}", v), t("{name} is discarding…", v)],
  robber: (g, v) => [t("Your turn: move the robber"), t("{name}'s turn: move the robber", v), t("{name} is moving the robber…", v)],
  steal: (g, v) => [t("Your turn: pick someone to steal from"), t("{name}'s turn: pick someone to steal from", v), t("{name} is stealing…", v)],
  main: (g, v) => g.offer
    ? [t("Your turn: waiting on your offer"), t("{name}'s turn: waiting on your offer", v), t("{name} is offering a trade…", v)]
    : [t("Your turn: build, trade or end your turn"), t("{name}'s turn: build, trade or end your turn", v), t("{name} is building and trading…", v)],
  roads: (g, v) => [t("Your turn: place {n} free {n|road|roads}", { n: g.free }), t("{name}'s turn: place {n} free {n|road|roads}", { ...v, n: g.free }), t("{name} is building roads…", v)],
};

export default {
  id: "settlers",
  name: "The Settlers of Charlatan",
  category: "board",
  emoji: "🏝️",
  // A grain field with a settlement on it, as on the board.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 1.5 28.6 8.8v14.4L16 30.5 3.4 23.2V8.8z" fill="#e8c547" stroke="#f3e3b3" stroke-width="2" stroke-linejoin="round"/>
    <path d="M10 22v-6.5l6-5 6 5V22z" fill="#e8473f" stroke="rgb(0 0 0 / .4)" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  tagline: "Settle the island, trade, and race to ten.",
  minPlayers: 2,
  maxPlayers: 4,
  hands: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone places <b>two settlements</b> and a road each, in order and then back again. Your second settlement pays one of each resource around it.",
    "Each turn, <b>roll</b>: every hex with that number pays its neighbouring settlements one card (cities two). Then <b>build</b>, <b>trade</b> with the bank (4:1, or better at a port) or other players, and buy <b>development cards</b>.",
    "On a <b>7</b>, anyone holding more than 7 cards discards half, and the roller moves the <b>robber</b> to block a hex and steals a card from someone there.",
    "Settlements are 1 point, cities 2, the <b>longest road</b> (5+) and <b>largest army</b> (3+ knights) 2 each. First to the target on their turn wins.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf,
  score: (g, i) => String(publicVP(g, i)),
  note: (g, i) => g.players[i].out ? "" : `${handSize(g.players[i].hand)} 🃏`,
  status(g, ctx) {
    if (g.winner !== -1) return t("Game over");
    // While discarding, anyone here who still owes cards is on the move, whoever's listed first.
    const owing = g.phase === "discard" ? ctx.mine.find(i => g.discard[i]) : undefined;
    const s = owing ?? turnOf(g), p = g.players[s];
    const [mine, named, theirs] = STATUS[g.phase](g, { name: p.name, n: g.discard?.[s] || 0 });
    if (!ctx.mine.includes(s)) {
      // Someone else's move, but an offer you could answer is worth saying.
      if (g.offer && ctx.mine.some(i => i !== g.turn)) return t("{name} offers a trade", { name: p.name });
      return theirs;
    }
    return ctx.you(s) ? mine : named;
  },
  result(g) {
    if (g.winner === -1) return null;
    const ranked = g.players.map((p, i) => i).sort((a, b) => totalVP(g, b) - totalVP(g, a));
    return { winners: [g.winner], lines: ranked.map(i => t("{name}: {n} {n|point|points}", { name: g.players[i].name, n: totalVP(g, i) }) + (g.players[i].out ? t(" (left)") : "")) };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
