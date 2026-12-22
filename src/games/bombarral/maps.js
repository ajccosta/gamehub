// Bombarral's arenas, one entry each. They share the grid (rules.js) and differ in how much stands on
// it and how it looks: `soft` is the share of free cells that start with a block to break, `loot` the
// share of those blocks hiding a power-up, and the rest are colours for art.js. The lobby lists them
// by name, so a new arena is one new entry here.
//   floor, floor2   the chequered ground       stone, stoneTop   pillars, the rim and falling blocks
//   crate           which block picture (art.js PICS) stands on it     wood, wood2   that block's colours

import { scope } from "../../i18n.js";

const { msg } = scope("bombarral");

export const MAPS = [
  { id: "orchard", name: msg("The Orchard"), soft: 0.72, loot: 0.4,
    floor: "#b9d08b", floor2: "#aec77e", stone: "#7d7f78", stoneTop: "#a3a69c", crate: "crate", wood: "#c4924f", wood2: "#8a6232" },
  { id: "cellar", name: msg("The Wine Cellar"), soft: 0.8, loot: 0.45,
    floor: "#a99ba0", floor2: "#9f9096", stone: "#4c4149", stoneTop: "#6b5c66", crate: "cask", wood: "#a8623c", wood2: "#5e3324" },
  { id: "square", name: msg("The Town Square"), soft: 0.6, loot: 0.4,
    floor: "#e6dcc6", floor2: "#dacdb2", stone: "#5b7fa3", stoneTop: "#86a8c8", crate: "bricks", wood: "#cc7352", wood2: "#f0d9c0" },
  { id: "field", name: msg("The Open Field"), soft: 0.35, loot: 0.6,
    floor: "#dfc98d", floor2: "#d5bd7d", stone: "#8b6f4a", stoneTop: "#b0915f", crate: "bale", wood: "#efc94f", wood2: "#b98a22" },
];
