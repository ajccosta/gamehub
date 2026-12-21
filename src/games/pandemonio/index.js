// Pandemónio: the hub-facing module (see games/index.js for the shape). A co-operative game: every
// seat wins or loses together, so the result names all of them or none, with its own title, and
// computer seats are teammates (the ai hook's `coop`).
import { newGame, act, removePlayer, turnOf, SETTINGS, ROLES, CURE, HAND, MAX_OUTBREAKS, cityName } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

export default {
  id: "pandemonio",
  name: "Pandemónio",
  category: "together",
  emoji: "🦠",
  icon,
  tagline: "Four diseases loose in Iberia: work together to cure them all.",
  minPlayers: 1,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone plays <b>together</b>: find the cure for all four diseases to win. You all lose at <b>" + MAX_OUTBREAKS + " outbreaks</b>, when a disease runs out of cubes, or when the player cards run out.",
    "On your turn take <b>4 actions</b>: <b>drive</b> along a road; <b>fly</b> to a city by spending its card, or anywhere by spending the card of the city you're in; <b>shuttle</b> between stations; <b>treat</b> (take a cube off your city); <b>build</b> a station by spending your city's card; <b>give or take</b> the card of the city you're both in; at a station, <b>cure</b> a disease with " + CURE + " cards of its colour.",
    "Then draw 2 cards (keep at most " + HAND + ") and the infection spreads: cities from the infection deck get a cube each. A city with 3 cubes of a colour that gets another <b>breaks out</b> into every neighbour. An <b>epidemic</b> card raises the rate, puts 3 cubes on a fresh city and sends the infected cities back to the top of the deck.",
    "Each of you is a specialist: " + ROLES.map(r => `<b>${r.name}</b> (${r.text.charAt(0).toLowerCase() + r.text.slice(1).replace(/\.$/, "")})`).join("; ") + ".",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf,
  score: (g, i) => g.out[i] ? "" : `${ROLES[g.roles[i]].name} · ${g.hands[i].length} card${g.hands[i].length === 1 ? "" : "s"}`,
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return g.won ? "All four cures found!" : g.why;
    const t = turnOf(g), mine = ctx.mine.includes(t) && !(ctx.seats && ctx.seats[t] && ctx.seats[t].ai);
    const who = g.players[t].name;
    if (g.phase === "discard") return mine ? `${who}: too many cards, discard one` : `Waiting for ${who} to discard…`;
    return mine ? `${who} in ${cityName(g.at[t])}: ${g.actions} action${g.actions === 1 ? "" : "s"} left` : `${who}'s turn (${g.actions} left)…`;
  },
  result(g) {
    if (!g.done) return null;
    const team = g.players.map((_, i) => i).filter(i => !g.out[i]);
    return {
      winners: g.won ? team : [],
      title: g.won ? "Everyone wins!" : "Everyone loses",
      lines: [g.won ? `All four cures found, with ${g.outbreaks} outbreak${g.outbreaks === 1 ? "" : "s"}.` : g.why,
        ...g.players.map((p, i) => `${p.name}: ${ROLES[g.roles[i]].name}${g.out[i] ? " (left)" : ""}`)],
    };
  },
  view,
  demo,
  ai,
};
