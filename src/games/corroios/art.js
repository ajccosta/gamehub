// Corroios' pictures, flat shapes in one table: the board, the hints and the card icon all draw from
// here. Runners and the drone are drawn round (0, 0), a tile from (0, 0), all in the track's px.
import { T, ROWS, SOLID, BOOST_DOWN, BOOST_UP } from "./tracks.js";
import { W, H } from "./run.js";

export const COLORS = {
  sky: "#d9ecf0", far: "#c3dde4", near: "#aacdd7", wall: "#38526b", edge: "#5f86a3", boost: "#f2b632",
  dark: "#26323f", skin: "#f0c39c", drone: "#4a4f5c", eye: "#e8473f", white: "#ffffff",
};
const limb = d => `<path d="${d}" fill="none" stroke="${COLORS.dark}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

// The legs, one entry for each way they can be.
export const LEGS = {
  a: limb("M8 16 L12 18 L13 21.5") + limb("M7 16 L5 19 L1.5 19.5"),
  b: limb("M8 16 L9 19 L7.5 21.5") + limb("M7.5 16 L9.5 18.5 L6 20"),
  air: limb("M8 16 L11.5 17.5 L10.5 20.5") + limb("M7 16 L4 18.5 L3.5 21"),
};
// A runner in the player's colour, on the floor and facing right; `legs` is an entry of LEGS, or null for
// all of them, each in a group for the view to show one of.
export function runner(color, legs = null) {
  const all = legs ? LEGS[legs] : Object.entries(LEGS).map(([k, d]) => `<g class="cr-${k}">${d}</g>`).join("");
  return `<g transform="translate(${-W / 2} ${-H / 2}) scale(2)">${all}
    <rect x="2" y="9" width="4" height="6" rx="1" fill="${COLORS.dark}"/><rect x="3" y="10.5" width="2" height="2" fill="${COLORS.boost}"/>
    <rect x="4.8" y="8.4" width="7" height="8.6" rx="2" fill="${color}"/>
    <path d="M8.5 11 L11 13.5 L14 12" fill="none" stroke="${COLORS.skin}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="9" cy="4.6" r="3.8" fill="${COLORS.skin}"/><path d="M5 4.4 A4 4 0 0 1 13 4.4 L15.4 4.4 L15.4 5.4 L5 5.4 Z" fill="${color}"/></g>`;
}
// What trails a boosted runner.
export const streaks = `<path d="M-22 -12 h-20 M-20 0 h-30 M-22 12 h-16" stroke="${COLORS.boost}" stroke-width="4" stroke-linecap="round"/>`;

// The drone that comes along the left edge.
export const drone = `<path d="M-16 -26 h32 M0 -26 v10" stroke="${COLORS.dark}" stroke-width="4" stroke-linecap="round"/>
  <rect x="-22" y="-18" width="40" height="34" rx="12" fill="${COLORS.drone}"/><circle cx="6" cy="-2" r="9" fill="${COLORS.white}"/><circle cx="9" cy="-2" r="5" fill="${COLORS.eye}"/>
  <path d="M-10 16 v8 l6 5 M8 16 v8 l6 5" fill="none" stroke="${COLORS.dark}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;

const chevron = (x, y) => `<path d="M${x} ${y} l6 5 l-6 5" fill="none" stroke="${COLORS.dark}" stroke-width="3"/>`;
const strip = y => `<rect y="${y}" width="${T}" height="10" fill="${COLORS.boost}"/>${chevron(7, y)}${chevron(20, y)}`;
const STRIPS = { [BOOST_DOWN]: strip(T - 10), [BOOST_UP]: strip(0) };

// A column of the track: blocks with a lighter edge where one can run, and the boost strips.
export function column(col, x) {
  let out = "";
  for (let r = 0; r < ROWS; r++) {
    if (STRIPS[col[r]]) out += `<g transform="translate(0 ${r * T})">${STRIPS[col[r]]}</g>`;
    if (col[r] !== SOLID || col[r - 1] === SOLID) continue;
    let end = r;
    while (col[end] === SOLID) end++;
    // A hair wider than a tile, so no seam shows between two.
    out += `<rect y="${r * T}" width="${T + .6}" height="${(end - r) * T}" fill="${COLORS.wall}"/>`;
    if (r > 0) out += `<rect x="-.6" y="${r * T}" width="${T + 1.2}" height="6" fill="${COLORS.edge}"/>`;
    if (end < ROWS) out += `<rect x="-.6" y="${end * T - 6}" width="${T + 1.2}" height="6" fill="${COLORS.edge}"/>`;
  }
  return `<g transform="translate(${x} 0)">${out}</g>`;
}

// The town behind, `TOWN` px wide and repeated: roofs and the tide mill, far and near.
export const TOWN = 600;
const houses = (list, fill) => list.map(([x, w, h, roof]) => `<path d="M${x} ${ROWS * T} V${ROWS * T - h} l${w / 2} ${-roof} l${w / 2} ${roof} V${ROWS * T} Z" fill="${fill}"/>`).join("");
export const FAR = houses([[0, 90, 190, 0], [110, 70, 250, 0], [200, 120, 160, 40], [340, 60, 280, 0], [420, 100, 210, 30], [540, 50, 240, 0]], COLORS.far);
export const NEAR = houses([[20, 110, 120, 34], [170, 80, 150, 0], [290, 150, 100, 44], [480, 90, 140, 26]], COLORS.near);

// The card icon: two runners, one on the floor and one under the ceiling, and a hole ahead.
const at = (x, y, g, color, legs) => `<g transform="translate(${x} ${y}) scale(1 ${g})">${runner(color, legs)}</g>`;
const col = (top, bottom, boost) => Array.from({ length: ROWS }, (_, r) => r < top || r >= ROWS - bottom ? SOLID : boost && r === ROWS - bottom - 1 ? BOOST_DOWN : 0);
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true"><clipPath id="cr-icon"><rect width="64" height="48" rx="4"/></clipPath><g clip-path="url(#cr-icon)">
  <rect width="64" height="48" fill="${COLORS.sky}"/>
  <g transform="scale(.2 .2) translate(0 -100)">${NEAR}</g>
  <g transform="scale(.2) translate(0 -100)">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => column(col(4, i > 4 && i < 7 ? 0 : 4, i === 1), i * T)).join("")}
  ${at(176, 183, -1, "#e8473f", "a")}${at(128, 257, 1, "#2f7de1", "b")}</g></g></svg>`;
