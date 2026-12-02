// Charlatan the Dice game: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, newGame, act, removePlayer, winners, total, MAX_ROLLS } from "./rules.js";
import { view } from "./view.js";
import { demo } from "./demo.js";

export default {
  id: "charlatan",
  name: "Charlatan the Dice Game",
  emoji: "🎲",
  // A resource die seen from a corner: grain on top, ore and lumber on the sides. Each face is drawn
  // on a 10×10 grid and slanted onto the cube.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true">
    <g transform="matrix(1.3 -.75 1.3 .75 3 9.5)"><rect width="10" height="10" fill="#e8c547"/>
      <path d="M5 9.2V3" stroke="#9a7417" stroke-width=".6" stroke-linecap="round"/>
      <g fill="#9a7417"><ellipse cx="5" cy="2" rx=".6" ry="1.1"/>${[3.6, 5.3, 7].map(y => `<ellipse cx="4.1" cy="${y}" rx=".6" ry="1.1" transform="rotate(-35 4.1 ${y})"/><ellipse cx="5.9" cy="${y}" rx=".6" ry="1.1" transform="rotate(35 5.9 ${y})"/>`).join("")}</g></g>
    <g transform="matrix(1.3 .75 0 1.4 3 9.5)"><rect width="10" height="10" fill="#8c94a6"/>
      <path d="M1.2 8.5 4.3 2.5 6 5.3 7.2 3.8 9 8.5z" fill="#5d6475"/><path d="M3.4 4.2 4.3 2.5 5.2 4.1 4.3 4.7z" fill="#fff"/></g>
    <g transform="matrix(1.3 -.75 0 1.4 16 17)"><rect width="10" height="10" fill="#3f9b57"/>
      <path d="M5 1.5 8.2 7H1.8z" fill="#22603a"/><rect x="4.4" y="7" width="1.2" height="1.8" fill="#6d4a2a"/></g>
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
  newGame: (players, settings) => newGame(players, settings),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer,
  turnOf: g => g.done ? -1 : g.turn,
  score: (g, i) => String(total(g.players[i])),
  status(g, ctx) {
    if (g.done) return "Game over";
    const p = g.players[g.turn], t = g.t, mineNow = ctx.mine.includes(g.turn);
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    const round = `Round ${Math.min(g.round, g.rounds)}/${g.rounds} · `;
    if (!mineNow) return `${round}Waiting for ${p.name}…`;
    if (t.rolls === 0) return `${round}${who} turn: roll the dice`;
    if (!t.building && t.rolls < MAX_ROLLS) return `${round}${who} turn: keep dice and reroll, or build`;
    return `${round}${who} turn: build, then end your turn`;
  },
  result(g) {
    const w = winners(g);
    if (!w) return null;
    const ranked = g.players.map((p, i) => [p, i]).sort((a, b) => total(b[0]) - total(a[0]));
    return { winners: w, lines: ranked.map(([p]) => `${p.name}: ${total(p)}${p.out ? " (left)" : ""}`) };
  },
  view,
  demo,
};
