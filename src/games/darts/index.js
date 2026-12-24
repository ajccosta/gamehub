// Darts: the hub-facing module (see games/index.js for the shape). A dartboard on a pub wall, seen from
// the throwing line.
import { SETTINGS, newGame, act, removePlayer, figure, average, variantOf, VISIT } from "./rules.js";
import { ICON } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, num } from "../../i18n.js";

const { t } = scope("darts");
const shown = f => f === "Bull" ? t("Bull") : typeof f === "number" ? num(f) : f;

export default {
  id: "darts",
  name: "Darts",
  category: "action",
  sub: "3d",
  added: "2026-12-24",
  emoji: "🎯",
  icon: ICON,
  tagline: "Step up to the line, take aim, throw: 501, 301, Cricket.",
  minPlayers: 1,
  maxPlayers: 8,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "<b>Drag on the board</b> to move your mark, or tap where you want it. Then take the dart below the board, <b>pull it back, flick it up at the mark and let go</b>. Too hard and it flies high, too soft and it drops low; flick crooked and it goes wide. Your hand steadies after a moment, and starts to shake if you wait too long.",
    "With the keyboard, the arrows move the mark (with Shift, by a hair); hold the space bar and let go when the needle is in the green.",
    "A visit is <b>three darts</b>. A bed scores its number, the thin outer ring <b>double</b>, the thin inner ring <b>treble</b>, the green ring in the middle 25 and the red <b>bull</b> 50, which counts as a double.",
    "<b>501 and 301</b>: count down to exactly zero, and the last dart must be a <b>double</b> or the bull (a setting lets any dart finish). Go below zero, to one, or to zero without a double and the visit is <b>bust</b>: your score goes back to what it was before it. When you can finish, the best way out is shown and its first bed lights up.",
    "<b>Cricket</b>: only 15 to 20 and the bull count. Hit a number three times to close it (a double is two, a treble three); after that it scores for you until everyone has closed it. Close them all with at least as many points as anyone else to win.",
    "<b>Around the Clock</b>: hit 1 to 20 in order, any part of the number, then the bull. First there wins.",
    "The setting <b>Legs to win</b> plays several in a row; whoever starts changes each time.",
  ],
  settings: SETTINGS,
  newGame,
  act: (g, seat, a) => act(g, seat, a),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(shown(figure(g, i))),
  status(g, ctx) {
    if (g.done) return t("Game over");
    const l = g.last, name = g.players[g.turn].name, n = VISIT - g.visit.length;
    let before = "";
    if (l && l.end && !g.visit.length) before = l.end === "bust" ? t("{name} went bust. ", { name: g.players[l.seat].name })
      : l.end === "leg" ? t("{name} won the leg. ", { name: g.players[l.seat].name }) : variantOf(g).counted ? t("{name} scored {n}. ", { name: g.players[l.seat].name, n: l.total }) : "";
    if (!ctx.mine.includes(g.turn)) return before + t("Waiting for {name}…", { name });
    return before + (ctx.you(g.turn) ? t("Your turn: {n} {n|dart|darts}", { n }) : t("{name}'s turn: {n} {n|dart|darts}", { name, n }));
  },
  result(g) {
    if (!g.done) return null;
    return {
      winners: g.winner === null ? [] : [g.winner],
      lines: g.players.map((p, i) => {
        const line = g.legs > 1 ? t("{name}: {n} {n|leg|legs}", { name: p.name, n: g.won[i] }) : t("{name}: {score}", { name: p.name, score: shown(figure(g, i)) });
        return line + (variantOf(g).counted ? t(", average {n}", { n: num(average(g, i)) }) : t(", {n} {n|dart|darts}", { n: g.stats[i].darts })) + (p.out ? t(" (left)") : "");
      }),
    };
  },
  stillBoard: true,
  view,
  demo,
  ai,
};
