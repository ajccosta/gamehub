// Pass-and-play around one device: the players on this device say where they sit round it (table.js),
// and the game screen (player strip, status, buttons and board) turns to the edge nearest whoever's
// turn it is. Works for every game: the hub rotates its own column (see styles.css). A game whose board
// reads the same from every side sets `stillBoard`, and the hub turns its board back so only the UI moves.
//
// Remembered in this browser (localStorage): whether it's on, and each player's spot by name, so the
// same people around the same phone don't have to set it again.
import { store } from "./utils.js";
import { SIDES, sideAt, keysOf, seatEveryone, turnTo } from "./table.js";

const KEY = "gh-facing";
export const isTouch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

// {on, placed, given} from what was saved. `on` is undefined until someone says. Saves from before
// spots kept a side per player ({on, sides}): they become the middle of that side.
export function readSaved(text) {
  let v = null;
  try { v = JSON.parse(text); } catch {}
  if (!v || typeof v !== "object") return { on: undefined, placed: {}, given: {} };
  const spots = o => Object.fromEntries(Object.entries(o || {}).filter(([, d]) => Number.isFinite(d)));
  const old = Object.entries(v.sides || {}).map(([name, id]) => [name, SIDES.find(s => s.id === id)?.deg]);
  return { on: typeof v.on === "boolean" ? v.on : undefined, placed: { ...spots(Object.fromEntries(old)), ...spots(v.placed) }, given: spots(v.given) };
}
let saved = readSaved(store.get(KEY));
const save = next => {
  const was = JSON.stringify(saved), now = JSON.stringify(saved = { ...saved, ...next });
  if (now !== was) store.set(KEY, now);
};

// Until someone says: on for a phone or tablet, which lies on a table. A computer's screen stands up, so
// there it waits for them to lay the table out.
export const facingOn = () => saved.on ?? isTouch();
export const setFacingOn = on => save({ on: !!on });
export const showsTable = () => saved.on !== false;

// Where everyone sits, given the names of all the players on this device in seat order.
export function spotsOf(names) {
  const { spots, placed, given } = seatEveryone(keysOf(names), saved.placed, saved.given);
  save({ placed, given });
  return spots;
}
export function placeAt(names, i, deg) {
  save({ on: saved.on ?? true, placed: { ...saved.placed, [keysOf(names)[i]]: deg } });
}
// A player who changes their name stays in their chair.
export function renameSpot(from, to) {
  if (from === to) return;
  const placed = { ...saved.placed }, given = { ...saved.given };
  if (from in placed) placed[to] = placed[from];
  else if (from in given && !(to in placed)) given[to] = given[from];
  delete placed[from]; delete given[from];
  save({ placed, given });
}

// Only worth it when several players share this device.
export const passAndPlay = mine => mine.length > 1;

// How far to turn the screen now. On someone else's turn it stays facing the last local player,
// so it doesn't spin back and forth.
let lastDeg = 0;
export function facingDeg(seats, mine, turn) {
  if (!facingOn() || !passAndPlay(mine)) return lastDeg = 0;
  if (turn >= 0 && mine.includes(turn) && seats[turn])
    lastDeg = -turnTo(sideAt(spotsOf(mine.map(i => seats[i].name))[mine.indexOf(turn)]).deg, 0) || 0;
  return lastDeg;
}
