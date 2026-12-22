// Mini Golf's course: each hole is one entry, in course units on a W × H table (the tee usually near the
// bottom, the cup near the top).
//   name, par
//   tee: [x, y], cup: [x, y]
//   walls: [[x, y], ...] the boundary, a closed loop round the felt
//   blocks: [[[x, y], ...]] solid islands inside, each a closed loop (optional)
//   baffles: [[[x, y], ...]] free-standing walls, open polylines (optional)
//   sand: [[x, y, w, h]] slows the ball (optional)
//   water: [[x, y, w, h]] the ball goes back where it was hit from, one stroke added (optional)
//   slopes: [[x, y, w, h, ax, ay]] push the ball by (ax, ay) units per ms² (optional)
//   bars: [{a: [x, y], b: [x, y], move: [dx, dy], period}] walls sliding there and back by (dx, dy)
//     over `period` ms, on the roll's own clock (optional)
import { scope } from "../../i18n.js";

const { msg } = scope("minigolf");

export const W = 100, H = 150;

const box = (x0, y0, x1, y1, c = 0) => c ? [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]] : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const PUSH = 0.00018;

export const HOLES = [
  { name: msg("Warm-up"), par: 2, tee: [50, 128], cup: [50, 30], walls: box(28, 12, 72, 142, 8) },
  { name: msg("Dogleg"), par: 2, tee: [30, 130], cup: [74, 28],
    walls: [[14, 142], [46, 142], [46, 52], [88, 52], [88, 18], [78, 10], [22, 10], [14, 18]] },
  { name: msg("Bunkers"), par: 2, tee: [50, 132], cup: [50, 26], walls: box(18, 10, 82, 144, 10),
    sand: [[18, 62, 42, 22], [52, 36, 30, 14]] },
  { name: msg("The Pond"), par: 3, tee: [50, 132], cup: [50, 24], walls: box(12, 10, 88, 144, 6),
    water: [[12, 64, 32, 24], [56, 64, 32, 24]], sand: [[38, 14, 24, 6]] },
  { name: msg("The Hill"), par: 3, tee: [50, 132], cup: [50, 24], walls: box(16, 10, 84, 144, 12),
    slopes: [[16, 48, 68, 44, 0, PUSH]], blocks: [[[44, 100], [56, 100], [50, 110]]] },
  { name: msg("Zigzag"), par: 3, tee: [26, 132], cup: [28, 26], walls: box(12, 10, 88, 144, 6),
    baffles: [[[12, 104], [62, 104]], [[88, 64], [38, 64]]] },
  { name: msg("Gatekeeper"), par: 3, tee: [50, 132], cup: [50, 30], walls: box(14, 12, 86, 144, 8),
    baffles: [[[14, 76], [40, 76]], [[60, 76], [86, 76]]],
    bars: [{ a: [24, 70], b: [42, 70], move: [34, 0], period: 2600 }] },
  { name: msg("Island"), par: 3, tee: [50, 134], cup: [50, 24], walls: box(10, 10, 90, 146, 14),
    blocks: [box(32, 46, 68, 80, 6)], sand: [[10, 112, 20, 20], [70, 112, 20, 20]],
    slopes: [[10, 84, 80, 14, 0, -PUSH * .6]] },
  { name: msg("Finale"), par: 4, tee: [24, 134], cup: [70, 22], walls: box(12, 10, 88, 146, 6),
    slopes: [[12, 92, 60, 18, PUSH, 0]], water: [[72, 84, 16, 34]],
    baffles: [[[40, 58], [88, 58]]], sand: [[12, 30, 22, 18]],
    bars: [{ a: [50, 40], b: [50, 52], move: [0, -26], period: 1900 }] },
];

// The holes of a course of n: all of them, or n spread along the list.
export const COURSES = [3, 9];
export const course = n => Array.from({ length: n }, (_, i) => Math.floor(i * HOLES.length / n));
