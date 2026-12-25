// What the championship's shop sells: each step of an upgrade adds `step` to what the player has
// (run, jump and kick as in powers.js), up to MAX_UP steps, each dearer than the last.
import { msg } from "./words.js";

export const UPGRADES = [
  { id: "run", name: msg("Speed"), step: .06 },
  { id: "jump", name: msg("Jump##upgrade"), step: .04 },
  { id: "kick", name: msg("Kick##upgrade"), step: .07 },
];
export const MAX_UP = 5;
export const priceOf = have => 40 + have * 20;
// What a match pays.
export const PAY = { win: 80, loss: 50, goal: 10 };
