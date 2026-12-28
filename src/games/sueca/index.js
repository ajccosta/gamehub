// Sueca, the Portuguese four-player trick-taking game: the hub-facing module (see games/index.js).
import { newGame, act, removePlayer, teamOf, SETTINGS } from "./rules.js";
import { ai, choose } from "./ai.js";
import { icon } from "./art.js";
import { view, teamName, handLine, freshLines } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t } = scope("sueca");

export default {
  id: "sueca",
  name: "Sueca",
  category: "cards",
  emoji: "🃏",
  icon,
  tagline: "Partners across the table chase 61 of the 120 points.",
  minPlayers: 1,
  maxPlayers: 4,
  hands: true,
  onePerDevice: true,   // each hand is private
  fillSeats: true,      // always four at the table: computers take the empty seats
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Four players in two teams, <b>partners sitting opposite</b>. Forty cards (no 8s, 9s or 10s), ten each.",
    "The dealer's last card is turned up: its suit is <b>trumps</b> for the hand. The player after the dealer leads.",
    "If anyone is dealt <b>fewer than 12 points</b>, the round is dealt again.",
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
  score: (g, i) => t("{n} {n|game|games} · {pts} pts", { n: g.games[teamOf(i)], pts: g.taken[teamOf(i)] }),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const fresh = freshLines(g).map(line => line + ". ").join("");
    if (ctx.mine.includes(g.turn)) return fresh + (g.trick.length ? t("Your turn: play a card") : t("Your turn: play a card to lead"));
    return fresh + t("Waiting for {name}…", { name: g.players[g.turn].name });
  },
  result(g) {
    if (!g.done) return null;
    return {
      winners: [g.winner, g.winner + 2],
      title: t("{team} win", { team: teamName(g, g.winner) }),
      lines: [0, 1].map(k => t("{team}: {n} {n|game|games}", { team: teamName(g, k), n: g.games[k] }))
        .concat(g.lastHand ? [handLine(g)] : []),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
