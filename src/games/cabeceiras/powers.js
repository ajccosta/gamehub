// The power-ups, one entry each. A bubble with one floats over the pitch until the ball goes through it;
// it then counts for whoever touched the ball last.
//   who   whom it changes: "me" the one who touched it last, "them" the other, "ball" the ball
//   tone  the bubble's colour: good for whoever takes it, bad for them, or odd (for everybody)
//   ms    how long it lasts (0: it does its thing at once)
//   mul   what it multiplies meanwhile. Players have run, jump, kick, size and goal (the size of the goal
//         they defend); the ball has r (its size), bounce and grav
//   drop  what it throws onto the pitch, from THINGS, and how many
import { msg } from "./words.js";

export const POWERS = [
  { id: "fast", name: msg("Faster"), who: "me", tone: "good", ms: 8000, mul: { run: 1.45 } },
  { id: "slow", name: msg("Slower"), who: "me", tone: "bad", ms: 6000, mul: { run: .55 } },
  { id: "high", name: msg("Higher jumps"), who: "me", tone: "good", ms: 9000, mul: { jump: 1.3 } },
  { id: "low", name: msg("Lower jumps"), who: "me", tone: "bad", ms: 7000, mul: { jump: .6 } },
  { id: "freezeThem", name: msg("Opponent frozen"), who: "them", tone: "good", ms: 3000, mul: { run: 0, jump: 0, kick: 0 }, ice: true },
  { id: "freezeMe", name: msg("Frozen"), who: "me", tone: "bad", ms: 2500, mul: { run: 0, jump: 0, kick: 0 }, ice: true },
  { id: "goalThem", name: msg("Bigger goal to shoot at"), who: "them", tone: "good", ms: 9000, mul: { goal: 1.4 } },
  { id: "goalMe", name: msg("Smaller goal to defend"), who: "me", tone: "good", ms: 9000, mul: { goal: .65 } },
  { id: "goalBad", name: msg("Bigger goal to defend"), who: "me", tone: "bad", ms: 8000, mul: { goal: 1.4 } },
  { id: "grow", name: msg("Giant"), who: "me", tone: "good", ms: 9000, mul: { size: 1.4 } },
  { id: "shrink", name: msg("Tiny"), who: "me", tone: "bad", ms: 7000, mul: { size: .65 } },
  { id: "leg", name: msg("Broken leg for the opponent"), who: "them", tone: "good", ms: 7000, mul: { run: .6, jump: .5, kick: 0 }, plaster: true },
  { id: "bigBall", name: msg("Big ball"), who: "ball", tone: "odd", ms: 9000, mul: { r: 1.8 } },
  { id: "smallBall", name: msg("Small ball"), who: "ball", tone: "odd", ms: 9000, mul: { r: .6 } },
  { id: "bouncy", name: msg("Bouncy ball"), who: "ball", tone: "odd", ms: 9000, mul: { bounce: 1.35 } },
  { id: "dead", name: msg("Flat ball"), who: "ball", tone: "odd", ms: 7000, mul: { bounce: .3 } },
  { id: "bombs", name: msg("Bombs"), who: "ball", tone: "odd", ms: 0, drop: ["bomb", 3] },
  { id: "invader", name: msg("Goat on the pitch"), who: "ball", tone: "odd", ms: 0, drop: ["goat", 1] },
];
export const powerOf = id => POWERS.find(p => p.id === id);
