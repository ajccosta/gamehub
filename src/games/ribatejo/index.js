// Ticket to Ribatejo: the hub-facing module (see games/index.js for the shape). Trains across Portugal
// and the Spanish border towns: collect coloured cards, claim routes, join your secret tickets.
import { newGame, act, removePlayer, turnOf, total, SETTINGS, LONGEST, LAST } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("ribatejo");

export default {
  id: "ribatejo",
  name: "Ticket to Ribatejo",
  category: "board",
  emoji: "🚂",
  icon,
  tagline: "Railways from Vigo to Sevilla: collect cards, claim routes, join your secret tickets.",
  minPlayers: 2,
  maxPlayers: 5,
  hands: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone starts with four train cards and three <b>destination tickets</b> (one long), and keeps at least two. Tickets are secret: join their two cities with your own routes by the end and score them; miss one and lose its points.",
    "On your turn do one thing: <b>take two cards</b> (from the five face up or the deck; a face-up locomotive counts as both), <b>claim a route</b> by paying as many cards of its colour as it has spaces (grey routes: any one colour; locomotives stand in for any colour), or <b>draw three tickets</b> and keep at least one.",
    "Routes score 1, 2, 4, 7, 10 or 15 for 1–6 spaces. Double routes can't both go to one player, and with two or three players only one half can be used.",
    `When someone is down to ${LAST} carriages or fewer, everyone gets one last turn. Then tickets count, and the longest continuous line earns ${LONGEST} more.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf,
  score: (g, s) => String(total(g, s)),
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    if (g.phase === "setup") {
      const mine = ctx.mine.filter(s => g.players[s].offer);
      return mine.length ? t("Choose the tickets to keep") : t("Everyone is choosing their tickets…");
    }
    const p = g.players[g.turn], last = g.final >= 0;
    if (!ctx.mine.includes(g.turn)) return last ? t("Last round: {name} is playing…", { name: p.name }) : t("{name} is playing…", { name: p.name });
    if (p.offer) return last ? t("Last round: keep at least one ticket") : t("Keep at least one ticket");
    if (g.drew) return last ? t("Last round: take one more card") : t("Take one more card");
    return last ? t("Last round: take cards, tap a route to claim it, or draw tickets") : t("Take cards, tap a route to claim it, or draw tickets");
  },
  result(g) {
    if (!g.done) return null;
    const order = g.players.map((_, s) => s).sort((a, b) => g.end[b].total - g.end[a].total);
    return {
      winners: g.winners,
      lines: order.map(s => {
        const e = g.end[s], p = g.players[s], made = e.tickets.filter(x => x.ok).length;
        const v = { name: p.name, total: e.total, routes: e.routes, ok: made, of: e.tickets.length, made: `${e.made >= 0 ? "+" : ""}${e.made}`, bonus: e.bonus };
        return (e.bonus ? t("{name}: {total} (routes {routes}, {ok}/{of} tickets {made}, longest line +{bonus})", v)
          : t("{name}: {total} (routes {routes}, {ok}/{of} tickets {made})", v)) + (p.out ? " " + t("(left)") : "");
      }),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};

