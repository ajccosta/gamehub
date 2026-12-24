// The pitches, one entry each. What an entry can change:
//   bounce  how much of its speed the ball keeps off the ground; roll: how much of its roll it keeps each second
//   grip    how quickly players get going and stop (1 at once, small on ice); grav: pull on everything
//   wind    how hard the wind pushes the ball, blowing one way and then the other
//   solids  things in the way: lines [x1, y1, x2, y2, half thickness] the ball and the players bounce off,
//           x from the middle of the pitch and y up from the ground; `sway` {x, y, every} moves them all
//           back and forth by that much, there and back in `every` ms
//   look    colours: sky, far (what stands behind), ground, line (the grass's top edge), solid; `back` names
//           the scenery in art.js
import { msg } from "./words.js";

export const PITCHES = [
  { id: "field", name: msg("Village field"), look: { sky: "#a9d6ea", far: "#7fb069", ground: "#3f9150", line: "#4a9c5a", back: "hills" } },
  { id: "beach", name: msg("Beach"), bounce: .5, roll: .3, look: { sky: "#bfe6f2", far: "#3a8fb7", ground: "#e6c88a", line: "#f0d8a4", back: "sea" } },
  { id: "snow", name: msg("Snowy mountain"), grip: .1, roll: .85, look: { sky: "#cfdce8", far: "#9fb2c6", ground: "#eef3f7", line: "#ffffff", back: "peaks" } },
  { id: "bale", name: msg("Threshing floor"), solids: [[-13, 9, 13, 9, 9], [-5, 24, 5, 24, 8]], look: { sky: "#f3dba6", far: "#c99a4b", ground: "#b98b52", line: "#cfa468", solid: "#e2b84a", back: "barn" } },
  { id: "roof", name: msg("Rooftop"), wind: 210, look: { sky: "#f2b99a", far: "#8a5a6a", ground: "#b5563c", line: "#cb6b4e", back: "city" } },
  { id: "fair", name: msg("Summer fair"), solids: [[-34, 124, 34, 124, 5]], sway: { x: 90, y: 0, every: 7000 }, look: { sky: "#2b3358", far: "#3d4778", ground: "#4b7f52", line: "#5b9562", solid: "#f2c230", back: "fair" } },
  { id: "moon", name: msg("The Moon"), grav: .45, bounce: .82, look: { sky: "#191c2e", far: "#2c3150", ground: "#a8abb5", line: "#c1c4cc", back: "stars" } },
];
