// Cantanhede: the hub-facing module (see games/index.js for the shape). A push-your-luck dice climb.
import { SETTINGS, COLS, newGame, act, removePlayer, claimsOf, winnersOf, progress } from "./rules.js";
import { ICON, RULE_PICS } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, many } from "../../i18n.js";

const { t } = scope("cantanhede");

export default {
  id: "cantanhede",
  name: "Cantanhede",
  category: "dice",
  emoji: "🎲",
  icon: ICON,
  tagline: "Roll four dice and climb: push on, or stop before you bust.",
  minPlayers: 2,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    `Climb the eleven columns, 2 to 12, each as tall as its sum is unlikely. On your turn, <b>roll four dice</b> ${RULE_PICS.dice} and split them into two pairs: each pair's sum moves a <b>runner</b> ${RULE_PICS.runner} one step up that column (3 and 5 make 8, 2 and 6 make 8 again: two steps).`,
    "You have <b>three runners</b> a turn. Once they're all out, only their columns can move. Roll again as often as you dare, or <b>stop</b> to keep the climb: your markers move up to the runners.",
    "A roll you can't use at all is a <b>bust</b>: the runners go home and the turn's climb is lost.",
    `Stop at the top of a column to <b>claim</b> it ${RULE_PICS.flag}: nobody climbs it again. <b>Claim three columns</b> to win (two or four, by the setting). If every column is claimed before that, the most columns wins.`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => `${claimsOf(g, i)}/${g.target}`,
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const p = g.players[g.turn], mine = ctx.mine.includes(g.turn), l = g.last;
    let before = "";
    if (l && (l.type === "bust" || l.type === "stop")) {
      const you = ctx.you(l.seat), name = g.players[l.seat].name;
      if (l.type === "bust") before = you ? t("You bust on {dice}.", { dice: l.dice.join(" ") }) : t("{name} bust on {dice}.", { name, dice: l.dice.join(" ") });
      else if (l.won.length) {
        const v = { name, n: l.won.length, cols: many(l.won, t(" and ")) };
        before = you ? t("You claimed {cols}!", v) : t("{name} claimed {cols}!", v);
      } else before = you ? t("You stopped.") : t("{name} stopped.", { name });
      before += " ";
    }
    const you = ctx.you(g.turn), v = { name: p.name, dice: g.dice && g.dice.join(" ") };
    if (!mine) return before + t("Waiting for {name}…", v);
    if (g.dice) return you ? t("Your turn: rolled {dice}, pick the pairs", v) : t("{name}'s turn: rolled {dice}, pick the pairs", v);
    if (Object.keys(g.runners).length) return you ? t("Your turn: roll on or stop") : t("{name}'s turn: roll on or stop", v);
    return before + (you ? t("Your turn: roll") : t("{name}'s turn: roll", v));
  },
  result(g) {
    if (!g.done) return null;
    const winners = g.winner >= 0 ? [g.winner] : winnersOf(g);
    const ranked = g.players.map((p, i) => i).sort((a, b) => winners.includes(b) - winners.includes(a) || progress(g, b) - progress(g, a));
    return {
      winners,
      lines: ranked.map(i => { const won = COLS.filter(c => g.claimed[c] === i), v = { name: g.players[i].name, n: won.length, cols: won.join(", ") };
        if (g.players[i].out) return won.length ? t("{name}: claimed {cols} (left)", v) : t("{name}: no columns (left)", v);
        return won.length ? t("{name}: claimed {cols}", v) : t("{name}: no columns", v); }),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
