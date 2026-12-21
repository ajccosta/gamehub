// Cantanhede: the hub-facing module (see games/index.js for the shape). A push-your-luck dice climb.
import { SETTINGS, COLS, newGame, act, removePlayer, claimsOf, progress } from "./rules.js";
import { ICON, die, pic, SHAPES } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const inline = svg => `<span class="ch-inline">${svg}</span>`;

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
    `Climb the eleven columns, 2 to 12, each as tall as its sum is unlikely. On your turn, <b>roll four dice</b> ${inline(die(3) + die(5) + die(2) + die(6))} and split them into two pairs: each pair's sum moves a <b>runner</b> ${inline(pic(SHAPES.runner("#e8473f")))} one step up that column (3 and 5 make 8, 2 and 6 make 8 again: two steps).`,
    "You have <b>three runners</b> a turn. Once they're all out, only their columns can move. Roll again as often as you dare, or <b>stop</b> to keep the climb: your markers move up to the runners.",
    "A roll you can't use at all is a <b>bust</b>: the runners go home and the turn's climb is lost.",
    `Stop at the top of a column to <b>claim</b> it ${inline(pic(SHAPES.flag("#2f7de1")))}: nobody climbs it again. <b>Claim three columns</b> to win (two or four, by the setting).`,
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => `${claimsOf(g, i)}/${g.target}`,
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return "Game over";
    const p = g.players[g.turn], mine = ctx.mine.includes(g.turn), l = g.last;
    const name = i => ctx.you(i) ? "You" : g.players[i].name;
    let before = "";
    if (l && l.type === "bust") before = `${name(l.seat)} bust on ${l.dice.join(" ")}. `;
    if (l && l.type === "stop") before = l.won.length ? `${name(l.seat)} claimed ${l.won.join(" and ")}! ` : `${name(l.seat)} stopped. `;
    if (!mine) return `${before}Waiting for ${p.name}…`;
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    if (g.dice) return `${who} turn: rolled ${g.dice.join(" ")}, pick the pairs`;
    return Object.keys(g.runners).length ? `${who} turn: roll on or stop` : `${before}${who} turn: roll`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((p, i) => i).sort((a, b) => (b === g.winner) - (a === g.winner) || progress(g, b) - progress(g, a));
    return {
      winners: g.winner >= 0 ? [g.winner] : [],
      lines: ranked.map(i => { const won = COLS.filter(c => g.claimed[c] === i);
        return `${g.players[i].name}: ${won.length ? "claimed " + won.join(", ") : "no columns"}${g.players[i].out ? " (left)" : ""}`; }),
    };
  },
  view,
  demo,
  ai,
};
