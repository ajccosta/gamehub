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
  stillBoard: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Walk with <b>A / D</b> or the arrows and jump with <b>W</b> or <b>space</b>. Aim with the mouse: a left click opens your first portal and a right click (or Shift-click) your second, on <b>white panels</b> only. Dark steel takes no portals.",
    "On a phone, walk and jump with the buttons, pick a portal and touch the panel where you want it. Drag to aim; it opens when you let go.",
    "What goes into one portal comes out of the other <b>just as fast</b>: fall or run on <b>orange gel</b> into one to fly out across a gap. A portal in the floor is a hole. <b>Blue gel</b> bounces you, and <b>red lasers</b> go through portals too.",
    "Press <b>E</b> to pick up a <b>cube</b> or put it down: on a red button, it holds the button. A <b>violet field</b> dissolves cubes and closes the portals of whoever walks through it. If a chamber goes wrong, <b>R</b> starts it again.",
    "Get to the open door to finish a chamber. With two players you each have your own pair of portals, both of you can use all four, and you must <b>both be at the door</b>.",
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
