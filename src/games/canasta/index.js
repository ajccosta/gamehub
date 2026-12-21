// Canasta: the hub-facing module (see games/index.js for the shape). Seats the table fills with
// computers aren't the hub's: they play through tick, and the strip shows only the people.
import { SETTINGS, newGame, act, tick, removePlayer, turnOf, mates, minimum, NATURAL_BONUS, MIXED_BONUS } from "./rules.js";
import { icon, face } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";

const row = cards => `<span class="cn-rule-cards">${cards.map(([r, s]) => face(r, s)).join("")}</span>`;
// Whose move it is, as the hub sees it: a person's seat, or -1 while a computer plays.
const hubTurn = g => { const s = turnOf(g); return s >= 0 && !g.players[s].computer ? s : -1; };
const team = (g, t) => mates(g, t).map(p => g.players[p].name).join(" & ");

export default {
  id: "canasta",
  name: "Canasta",
  category: "cards",
  emoji: "🃏",
  icon,
  tagline: "Two decks and four jokers: meld sets of a rank and build canastas of seven. Partners or head to head.",
  minPlayers: 1,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    `Two decks and four jokers. Four play as two partnerships sitting crosswise, or two head to head; computers fill the empty seats. Each gets 11 cards (15 head to head).`,
    `On your turn <b>draw two</b> from the stock, or <b>take the whole pile</b> by melding its top card with cards from your hand. Then meld if you like, and <b>throw one card</b> onto the pile.`,
    `A <b>meld</b> is three or more cards of one rank, at least two of them natural; jokers and 2s are wild ${row([[0, -1], [2, 3]])}, at most three in a meld. Partners build on each other's melds.`,
    `Seven cards in a meld make a <b>canasta</b>: ${NATURAL_BONUS} bonus with no wild cards, ${MIXED_BONUS} with. Your team's first meld must reach ${minimum(0)} points (${minimum(1500)} from 1500, ${minimum(3000)} from 3000); jokers count 50, aces and 2s 20, 8 to K 10, the rest 5.`,
    `A wild card on the pile <b>freezes</b> it: take it then only with a natural pair of the top card's rank (it's frozen for a team until its first meld too). A black 3 ${row([[3, 0]])} blocks the next player from taking it.`,
    `Red 3s ${row([[3, 1], [3, 2]])} go face up for 100 each (800 for all four), or count against a team that hasn't melded. Go out once your team has a canasta, for 100 (200 if all at once). Cards left in hand count against you. First to the target wins.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: hubTurn,
  score: (g, s) => g.players[s] ? String(g.scores[g.team[s]]) : "",
  status(g, ctx) {
    const name = p => ctx.you(p) ? "You" : g.players[p].name;
    if (g.done) return "Game over";
    if (g.phase === "scored") return `Hand ${g.deal} scored: ${g.scores[0]} to ${g.scores[1]}`;
    const p = g.turn;
    if (g.players[p].computer) return `${g.players[p].name} is playing…`;
    if (!ctx.mine.includes(p)) return `${g.players[p].name}'s turn`;
    return `${ctx.you(p) ? "Your" : g.players[p].name + "'s"} turn: ${g.phase === "draw" ? "draw or take the pile" : "meld, then throw a card"}`;
  },
  result(g) {
    if (!g.done) return null;
    const people = g.players.map((p, s) => s).filter(s => !g.players[s].computer || g.players[s].out);
    const won = people.filter(s => g.winners.includes(g.team[s]));
    return {
      winners: won,
      title: won.length ? undefined : `${team(g, g.winners[0])} won`,
      lines: [0, 1].sort((a, b) => g.scores[b] - g.scores[a]).map(t => `${team(g, t)}: ${g.scores[t]}`),
    };
  },
  view,
  demo,
};
