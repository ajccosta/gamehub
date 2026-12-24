// The room darts is played in, drawn with ../space.js: the same bar as Real Pool's, with the board on
// the wall ahead. In cm: x from the throwing line toward the board, y to the right, z up from the floor.
import { ROOM, DECOR, parlour, person } from "../parlour.js";
import { camera, ring, rod, ball, faceEl, drawFace, norm, cross, path } from "../space.js";
import { BEDS, ORDER, R, outline, sameBed } from "./board.js";
import { COLORS, bedColor } from "./art.js";

export const BULL = [237, 0, 173];         // where the bull hangs, as the rules of darts have it
const WALL = 241, SKIN = ROOM.skin;
// A point of the board (mm) in the room.
export const onBoard = (x, y, off = 0) => [BULL[0] - off, BULL[1] + x / 10, BULL[2] + y / 10];

const disc = (r, fill, off, more) => ({ points: ring(0, 0, 0, r, 90).map(([x, y]) => [WALL - off, x, BULL[2] + y]), fill, ...more });
const FACES = [
  ...parlour({ box: [-330, -210, WALL, 210], height: 275, panel: 104, rugs: [{ box: [-50, -48, WALL - 6, 48], edge: 5 }],
    things: [{ wall: 1, at: .1, shapes: DECOR.window }, { wall: 1, at: .335, shapes: DECOR.slate }, { wall: 1, at: .71, shapes: DECOR.picture }, { wall: 0, at: .72, shapes: DECOR.cues }, { wall: 2, at: .3, shapes: DECOR.door }, { wall: 3, at: .5, shapes: DECOR.window }] }),
  { points: [[-3, -42, .1], [0, -42, .1], [0, 42, .1], [-3, 42, .1]], fill: ROOM.light },
  disc(52, ROOM.light, .5, { opacity: .12 }),
  disc(R.surround / 10, ROOM.wood, 1),
  disc(R.surround / 10 - 2, ROOM.dark, 2),
  disc(R.edge / 10, "#1d1a18", 3.5),
];
const NUMBERS = ORDER.map((n, i) => ({ n, at: [Math.sin(i * Math.PI / 10) * 198, Math.cos(i * Math.PI / 10) * 198] }));

// ---- Darts ---------------------------------------------------------------------------------------------
const along = (p, d, s) => [p[0] - d[0] * s, p[1] - d[1] * s, p[2] - d[2] * s];
const off = (p, u, s) => [p[0] + u[0] * s, p[1] + u[1] * s, p[2] + u[2] * s];
// A dart with its tip at p, pointing along d: SVG text, tip first, since you're behind it.
export function dart(cam, p, d, color, turn = 0) {
  const r = norm(cross(d, [0, 0, 1])), u = cross(r, d), at = s => along(p, d, s);
  let s = rod(cam, at(0), at(4), .12, .16, COLORS.steel) + rod(cam, at(3.6), at(8.8), .34, .4, COLORS.barrel) + rod(cam, at(8.8), at(13), .2, .2, "#3a3f44");
  for (let k = 0; k < 4; k++) {
    const a = turn + (k + .5) * Math.PI / 2, w = [0, 1, 2].map(i => r[i] * Math.cos(a) + u[i] * Math.sin(a));
    s += `<path class="dt-flight" d="${path(cam.clip([at(11.8), off(at(13), w, 2), off(at(16.4), w, 2), at(16)]))}" fill="${color}"/>`;
  }
  return s;
}
// How a dart that landed at (x, y) sits: tail up, and each a little its own way.
const rest = ({ x, y }) => { const k = Math.sin(x * 12.9 + y * 7.3); return { d: norm([1, k * .07, -.16 + .05 * Math.sin(x + y)]), turn: k }; };
export const stuckDart = (cam, s, color) => { const { d, turn } = rest(s); return dart(cam, onBoard(s.x, s.y, -1), d, color, turn); };

// A dart on its way from `from` to where it lands, k of the way: 0..1.
const ARC = 11;
export function flying(cam, from, to, k, color) {
  const at = q => [from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q, from[2] + (to[2] - from[2]) * q + ARC * 4 * q * (1 - q)];
  const a = at(k), b = at(k + .02);
  return dart(cam, a, norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), color, k * 5);
}
// One that missed the board: off the wall, k of the way down to the floor.
export const falling = (cam, { x, y }, k, color) => { const p = onBoard(x, y); return dart(cam, [p[0] - 30 * k, p[1], (p[2] - 1) * (1 - k * k) + 1], norm([1, .3, -.2 - 2 * k]), color, k * 6); };

// ---- People --------------------------------------------------------------------------------------------
// The thrower, seen from behind: standing at the line with the arm up. `pull` 0..1 is how far back the
// dart is, and past the release (`gone` 0..1) the arm follows through.
const STAND = [-14, -4];
export const handOf = (pull, gone = 0) => [STAND[0] + 26 + 26 * gone - 12 * pull, STAND[1] + 20, 162 - 3 * pull - 12 * gone];
export function thrower(cam, color, pull, gone) {
  const p = cam.see([...STAND, 80]);
  if (!p) return "";
  const shoulder = [STAND[0] + 2, STAND[1] + 19, 137], elbow = [STAND[0] + 28 + 6 * gone, STAND[1] + 23, 139 + 6 * gone], hand = handOf(pull, gone);
  const fist = off(hand, [0, -.1, 1], 5);
  const s = rod(cam, elbow, hand, 3.6, 2.8, SKIN) + rod(cam, hand, fist, 3.4, 3.6, SKIN) + ball(cam, fist, 3.6, SKIN)
    + (gone ? "" : dart(cam, [fist[0] + 6, fist[1] - 4, fist[2] + 3], norm([1, -.04, -.04]), color) + ball(cam, off(fist, [0, -1, .6], 3.4), 1.4, SKIN));
  return s + rod(cam, shoulder, elbow, 6, 4.6, color) + `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${p.k.toFixed(3)})">${person(color, true)}</g>`;
}
// Your own hand, holding a dart by the barrel with its tip at p and pointing along d. The dart is drawn
// over the fist and under the thumb.
const FOLD = "#cf9f78";                    // skin in the shade, which tells the fingers apart
export function myHand(cam, p, d, color) {
  const grip = along(p, d, 6), at = (x, y, z) => [grip[0] + x, grip[1] + y, grip[2] + z];
  const limb = (a, b, ra, rb, fill = SKIN) => rod(cam, at(...a), at(...b), ra, rb, fill) + ball(cam, at(...b), rb, fill);
  return limb([-10, 8, -16], [-30, 14, -34], 3.4, 5, color) + limb([-4, 4.6, -7], [-11, 8.4, -17], 2.7, 2.5)   // sleeve and wrist
    + limb([-1, 4.6, -6.4], [-3, 3.6, -5.6], 2.6, 2.9)                                                         // the fist
    + [[5.2, -5.4], [4.6, -3.2]].map(([y, z]) => limb([1, y, z], [2, y - 3, z + .4], 1.15, 1, FOLD)).join("")  // two fingers tucked in
    + limb([-1, 4.4, -2.6], [2.4, .7, .3], 1.15, .85)                                                          // one behind the barrel
    + dart(cam, p, d, color)
    + limb([-3, 1.4, -4], [-.4, -.5, -.9], 1.15, .85, FOLD) + limb([-3, 1.6, -4.2], [-.5, -.3, -1.1], 1.05, .7);   // the thumb
}

// ---- The room itself -----------------------------------------------------------------------------------
// Fills `parent` once; show(cam, lit) then draws it from there with the `lit` beds ({n, m?}) outlined.
export function scenery(parent, svgEl) {
  const faces = FACES.map(f => faceEl(f, parent));
  const beds = BEDS.map(b => ({ b, ...faceEl({ points: outline(b, 4).map(([x, y]) => onBoard(x, y)), fill: bedColor(b) }, parent) }));
  for (const { e } of beds) e.setAttribute("class", "dt-bed");
  const glow = svgEl(parent, "path", "dt-lit"), numbers = NUMBERS.map(({ n, at }) => { const e = svgEl(parent, "text", "dt-number"); e.textContent = n; return { e, at }; });
  return (cam, lit) => {
    for (const f of faces) drawFace(cam, f);
    for (const f of beds) drawFace(cam, f);
    glow.setAttribute("d", beds.filter(({ b }) => lit.some(l => l.m ? sameBed(l, b) : l.n === b.n)).map(({ e }) => e.getAttribute("d")).join(""));
    for (const { e, at } of numbers) { const p = cam.see(onBoard(...at)); if (p) { e.setAttribute("x", p.x.toFixed(1)); e.setAttribute("y", p.y.toFixed(1)); e.setAttribute("font-size", (p.k * 3).toFixed(1)); } }
  };
}

// ---- Where you look from -------------------------------------------------------------------------------
// An eye that sees `at` in the picture's (sx, sy).
function look([x, y, z], at, f, sx = 0, sy = 0) {
  const dx = at[0] - x, dy = at[1] - y;
  return { x, y, z, heading: Math.atan2(dy, dx) - Math.atan2(sx, f), pitch: Math.atan2(z - at[2], Math.hypot(dx, dy)) + Math.atan2(-sy, f), f };
}
const WIDTH = 2 * R.edge / 10;             // the board, cm across
// In a picture w by h pixels. mine: at the line, leaning in when `aiming`. watch: behind whoever throws. close: up to the board.
export const POSES = {
  mine: (w, h, { aiming }) => { const e = [12, -5, 170]; return look(e, BULL, Math.min(h * .43, w * .7) / WIDTH * (BULL[0] - e[0]) * (aiming ? 1.25 : 1), 0, -.13 * h); },
  watch: (w, h) => look([-150, 52, 196], BULL, Math.min(h * 1.9, w * 2.5), w * .1, -h * .14),
  close: (w, h, { x = 0, y = 0 }) => { const e = [118, -14, 184]; return look(e, onBoard(x * .4, y * .4), Math.min(h * .74, w * .86) / WIDTH * (BULL[0] - e[0])); },
};
export const eyeAt = camera;
