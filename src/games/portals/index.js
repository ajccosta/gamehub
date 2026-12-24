// Portals, hub-facing module (see src/games/index.js for the contract).
import * as rules from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("portals");

export default {
  id: "portals",
  name: "Portals",
  category: "action",
  added: "2026-12-24",
  icon,
  tagline: "Open two linked portals and find the way out.",
  minPlayers: 1,
  maxPlayers: rules.MAX_PLAYERS,
  onePerDevice: true,
  needsAll: true,
  stillBoard: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Walk with <b>A / D</b> or the arrows and jump with <b>W</b> or <b>space</b>. Aim with the mouse: a left click opens your first portal and a right click (or Shift-click) your second, on <b>white panels</b> only. Dark steel takes no portals.",
    "On a phone, walk and jump with the buttons, pick a portal and touch the panel where you want it. Drag to aim; it opens when you let go.",
    "What goes into one portal comes out of the other <b>just as fast</b>: fall or run on <b>orange gel</b> into one to fly out across a gap. A portal in the floor is a hole. <b>Blue gel</b> bounces you, and <b>red lasers</b> go through portals too.",
    "Press <b>E</b> to pick up a <b>cube</b> or put it down: on a red button, it holds the button. A <b>violet field</b> dissolves cubes and closes the portals of whoever walks through it. If a chamber goes wrong, <b>R</b> starts it again for everyone.",
    "A <b>number</b> on a button is also on what it works: a door, bars or a bridge of light. Bars let portal shots through. <b>Green</b> buttons only feel people, a button with a <b>clock</b> lets go by itself, and a <b>lever</b> stays on.",
    "Get to the open door to finish a chamber. <b>One, two, three or four</b> players each get chambers of their own, and nobody gets through them with someone missing. Each of you has a pair of portals with your mark on it, everyone can use all of them, and you must <b>all be at the door</b>.",
    "Pick the chamber to start in when you set up the game; the ones you have finished have a <b>✓</b>. If someone leaves, the rest go on with the chambers for as many as are left.",
  ],
  settings: rules.SETTINGS,
  newGame: (players, settings, now) => rules.newGame(players, settings, now),
  act: (g, seat, a, now) => rules.act(g, seat, a, now),
  tick: rules.tick,
  removePlayer: rules.removePlayer,
  turnOf: rules.turnOf,
  score: g => `${Math.min(g.chamber, g.chambers.length)}/${g.chambers.length}`,
  status(g) {
    if (g.done) return t("All chambers cleared!");
    const ch = rules.chamberOf(g);
    return t("Chamber {n} of {total}: {name}", { n: g.chamber + 1, total: g.chambers.length, name: tr(ch.name) });
  },
  result: rules.result,
  view,
  recording: { mine: false, waits: true },
  demo,
};
