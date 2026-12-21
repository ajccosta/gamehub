// The Settlers of Charlatan: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, newGame, act, removePlayer, turnOf, publicVP, totalVP, handSize } from "./rules.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

// One line per phase for the status bar: [what you see on your move, what everyone else sees].
const STATUS = {
  setup: (g, n) => g.setup.v === -1 ? [`place a settlement`, `${n} is placing a settlement`] : [`build a road from it`, `${n} is placing a road`],
  roll: (g, n) => [`roll the dice`, `${n} is about to roll`],
  discard: (g, n, s) => [`discard ${g.discard[s]} cards`, `${n} is discarding`],
  robber: (g, n) => [`move the robber`, `${n} is moving the robber`],
  steal: (g, n) => [`pick someone to steal from`, `${n} is stealing`],
  main: (g, n) => [g.offer ? "waiting on your offer" : "build, trade or end your turn", g.offer ? `${n} is offering a trade` : `${n} is building and trading`],
  roads: (g, n) => [`place ${g.free} free road${g.free > 1 ? "s" : ""}`, `${n} is building roads`],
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
    if (g.winner !== -1) return "Game over";
    // While discarding, anyone here who still owes cards is on the move, whoever's listed first.
    const owing = g.phase === "discard" ? ctx.mine.find(i => g.discard[i]) : undefined;
    const s = owing ?? turnOf(g), p = g.players[s];
    const [mine, theirs] = STATUS[g.phase](g, p.name, s);
    if (!ctx.mine.includes(s)) {
      // Someone else's move, but an offer you could answer is worth saying.
      if (g.offer && ctx.mine.some(i => i !== g.turn)) return `${p.name} offers a trade`;
      return theirs + "…";
    }
    return `${ctx.you(s) ? "Your" : p.name + "'s"} turn: ${mine}`;
  },
  result(g) {
    if (g.winner === -1) return null;
    const ranked = g.players.map((p, i) => i).sort((a, b) => totalVP(g, b) - totalVP(g, a));
    return { winners: [g.winner], lines: ranked.map(i => `${g.players[i].name}: ${totalVP(g, i)} points${g.players[i].out ? " (left)" : ""}`) };
  },
  view,
  demo,
  ai,
};
