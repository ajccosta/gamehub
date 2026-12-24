// Charlatan the Dice game: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, RES_INFO, newGame, act, removePlayer, winners, total, MAX_ROLLS } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { FACES } from "./art.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("charlatan");

export default {
  id: "charlatan",
  name: "Charlatan the Dice Game",
  category: "dice",
  emoji: "🎲",
  // A resource die seen from a corner: grain on top, ore and lumber on the sides, slanted onto the
  // cube from their 10×10 faces (art.js).
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true">
    <g transform="matrix(1.3 -.75 1.3 .75 3 9.5)"><rect width="10" height="10" fill="${RES_INFO.grain.color}"/>${FACES.grain}</g>
    <g transform="matrix(1.3 .75 0 1.4 3 9.5)"><rect width="10" height="10" fill="${RES_INFO.ore.color}"/>${FACES.ore}</g>
    <g transform="matrix(1.3 -.75 0 1.4 16 17)"><rect width="10" height="10" fill="${RES_INFO.lumber.color}"/>${FACES.lumber}</g>
    <path d="M16 2 29 9.5v14L16 31 3 23.5v-14zM3 9.5 16 17l13-7.5M16 17v14" fill="none" stroke="rgb(0 0 0 / .45)" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  tagline: "Roll resources, build your island.",
  minPlayers: 1,
  maxPlayers: 8,
  css: new URL("./style.css", import.meta.url).href,
  pickPlayer: true, // everyone has their own island: the player strip picks whose is shown
  rules: [
    "Everyone builds their own island. On your turn roll the six resource dice <b>up to three times</b>, keeping any dice you like between rolls.",
    "Spend the dice on <b>roads</b>, <b>settlements</b>, <b>cities</b> and <b>knights</b> (costs are under the board). Roads must connect to your network; settlements, cities and knights go in number order.",
    "<b>Two gold</b> buy one resource of your choice. Each knight you've built can stand in <b>once</b> for its hex's resource; the last knight for any.",
    "Each turn scores what you built that turn. <b>Build nothing and lose 2 points.</b> After the last round, the highest total wins.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(total(g.players[i])),
  status(g, ctx) {
    if (g.done) return tx("Game over");
    const p = g.players[g.turn], t = g.t, mineNow = ctx.mine.includes(g.turn);
    const yours = ctx.you(g.turn), name = p.name;
    const round = tx("Round {n}/{total} · ", { n: Math.min(g.round, g.rounds), total: g.rounds });
    if (!mineNow) return round + tx("Waiting for {name}…", { name });
    if (t.rolls === 0) return round + (yours ? tx("Your turn: roll the dice") : tx("{name}'s turn: roll the dice", { name }));
    if (!t.building && t.rolls < MAX_ROLLS) return round + (yours ? tx("Your turn: keep dice and reroll, or build") : tx("{name}'s turn: keep dice and reroll, or build", { name }));
    return round + (yours ? tx("Your turn: build, then end your turn") : tx("{name}'s turn: build, then end your turn", { name }));
  },
  result(g) {
    const w = winners(g);
    if (!w) return null;
    const ranked = g.players.map((p, i) => [p, i]).sort((a, b) => total(b[0]) - total(a[0]));
    return { winners: w, lines: ranked.map(([p]) => tx("{name}: {n}", { name: p.name, n: total(p) }) + (p.out ? tx(" (left)") : "")) };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
