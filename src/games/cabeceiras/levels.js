// The computer's levels and the championship, whose rounds play at them.
//   look   how often it makes up its mind, ms; ahead: how far ahead it reads the ball, ms
//   slip   how often it does the wrong thing; run: how fast it runs compared with a person; miss: how far
//          off it judges where to stand
export const LEVELS = [
  { id: "easy", name: "Easy", look: 340, ahead: 0, slip: .35, run: .75, miss: 34 },
  { id: "steady", name: "Steady", look: 220, ahead: 50, slip: .2, run: .88, miss: 16, def: true },
  { id: "sharp", name: "Sharp", look: 100, ahead: 90, slip: .05, run: .98, miss: 8 },
  { id: "master", name: "Master", look: 40, ahead: 120, slip: 0, run: 1.1, miss: 2 },
];
export const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

// The championship alone against the computer: whom each round is against (heads.js), where (pitches.js),
// how good they are, and how many steps of every upgrade they come with.
export const CUP = [
  { head: "gil", pitch: "field", level: "easy", ups: 0 },
  { head: "lita", pitch: "beach", level: "easy", ups: 1 },
  { head: "tufao", pitch: "bale", level: "steady", ups: 1 },
  { head: "crista", pitch: "roof", level: "steady", ups: 2 },
  { head: "adosinda", pitch: "fair", level: "sharp", ups: 2 },
  { head: "barbas", pitch: "snow", level: "sharp", ups: 3 },
  { head: "noite", pitch: "moon", level: "master", ups: 3 },
];
// Two people play this many matches of the championship at most: most won takes it.
export const SERIES = 5;
