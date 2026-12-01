// Pass-and-play around one device: each player on this device says which edge of the screen they sit
// at, and the board turns to face whoever's turn it is. Works for every game: the hub rotates the
// box the game draws into (#turner, see styles.css), so games don't know about it.
//
// Remembered in this browser (localStorage): whether it's on, and each player's side by name, so the
// same people around the same phone don't have to set it again.
import { store } from "./utils.js";

// `deg` turns the board so its bottom edge is the player's edge. A new side is one more entry.
export const SIDES = [
  { id: "bottom", icon: "⬇", label: "Bottom", deg: 0 },
  { id: "left", icon: "⬅", label: "Left", deg: 90 },
  { id: "top", icon: "⬆", label: "Top", deg: 180 },
  { id: "right", icon: "➡", label: "Right", deg: -90 },
];
const KEY = "gh-facing";

function load() {
  try { const v = JSON.parse(store.get(KEY)); if (v && typeof v === "object") return { on: v.on !== false, sides: v.sides || {} }; } catch {}
  return { on: true, sides: {} };
}
const saved = load();
const save = () => store.set(KEY, JSON.stringify(saved));

export const facingOn = () => saved.on;
export function setFacingOn(on) { saved.on = !!on; save(); }
export const sideOf = name => SIDES.find(s => s.id === saved.sides[name]) || SIDES[0];
export function setSide(name, id) { saved.sides[name] = id; save(); }

// Only worth it when several players share this device.
export const passAndPlay = mine => mine.length > 1;

// How far to turn the board now. On someone else's turn it stays facing the last local player,
// so the board doesn't spin back and forth.
let lastDeg = 0;
export function facingDeg(seats, mine, turn) {
  if (!saved.on || !passAndPlay(mine)) return lastDeg = 0;
  if (turn >= 0 && mine.includes(turn) && seats[turn]) lastDeg = sideOf(seats[turn].name).deg;
  return lastDeg;
}
