// Setúbal: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, SEVEN, BONUS, MODS, COPIES, KINDS, newGame, act, removePlayer, turnOf, points } from "./rules.js";
import { icon, row, cardName } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, many } from "../../i18n.js";

const { t, msg } = scope("setubal");

// The last thing that happened worth a line: a bust, a Second Chance used, seven numbers, a round scored.
function news(g, you) {
  const es = g.events || [];
  for (let i = es.length - 1; i >= 0; i--) {
    const e = es[i];
    if (e.k === "round") {
      const best = Math.max(...e.gains), top = e.gains.map((x, s) => x !== best ? null : you(s) ? msg("You") : g.players[s].name).filter(Boolean);
      return t("Round {n}: {names} scored {best}.", { n: e.round, names: many(top, t(" and ")), best }) + " ";
    }
    if (e.k === "draw" && e.bust || e.k === "draw" && e.saved) {
      const v = { name: g.players[e.seat].name, card: e.card };
      if (e.bust) return (you(e.seat) ? t("You drew a second {card}: bust!", v) : t("{name} drew a second {card}: bust!", v)) + " ";
      return (you(e.seat) ? t("Your Second Chance saved you from a second {card}.", v) : t("{name}'s Second Chance saved them from a second {card}.", v)) + " ";
    }
    if (e.k === "give" && e.card !== "second") {
      const v = { name: g.players[e.seat].name, card: cardName(e.card), to: g.players[e.to].name };
      return (e.to === e.seat ? (you(e.seat) ? t("You gave {card} to yourself.", v) : t("{name} gave {card} to themself.", v))
        : you(e.seat) ? t("You gave {card} to {to}.", v) : you(e.to) ? t("{name} gave {card} to you.", v) : t("{name} gave {card} to {to}.", v)) + " ";
    }
  }
  return "";
}

export default {
  id: "setubal",
  name: "Setúbal",
  category: "cards",
  emoji: "🃏",
  icon,
  tagline: "Push your luck for seven different numbers, and don't draw one twice.",
  minPlayers: 2,
  maxPlayers: 8,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    `Each round everyone is dealt a card. Then, in turn, <b>hit</b> (take another card) or <b>stay</b> (bank this round's points and sit out the rest of it).`,
    `Draw a number you already have and you <b>bust</b>: nothing this round. The deck has one 0, one 1, two 2s… up to twelve 12s ${row([0, 1, 2, 12])}, so high numbers come up often.`,
    `Collect <b>${SEVEN} different numbers</b> and the round ends at once, with <b>${BONUS} bonus points</b>.`,
    `Your round's points are your numbers, doubled by a <b>×2</b>, plus any <b>+2 to +10</b> ${row(MODS)}. Modifiers never bust you.`,
    `<b>Action cards</b> go to any player still in (you choose): <b>Freeze</b> makes them stay now, <b>Flip Three</b> makes them take three cards, and a <b>Second Chance</b> ${row(["freeze", "flip3", "second"])} is kept to cancel one duplicate (hold one at most; a spare goes to someone else).`,
    `The round ends when nobody is left in. First past the target (200 unless set otherwise) at the end of a round wins; a tie at the top plays on. ${KINDS.reduce((a, _, i) => a + COPIES[i], 0)} cards in all.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf,
  score: (g, s) => {
    const r = g.rows[s], pts = points(r);
    return r.state === "in" && pts ? `${g.totals[s]} (+${pts})` : String(g.totals[s]);
  },
  status(g, ctx) {
    const before = news(g, ctx.you);
    if (g.done) return before + t("Game over");
    const s = turnOf(g);
    if (s < 0) return before;
    const r = g.rows[s], name = g.players[s].name, mine = ctx.mine.includes(s);
    if (g.choice) {
      const v = { name, card: cardName(g.choice.card) };
      return before + (!mine ? t("{name} drew {card}: choosing who gets it…", v) : ctx.you(s) ? t("You drew {card}: pick who gets it", v) : t("{name} drew {card}: pick who gets it", v));
    }
    if (!mine) return before + t("{name} is thinking…", { name });
    const v = { name, n: r.nums.length, pts: points(r) };
    return before + (ctx.you(s) ? t("Your turn: {n} {n|number|numbers}, {pts} {pts|point|points} so far. Hit or stay?", v)
      : t("{name}'s turn: {n} {n|number|numbers}, {pts} {pts|point|points} so far. Hit or stay?", v));
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, s) => s).sort((a, b) => g.totals[b] - g.totals[a]);
    return {
      winners: g.winners,
      lines: ranked.map(s => g.players[s].out ? t("{name}: {n} (left)", { name: g.players[s].name, n: g.totals[s] }) : t("{name}: {n}", { name: g.players[s].name, n: g.totals[s] })),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
