// Pass-and-play around one device: each player on this device says which edge of the screen they sit
// at, and the game screen (player strip, status, buttons and board) turns to face whoever's turn it
// is. Works for every game: the hub rotates its own column (see styles.css). A game whose board reads
// the same from every side sets `stillBoard`, and the hub turns its board back so only the UI moves.
//
// Remembered in this browser (localStorage): whether it's on, and each player's side by name, so the
// same people around the same phone don't have to set it again.
import { store } from "./utils.js";

// `deg` turns the screen so its bottom edge is the player's edge. A new side is one more entry.
export const SIDES = [
  { id: "bottom", icon: "⬇", label: "Bottom edge", sits: "{name}, sits at the bottom", deg: 0 },
  { id: "left", icon: "⬅", label: "Left edge", sits: "{name}, sits at the left", deg: 90 },
  { id: "top", icon: "⬆", label: "Top edge", sits: "{name}, sits at the top", deg: 180 },
  { id: "right", icon: "➡", label: "Right edge", sits: "{name}, sits at the right", deg: -90 },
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

// How far to turn the screen now. On someone else's turn it stays facing the last local player,
// so it doesn't spin back and forth.
let lastDeg = 0;
export function facingDeg(seats, mine, turn) {
  if (!saved.on || !passAndPlay(mine)) return lastDeg = 0;
  if (turn >= 0 && mine.includes(turn) && seats[turn]) lastDeg = sideOf(seats[turn].name).deg;
  return lastDeg;
}
