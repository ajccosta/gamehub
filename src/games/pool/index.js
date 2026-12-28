// Pool: the hub-facing module (see games/index.js for the shape). 8-ball, 9-ball or snooker, picked
// in the lobby; each is one entry in rules.js's VARIANTS.
import { newGame, act, removePlayer, clock, tick, sideOf, membersOf, targetOf, mustCall, MAX_PLAYERS, SETTINGS, VARIANTS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, who } from "../../i18n.js";

const { t, tr } = scope("pool");
const teamName = side => t("Team {n}", { n: side + 1 });

export default {
  id: "pool",
  name: "Pool",
  category: "action",
  emoji: "🎱",
  icon,
  tagline: "Aim, pull back, pot: 8-ball, 9-ball or snooker.",
  minPlayers: 2,
  maxPlayers: MAX_PLAYERS,
  teams: n => n > 2 ? 2 : 0,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "On your turn, <b>drag on the table to swing the cue</b> round the white, or tap where to point it; the wheel beside the table turns it by a hair. The lines show the first ball you'll touch, which way it goes and which way the white does (<b>Aim assist</b> in the settings shortens them or takes them away). Then <b>pull the cue back in the power bar and let go</b> to strike; let go near the top to think again.",
    "Tap the small white ball to choose where the cue hits: high makes the white <b>follow</b>, low makes it <b>come back</b>, and the sides change how it leaves the cushions.",
    "<b>8-ball</b>: after the break, the first ball you pot makes your group, solids or stripes. Pot all of yours, then the 8. Pot the 8 early, or with a foul, and you lose. <b>9-ball</b>: always hit the lowest ball first; whoever pots the 9 legally wins.",
    "<b>Snooker</b>: pot a red (1 point), then a colour (2–7, put back on its spot), and so on; when the reds are gone, the colours in order. A foul gives your opponent at least 4.",
    "You keep shooting while you pot legally. After a foul (the white in, the wrong ball first, nothing hit, no ball reaching a cushion, a break that neither pots a ball nor sends four to the cushions, or the shot clock running out) the other player has the white in hand: drag it where they like.",
    "With three players or more it is <b>two teams</b>, of any size; the host sets them up in the lobby. The teams take turns at the table as two players would, and team-mates share everything: the group in 8-ball, the points in snooker, the win. Each new visit is for the next player of the team, in seat order, so in a smaller team your turn comes round more often. If someone leaves, their team plays on without them.",
    "<b>Call the pocket</b> is a setting for 8-ball: for the 8 only, or for every shot after the break. Tap a pocket before you strike. The 8 in another pocket loses; any other ball there stays down but ends your turn.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  clock,
  tick,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => VARIANTS[g.variant].score(g, sideOf(g, i)),
  note: (g, i) => g.sides && !g.players[i].out ? teamName(g.sides[i]) : "",
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const V = VARIANTS[g.variant], mine = ctx.mine.includes(g.turn) && !g.players[g.turn].computer;
    const what = { game: g.sides ? `${teamName(sideOf(g, g.turn))} · ${tr(V.name)}` : V.name, target: targetOf(g) };
    if (!mine) return t("{game}, {target}: waiting for {name}…", { ...what, name: g.players[g.turn].name });
    if (mustCall(g)) return t("{game}, {target}: pick the pocket you're going for, aim, then pull the cue back and let go", what);
    return g.inHand ? t("{game}, {target}: place the white, aim, then pull the cue back and let go", what)
      : t("{game}, {target}: aim, then pull the cue back and let go", what);
  },
  result(g) {
    if (!g.done) return null;
    const V = VARIANTS[g.variant], w = g.winner, line = i => V.score(g, i);
    // A ranking, winner first; how it ended goes on the line of whoever ended it.
    const ender = g.conceded !== undefined ? g.conceded : g.last ? g.last.seat : -1;
    const why = g.conceded !== undefined ? t("conceded") : g.last && tr(g.last.text);
    const how = i => why && (g.conceded !== undefined || !g.players[i].out) ? ` (${why.replace(/[.!]$/, "").toLowerCase()})` : "";
    const order = w >= 0 ? [w, 1 - w] : [0, 1];
    if (g.sides) return {
      winners: membersOf(g, w), title: t("Team {n} won!", { n: w + 1 }),
      lines: order.map(k => `${t("Team {n} ({names})", { n: k + 1, names: g.players.filter((_, i) => g.sides[i] === k).map(p => who(p.name) + (p.out ? t(" (left)") : "")).join(", ") })}${
        line(k) ? ": " + line(k) : ""}${ender >= 0 && membersOf(g, 1 - w).length && k === sideOf(g, ender) ? how(ender) : ""}`),
    };
    return {
      winners: w >= 0 ? [w] : [],
      lines: order.map(i => { const p = g.players[i];
        return `${who(p.name)}${line(i) ? ": " + line(i) : ""}${i === ender && why ? ` (${why.replace(/[.!]$/, "").toLowerCase()})` : ""}${p.out ? t(" (left)") : ""}`; }),
    };
  },
  view,
  demo,
  ai,
};
