// Pandemónio: the hub-facing module (see games/index.js for the shape). A co-operative game: every
// seat wins or loses together, so the result names all of them or none, with its own title, and
// computer seats are teammates (the ai hook's `coop`).
import { newGame, act, removePlayer, turnOf, SETTINGS, ROLES, CURE, HAND, MAX_OUTBREAKS, cityName } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("pandemonio");
// A message in plain English, for the rules text below (the hub translates it whole).
const plain = m => m.k.replace(/\{(\w+)\}/g, (_, k) => m.v[k]);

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
    "Each of you is a specialist: " + ROLES.map(r => `<b>${plain(r.name)}</b> (${plain(r.text).charAt(0).toLowerCase() + plain(r.text).slice(1).replace(/\.$/, "")})`).join("; ") + ".",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf,
  score: (g, i) => g.out[i] ? "" : tx("{role} · {n} {n|card|cards}", { role: ROLES[g.roles[i]].name, n: g.hands[i].length }),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return g.won ? tx("All four cures found!") : tr(g.why);
    const t = turnOf(g), mine = ctx.mine.includes(t) && !(ctx.seats && ctx.seats[t] && ctx.seats[t].ai);
    const name = g.players[t].name;
    if (g.phase === "discard") return mine ? tx("{name}: too many cards, discard one", { name }) : tx("Waiting for {name} to discard…", { name });
    return mine ? tx("{name} in {city}: {n} {n|action|actions} left", { name, city: cityName(g.at[t]), n: g.actions })
      : tx("{name}'s turn ({n} left)…", { name, n: g.actions });
  },
  result(g) {
    if (!g.done) return null;
    const team = g.players.map((_, i) => i).filter(i => !g.out[i]);
    return {
      winners: g.won ? team : [],
      title: g.won ? tx("Everyone wins!") : tx("Everyone loses"),
      lines: [g.won ? tx("All four cures found, with {n} {n|outbreak|outbreaks}.", { n: g.outbreaks }) : tr(g.why),
        ...g.players.map((p, i) => g.out[i] ? tx("{name}: {role} (left)", { name: p.name, role: ROLES[g.roles[i]].name })
          : tx("{name}: {role}", { name: p.name, role: ROLES[g.roles[i]].name }))],
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
