// Sueca, the Portuguese four-player trick-taking game: the hub-facing module (see games/index.js).
import { newGame, act, removePlayer, teamOf, SETTINGS } from "./rules.js";
import { ai, choose } from "./ai.js";
import { icon } from "./art.js";
import { view, teamName, handLine } from "./view.js";
import { demo } from "./demo.js";

export default {
  id: "sueca",
  name: "Sueca",
  category: "cards",
  emoji: "🃏",
  icon,
  tagline: "Partners across the table chase 61 of the 120 points.",
  minPlayers: 1,
  maxPlayers: 4,
  onePerDevice: true,   // each hand is private
  fillSeats: true,      // always four at the table: computers take the empty seats
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Four players in two teams, <b>partners sitting opposite</b>. Forty cards (no 8s, 9s or 10s), ten each.",
    "The dealer's last card is turned up: its suit is <b>trumps</b> for the hand. The player after the dealer leads.",
    "You must <b>follow suit</b> if you can; otherwise play anything, a trump included. The highest trump wins the trick, else the highest card of the suit led.",
    "Cards rank and score <b>A 11, 7 10, K 4, J 3, Q 2</b>, then 6 5 4 3 2 worth nothing: 120 points in all.",
    "A team with <b>61+</b> wins the hand: 1 game, <b>2</b> from 91, <b>4</b> for all 120. 60–60 is a draw. First team to the target wins.",
    "Seats nobody takes are played by the computer.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  // A player who left: the computer plays their cards.
  tick: g => !g.done && g.players[g.turn].out ? act(g, g.turn, { type: "play", card: choose(g) }) : null,
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => `${g.games[teamOf(i)]} game${g.games[teamOf(i)] === 1 ? "" : "s"} · ${g.taken[teamOf(i)]} pts`,
  status(g, ctx) {
    if (g.done) return "Game over";
    const fresh = g.plays.length === 0 && g.lastHand ? handLine(g) + ". " : "";
    if (ctx.mine.includes(g.turn)) return `${fresh}Your turn: play a card${g.trick.length ? "" : " to lead"}`;
    return `${fresh}Waiting for ${g.players[g.turn].name}…`;
  },
  result(g) {
    if (!g.done) return null;
    return {
      winners: [g.winner, g.winner + 2],
      title: `${teamName(g, g.winner)} win`,
      lines: [0, 1].map(t => `${teamName(g, t)}: ${g.games[t]} game${g.games[t] === 1 ? "" : "s"}`)
        .concat(g.lastHand ? [handLine(g)] : []),
    };
  },
  view,
  demo,
  ai,
};
