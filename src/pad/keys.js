// A phone's touch controls for what the screen asks for (`face`, wire.js): which parts to draw and what each says.
// Every part always has the same place, so a thumb finds it again in the next game.
import { BUTTONS } from "./layouts.js";

const WAYS = ["up", "down", "left", "right"];
// A stick as the games name it -> the part that stands for it. `move` can be either: a D-pad is easier to step with.
const PART = { lstick: "left", aim: "right", dpad: "cross", move: "left" }, STEPS = { ...PART, move: "cross" };
export const PARTS = ["steer", "left", "right", "cross", ...Object.keys(BUTTONS).filter(n => !WAYS.includes(n))];

// Whether the game steers with its stick (`steer` in its table, direct.js): two keys to hold are then in its place.
export const steers = face => face.kind === "play" && face.controls.some(c => c.steer);
// -> {part: {text, off}}, with only the parts that do something in this game. `off`: not just now. `stick`: this
// phone's owner would rather steer with the stick.
export function keysOf(face, stick = false) {
  const keys = {}, part = face.kind === "play" ? PART : STEPS;
  for (const c of face.controls) for (const on of c.on) {
    const name = WAYS.includes(on) ? "cross" : c.steer && !stick && face.kind === "play" ? "steer" : part[on] || on, was = keys[name];
    if (!was || was.off && !c.off) keys[name] = { text: c.text, off: c.off };
  }
  return keys;
}

// Where a finger is on the D-pad, from -1 to 1 -> the ways it presses: one, or two on a diagonal if `eight`.
export function waysAt(x, y, eight) {
  if (Math.hypot(x, y) < .2) return [];
  const h = x < 0 ? "left" : "right", v = y < 0 ? "up" : "down", ax = Math.abs(x), ay = Math.abs(y);
  if (eight && Math.min(ax, ay) > Math.max(ax, ay) * .414) return [h, v];
  return [ax > ay ? h : v];
}
// Where a finger is on a stick -> how far it leans, never past the rim.
export const leanAt = (x, y) => { const far = Math.max(1, Math.hypot(x, y)); return { x: x / far, y: y / far }; };
