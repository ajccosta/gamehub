// Telhado's tables: the rooftops, what you shoot with and the round's twist. Each round draws one of
// each; a new one is one more entry here (and, for a weapon, its picture in art.js).
//
// Lengths are in world units (the picture is W × H, y pointing down; a body is about 27 tall), speeds in
// units per second, angles in radians, times in ms.
import { scope } from "../../i18n.js";

const { msg } = scope("telhado");
export const W = 280, H = 170;

// The rooftops. `boxes` are what you stand on, {x, y, w, h}: x, y is the top left corner.
//   look    how it's drawn (art.js LOOKS); a wall's own colour is `wall`
//   move    {dx?, dy?, ms}: it goes back and forth by that much every `ms`
//   bounce  how much of a fall it gives back, instead of nearly nothing
// `starts` are where the two bodies' middles begin, x only: they stand on whatever is below.
const DEEP = H + 40;    // walls go down past the picture
const wall = (x, y, w, colour) => ({ x, y, w, h: DEEP - y, look: "wall", wall: colour });
export const ROOFS = [
  { id: "terrace", name: msg("The terrace"), starts: [75, 205], boxes: [wall(30, 112, 220, "#e9d3a7")] },
  { id: "alley", name: msg("The alley"), starts: [65, 215], boxes: [wall(18, 112, 106, "#e8b4a0"), wall(156, 112, 106, "#a9cfd3")] },
  { id: "attic", name: msg("The attic"), starts: [62, 218], boxes: [wall(30, 118, 220, "#d9c2e0"), { x: 104, y: 101, w: 72, h: 17, look: "tiles" }] },
  { id: "chimney", name: msg("The chimney"), starts: [70, 210], boxes: [wall(28, 114, 224, "#f0c987"), { x: 131, y: 88, w: 18, h: 26, look: "chimney" }] },
  { id: "patio", name: msg("The patio"), starts: [58, 222], boxes: [wall(22, 100, 72, "#f3e6cf"), wall(186, 100, 72, "#f3e6cf"), wall(94, 122, 92, "#d8b98a")] },
  { id: "lift", name: msg("The lift"), starts: [62, 218], boxes: [wall(20, 110, 84, "#b9d1a4"), wall(176, 110, 84, "#b9d1a4"), { x: 114, y: 110, w: 52, h: 7, look: "plank", move: { dy: 24, ms: 4200 } }] },
  { id: "awnings", name: msg("The awnings"), starts: [100, 180], boxes: [wall(72, 104, 136, "#f0b8a8"), { x: 28, y: 128, w: 44, h: 7, look: "awning", bounce: .95 }, { x: 208, y: 128, w: 44, h: 7, look: "awning", bounce: .95 }] },
  { id: "cradle", name: msg("The cradle"), starts: [95, 185], boxes: [{ x: 62, y: 112, w: 156, h: 9, look: "plank", ropes: true, move: { dx: 22, ms: 5200 } }] },
];

// The weapons. The arm goes up at `rise` rad/s while the button is held, and letting go fires.
//   speed, drop    how fast the shot leaves, and how strongly gravity pulls it
//   r              its size
//   push, lift     how hard it knocks a body along its way, and up
//   recoil         how hard it knocks the shooter back
//   reload         the wait before the arm goes up again
//   pellets, spread   shots at once, and the angle between them
//   burst          {n, ms}: that many shots, that far apart
//   bounces        how many times it comes off a wall before it's spent
//   blast          {r, push}: it goes off where it lands, knocking everybody that near, the shooter too
//   thrown         it leaves the hand itself, which stays empty until the next
//   life           how long it flies, if not until it leaves the picture
//   sound          sounds.js; `shot`, how it's drawn in the air (art.js SHOTS)
export const WEAPONS = [
  { id: "pistol", name: msg("Pistol"), rise: 2.7, speed: 340, drop: 50, r: 1.8, push: 125, lift: 55, recoil: 45, reload: 650, sound: "pop", shot: "bullet" },
  { id: "shotgun", name: msg("Shotgun"), rise: 2.5, speed: 330, drop: 40, r: 1.5, push: 50, lift: 20, recoil: 135, reload: 1150, pellets: 5, spread: .085, life: 330, sound: "boom", shot: "pellet" },
  { id: "rifle", name: msg("Rifle"), rise: 2, speed: 620, drop: 0, r: 1.8, push: 205, lift: 70, recoil: 95, reload: 1400, sound: "crack", shot: "bullet" },
  { id: "nailer", name: msg("Nail gun"), rise: 2.7, speed: 360, drop: 60, r: 1.5, push: 62, lift: 26, recoil: 22, reload: 850, burst: { n: 3, ms: 95 }, sound: "tack", shot: "nail" },
  { id: "firework", name: msg("Firework"), rise: 2.4, speed: 175, drop: 0, r: 2.8, push: 60, lift: 30, recoil: 50, reload: 1500, blast: { r: 44, push: 235 }, sound: "whoosh", shot: "firework" },
  { id: "tennis", name: msg("Ball cannon"), rise: 2.7, speed: 250, drop: 260, r: 3.6, push: 140, lift: 60, recoil: 55, reload: 700, bounces: 4, sound: "thunk", shot: "tennis" },
  { id: "cod", name: msg("Dried cod"), rise: 3, speed: 215, drop: 230, r: 6, push: 215, lift: 90, recoil: 0, reload: 1250, thrown: true, sound: "swish", shot: "cod" },
];

// What falls on a round with flower pots: a shot nobody made.
export const POT = { id: "pot", speed: 30, drop: 260, r: 5, push: 120, lift: -10, shot: "pot" };

// The twists. Everything but id and name is a change to the physics, over the usual ones in PHYSICS.
export const PHYSICS = { gravity: 500, grip: .9, head: 6, jump: 225, jumps: 1, recoil: 1, push: .85, wind: 0, pots: 0 };
export const TWISTS = [
  { id: "moon", name: msg("Low gravity"), gravity: 260, jump: 190 },
  { id: "wind", name: msg("Windy"), wind: 85 },
  { id: "rain", name: msg("Slippery roof"), grip: .12 },
  { id: "heads", name: msg("Big heads"), head: 10 },
  { id: "kick", name: msg("Strong recoil"), recoil: 2.6 },
  { id: "double", name: msg("Double jump"), jumps: 2 },
  { id: "pots", name: msg("Falling flower pots"), pots: 1500 },
];

export const byId = (table, id) => table.find(e => e.id === id);
