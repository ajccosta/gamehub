// The room Darts and Real Pool are played in: floorboards, a rug, four walls and what hangs on them, as
// the faces space.js draws, and whoever else is standing there. One room, so the two look like the same bar.
import { ring } from "./space.js";

export const ROOM = { floor: "#6d5340", board: "#5f4737", rug: "#7a3b3b", rugEdge: "#d9b98a", walls: ["#46596b", "#3f5161", "#46596b", "#3f5161"], skirting: "#e8efe9",
  frame: "#d9b98a", wood: "#6b4226", dark: "#3b2a1e", glass: "#9fc4dd", pane: "#e8efe9", light: "#f7f4ea", red: "#d63a2f", green: "#2e8b4f", slate: "#26302c", chalk: "#c9d2cc", leg: "#3b2416", cloth: "#2f8a57", skin: "#e3bb94" };

// What can hang on a wall: shapes in cm from its middle and up from the floor, each a box [left, low,
// right, high], a disc [along, high, radius] or any outline [[along, high]…].
const cueAt = x => ({ box: [x - 1, 62, x + 1, 205], fill: ROOM.frame });
const pane = (x, z) => ({ box: [x, z, x + 48, z + 48], fill: ROOM.glass });
export const DECOR = {
  window: [{ box: [-57, 95, 57, 209], fill: ROOM.pane }, pane(-52, 100), pane(4, 100), pane(-52, 156), pane(4, 156)],
  dartboard: [{ disc: [0, 172, 34], fill: ROOM.dark }, { disc: [0, 172, 27], fill: ROOM.light }, { disc: [0, 172, 20], fill: ROOM.green }, { disc: [0, 172, 16], fill: ROOM.light }, { disc: [0, 172, 6], fill: ROOM.red }],
  cues: [{ box: [-46, 55, 46, 70], fill: ROOM.wood }, { box: [-46, 178, 46, 188], fill: ROOM.wood }, ...[-36, -18, 0, 18, 36].map(cueAt)],
  picture: [{ box: [-50, 115, 50, 195], fill: ROOM.frame }, { box: [-44, 121, 44, 189], fill: ROOM.cloth }, { disc: [-14, 148, 13], fill: ROOM.light }, { disc: [16, 160, 13], fill: ROOM.red }],
  slate: [{ box: [-24, 128, 24, 206], fill: ROOM.wood }, { box: [-21, 131, 21, 203], fill: ROOM.slate }, ...[-15, 5].flatMap((x, k) => [192, 183, 174, 165, 156, 147].slice(0, 6 - k).map(z => ({ box: [x, z, x + 7 + (z * 7 + k) % 5, z + 2.2], fill: ROOM.chalk }))), { box: [-.4, 137, .4, 197], fill: ROOM.chalk }, { box: [-15, 126, 6, 129], fill: ROOM.frame }],
  door: [{ box: [-50, 0, 50, 212], fill: ROOM.pane }, { box: [-43, 0, 43, 205], fill: ROOM.wood }, { box: [-32, 115, 32, 190], fill: ROOM.dark }, { box: [-32, 20, 32, 95], fill: ROOM.dark }, { disc: [36, 104, 3.5], fill: ROOM.frame }],
};

const corners = ([x0, y0, x1, y1], m = 0) => [[x0 - m, y0 - m], [x1 + m, y0 - m], [x1 + m, y1 + m], [x0 - m, y1 + m]];
// The sides of a box [x0, y0, x1, y1] made `m` wider, each from its first corner to its second, with `n`
// pointing out of it: the one at y0, at x1, at y1 and at x0.
export const boxSides = (box, m) => corners(box, m).map((a, i, p) => ({ a, b: p[(i + 1) % 4], n: [[0, -1], [1, 0], [0, 1], [-1, 0]][i] }));

// box     the room's walls                 floor, height  the floor's level, and the walls' height from it
// panel   how high the wood panelling goes up the walls, if there is any
// rugs    [{box, edge, fill}…], edge cm of border
// things  [{wall, at, shapes}…]: on which wall (as in boxSides), how far along it from the left as you
//         face it (0..1), and shapes as in DECOR
export function parlour({ box, floor = 0, height, panel = 0, rugs = [], things = [] }) {
  const list = [], add = (points, fill, more) => list.push({ layer: "room", points, fill, ...more });
  const area = (b, m, fill) => add(corners(b, m).map(p => [...p, floor]), fill), [x0, y0, x1, y1] = box;
  area(box, 0, ROOM.floor);
  for (let y = y0 + 40; y < y1; y += 40) add([[x0, y, floor], [x1, y, floor]], "none", { line: ROOM.board });
  for (const { box: b, edge = 7, fill = ROOM.rug } of rugs) { area(b, 0, ROOM.rugEdge); area(b, -edge, fill); }
  const walls = boxSides(box, 0).map(({ a, b, n }) => ({ a, d: [-n[1], n[0]], len: Math.hypot(b[0] - a[0], b[1] - a[1]) }));
  const on = ({ a, d }, u, h) => [a[0] + d[0] * u, a[1] + d[1] * u, floor + h];
  const put = (w, u, { box: b, disc, outline, fill }) => add((b ? [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]
    : disc ? ring(disc[0], disc[1], 0, disc[2], 36) : outline).map(([x, y]) => on(w, u + x, y)), fill);
  walls.forEach((w, i) => { put(w, 0, { box: [0, 0, w.len, height], fill: ROOM.walls[i] });
    if (panel) {
      put(w, 0, { box: [0, 0, w.len, panel], fill: ROOM.wood });
      for (let u = 30; u < w.len; u += 30) put(w, u, { box: [-.7, 0, .7, panel], fill: ROOM.dark });
      put(w, 0, { box: [0, panel, w.len, panel + 6], fill: ROOM.frame });
    }
    put(w, 0, { box: [0, 0, w.len, 11], fill: ROOM.skirting });
  });
  for (const { wall, at, shapes } of things) for (const s of shapes) put(walls[wall], walls[wall].len * at, s);
  return list;
}

// Someone standing there, seen from anywhere: SVG text in cm across, and down from 80 cm off the floor.
// Drawn in the colour they play in; with their `back` to you, it's all hair.
export const person = (color, back) => `<path d="M-15 0H15L13 80H3L0 20L-3 80H-13Z" fill="${ROOM.dark}"/><path d="M-17 -58Q0 -68 17 -58L25 -14H18L15 -36V4H-15V-36L-18 -14H-25Z" fill="${color}"/><circle cy="-78" r="12.5" fill="${ROOM.skin}"/><path d="M-12.5 -78A12.5 12.5 0 0 1 12.5 -78Q0 ${back ? -61 : -84} -12.5 -78Z" fill="${ROOM.dark}"/>`;
