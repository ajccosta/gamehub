// Setúbal: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, SEVEN, BONUS, MODS, COPIES, KINDS, newGame, act, removePlayer, turnOf, points } from "./rules.js";
import { icon, card, cardName } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const row = cards => `<span class="st-rule-cards">${cards.map(c => card(c, "st-card small")).join("")}</span>`;

// The last thing that happened worth a line: a bust, a Second Chance used, seven numbers, a round scored.
function news(g, name) {
  const es = g.events || [];
  for (let i = es.length - 1; i >= 0; i--) {
    const e = es[i];
    if (e.k === "round") {
      const best = Math.max(...e.gains), who = e.gains.map((x, s) => x === best ? name(s) : null).filter(Boolean);
      return `Round ${e.round}: ${who.join(" and ")} scored ${best}. `;
    }
    if (e.k === "draw" && e.bust) return `${name(e.seat)} drew a second ${e.card}: bust! `;
    if (e.k === "draw" && e.saved) return `${name(e.seat)}'s Second Chance saved them from a second ${e.card}. `;
    if (e.k === "give" && e.card !== "second") return `${name(e.seat)} gave ${cardName(e.card)} to ${e.to === e.seat ? "themself" : name(e.to)}. `;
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
    const name = s => ctx.you(s) ? "You" : g.players[s].name;
    const before = news(g, name);
    if (g.done) return `${before}Game over`;
    const s = turnOf(g);
    if (s < 0) return before;
    if (g.choice) return `${before}${name(s)} drew ${cardName(g.choice.card)}: ${ctx.mine.includes(s) ? "pick who gets it" : "choosing who gets it…"}`;
    const r = g.rows[s];
    if (!ctx.mine.includes(s)) return `${before}${g.players[s].name} is thinking…`;
    return `${before}${ctx.you(s) ? "Your" : g.players[s].name + "'s"} turn: ${r.nums.length} number${r.nums.length === 1 ? "" : "s"}, ${points(r)} points so far. Hit or stay?`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, s) => s).sort((a, b) => g.totals[b] - g.totals[a]);
    return {
      winners: g.winners,
      lines: ranked.map(s => `${g.players[s].name}: ${g.totals[s]}${g.players[s].out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
