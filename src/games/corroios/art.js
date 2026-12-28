// Corroios' pictures, flat shapes. LOOKS is the one table of them: an entry is a whole set, everything the
// track shows, and the board, the button that changes the look and the card icon all draw from it.
// Runners and the drone are drawn round (0, 0), a tile from (0, 0), all in the track's px.
import { T, ROWS, SOLID, BOOST_DOWN, BOOST_UP } from "./tracks.js";
import { W, H } from "./run.js";
import { msg } from "../../i18n.js";

export const TOWN = 600;    // px of town, repeated
const GROUND = ROWS * T;

// What the looks share. A runner is drawn on a 16 x 23 grid, on the floor and facing right. `legs` are the
// ways they can be ({a, b: the two steps, air}); a picture shows one of them, or holds all, each in a group
// for the view to show one of.
const man = (legs, body) => (color, one = null) => {
  const all = one ? legs[one] : Object.entries(legs).map(([k, d]) => `<g class="cr-${k}">${d}</g>`).join("");
  return `<g transform="translate(${-W / 2} ${-H / 2}) scale(2)">${all}${body(color)}</g>`;
};
// A column of the track: blocks with an edge where one can run, and the boost strips. `strips` are drawn in
// their tile; `seam(y, h)` is what else a block shows.
const columns = ({ wall, edge }, strips, seam = () => "") => (col, x) => {
  let out = "";
  for (let r = 0; r < ROWS; r++) {
    if (strips[col[r]]) out += `<g transform="translate(0 ${r * T})">${strips[col[r]]}</g>`;
    if (col[r] !== SOLID || col[r - 1] === SOLID) continue;
    let end = r;
    while (col[end] === SOLID) end++;
    // A hair wider than a tile, so no seam shows between two.
    out += `<rect y="${r * T}" width="${T + .6}" height="${(end - r) * T}" fill="${wall}"/>${seam(r * T, (end - r) * T)}`;
    if (r > 0) out += `<rect x="-.6" y="${r * T}" width="${T + 1.2}" height="6" fill="${edge}"/>`;
    if (end < ROWS) out += `<rect x="-.6" y="${end * T - 6}" width="${T + 1.2}" height="6" fill="${edge}"/>`;
  }
  return `<g transform="translate(${x} 0)">${out}</g>`;
};

// As it began: a day in Corroios, its roofs, and runners in caps.
function classic() {
  const C = {
    sky: "#d9ecf0", far: "#c3dde4", near: "#aacdd7", wall: "#38526b", edge: "#5f86a3", boost: "#f2b632",
    dark: "#26323f", skin: "#f0c39c", drone: "#4a4f5c", eye: "#e8473f", white: "#ffffff",
  };
  const limb = d => `<path d="${d}" fill="none" stroke="${C.dark}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const legs = {
    a: limb("M8 16 L12 18 L13 21.5") + limb("M7 16 L5 19 L1.5 19.5"),
    b: limb("M8 16 L9 19 L7.5 21.5") + limb("M7.5 16 L9.5 18.5 L6 20"),
    air: limb("M8 16 L11.5 17.5 L10.5 20.5") + limb("M7 16 L4 18.5 L3.5 21"),
  };
  const chevron = (x, y) => `<path d="M${x} ${y} l6 5 l-6 5" fill="none" stroke="${C.dark}" stroke-width="3"/>`;
  const strip = y => `<rect y="${y}" width="${T}" height="10" fill="${C.boost}"/>${chevron(7, y)}${chevron(20, y)}`;
  const houses = (list, fill) => list.map(([x, w, h, roof]) => `<path d="M${x} ${GROUND} V${GROUND - h} l${w / 2} ${-roof} l${w / 2} ${roof} V${GROUND} Z" fill="${fill}"/>`).join("");
  return {
    name: msg("Classic"), sky: C.sky, stars: "",
    far: houses([[0, 90, 190, 0], [110, 70, 250, 0], [200, 120, 160, 40], [340, 60, 280, 0], [420, 100, 210, 30], [540, 50, 240, 0]], C.far),
    near: houses([[20, 110, 120, 34], [170, 80, 150, 0], [290, 150, 100, 44], [480, 90, 140, 26]], C.near),
    runner: man(legs, color => `
    <rect x="2" y="9" width="4" height="6" rx="1" fill="${C.dark}"/><rect x="3" y="10.5" width="2" height="2" fill="${C.boost}"/>
    <rect x="4.8" y="8.4" width="7" height="8.6" rx="2" fill="${color}"/>
    <path d="M8.5 11 L11 13.5 L14 12" fill="none" stroke="${C.skin}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="9" cy="4.6" r="3.8" fill="${C.skin}"/><path d="M5 4.4 A4 4 0 0 1 13 4.4 L15.4 4.4 L15.4 5.4 L5 5.4 Z" fill="${color}"/>`),
    // What trails a boosted runner.
    streaks: `<path d="M-22 -12 h-20 M-20 0 h-30 M-22 12 h-16" stroke="${C.boost}" stroke-width="4" stroke-linecap="round"/>`,
    // The drone that comes along the left edge.
    drone: `<path d="M-16 -26 h32 M0 -26 v10" stroke="${C.dark}" stroke-width="4" stroke-linecap="round"/>
  <rect x="-22" y="-18" width="40" height="34" rx="12" fill="${C.drone}"/><circle cx="6" cy="-2" r="9" fill="${C.white}"/><circle cx="9" cy="-2" r="5" fill="${C.eye}"/>
  <path d="M-10 16 v8 l6 5 M8 16 v8 l6 5" fill="none" stroke="${C.dark}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    column: columns(C, { [BOOST_DOWN]: strip(T - 10), [BOOST_UP]: strip(0) }),
  };
}

// The same town a few hundred years on, at night: towers and domes with their lights on, runners in
// helmets with a jet pack, lit edges to run on.
function future() {
  const C = {
    sky: "#141832", star: "#5b659c", far: "#1f2650", near: "#2c3569", lit: "#4a58a0", wall: "#46548f", seam: "#39457c", edge: "#5fe3e6",
    boost: "#ffc93c", dark: "#141832", suit: "#e4eafc", pack: "#a5b1d8", glow: "#5fe3e6", drone: "#c6cfea", eye: "#ff4d5e",
  };
  const leg = (d, sole) => `<path d="${d}" fill="none" stroke="${C.suit}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="${sole}" stroke="${C.glow}" stroke-width="1.6" stroke-linecap="round"/>`;
  const legs = {
    a: leg("M8 16 L12 17.6 L12.6 20.4", "M11.4 22.2 h4") + leg("M7 16 L5 18.8 L2 19", "M.6 17.4 v3.6"),
    b: leg("M8 16 L9 18.6 L8 20.4", "M6.6 22.2 h4") + leg("M7.5 16 L9 18.2 L5.6 19.4", "M3.8 18.2 l.6 3"),
    air: leg("M8 16 L11.4 17.2 L10.6 19.6", "M9 21.4 h4") + leg("M7 16 L4.6 18 L4 19.8", "M2.4 21.4 h4") + `<path d="M2 16.6 h3.2 L3.4 21 Z" fill="${C.boost}"/>`,
  };
  const chevron = (x, y) => `<path d="M${x} ${y} h5 l6 6 l-6 6 h-5 l6 -6 Z" fill="${C.dark}"/>`;
  const strip = y => `<rect y="${y}" width="${T}" height="12" fill="${C.boost}"/>${chevron(4, y)}${chevron(24, y)}`;
  // Buildings: [x, width, height, top, the top's height]; the lit windows are a stripe.
  const tops = {
    flat: () => "", slant: (w, k) => `l${w} ${-k} v${k}`, dome: w => `a${w / 2} ${w / 2} 0 0 1 ${w} 0`, spire: (w, k) => `h${w / 2 - 3} l3 ${-k} l3 ${k} h${w / 2 - 3}`,
  };
  const town = (list, fill, lit) => list.map(([x, w, h, top, k]) => `<path d="M${x} ${GROUND} V${GROUND - h} ${tops[top](w, k) || `h${w}`} V${GROUND} Z" fill="${fill}"/>
    <path d="M${x + w * .3} ${GROUND - h + 16} v${h * .3} M${x + w * .7} ${GROUND - h + 30} v${h * .3}" stroke="${lit}" stroke-width="4" stroke-dasharray="8 6"/>`).join("");
  return {
    name: msg("Futuristic"), sky: C.sky,
    stars: `<path d="${[[60, 130], [150, 210], [235, 110], [330, 170], [450, 120], [540, 200], [640, 140], [715, 230]].map(([x, y]) => `M${x} ${y} h0`).join(" ")}" stroke="${C.star}" stroke-width="4" stroke-linecap="round"/>`,
    far: town([[0, 80, 200, "slant", 40], [105, 60, 250, "spire", 50], [200, 110, 150, "dome"], [340, 56, 280, "slant", 24], [420, 90, 210, "spire", 70], [535, 50, 240, "flat"]], C.far, C.near),
    near: town([[20, 100, 110, "dome"], [170, 70, 160, "slant", 34], [290, 140, 80, "dome"], [480, 80, 140, "spire", 50]], C.near, C.lit),
    runner: man(legs, color => `
    <path d="M1.4 9.6 L4 8 H5.4 V15.4 H1.4 Z" fill="${C.pack}"/><rect x="1.8" y="15.2" width="3.2" height="1.6" fill="${C.glow}"/>
    <path d="M4.8 8.4 H11.4 L12.6 11.4 L11 17 H5.6 Z" fill="${color}"/>
    <path d="M8.2 11 L10.8 13.6 L14 12" fill="none" stroke="${C.suit}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M4.4 5 A4.6 4.6 0 0 1 13.6 5 V6.4 A2.4 2.4 0 0 1 11.2 8.8 H6.8 A2.4 2.4 0 0 1 4.4 6.4 Z" fill="${color}"/>
    <path d="M8.4 3.2 H13.3 L14.4 4.8 L13.3 6.6 H8.4 Z" fill="${C.dark}" stroke="${C.suit}" stroke-width=".9" stroke-linejoin="round"/><path d="M10 4.9 h2.4" stroke="${C.glow}" stroke-width="1.1" stroke-linecap="round"/>`),
    streaks: `<path d="M-24 -14 l8 14 l-8 14 M-36 -10 l6 10 l-6 10 M-47 -6 l4 6 l-4 6" fill="none" stroke="${C.boost}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    drone: `<path d="M-10 12 L-15 28 M8 12 L13 28" stroke="${C.eye}" stroke-width="4" stroke-linecap="round"/>
  <path d="M-12 -12 A12 12 0 0 1 12 -12 Z" fill="${C.pack}"/><path d="M-26 0 L-14 -13 H14 L26 0 L14 14 H-14 Z" fill="${C.drone}"/>
  <rect x="-14" y="-7" width="32" height="14" rx="7" fill="${C.dark}"/><circle cx="9" cy="0" r="5" fill="${C.eye}"/>`,
    column: columns(C, { [BOOST_DOWN]: strip(T - 12), [BOOST_UP]: strip(0) }, (y, h) => `<path d="M${T / 2} ${y} v${h} M0 ${y + h / 2} h${T}" stroke="${C.seam}" stroke-width="2"/>`),
  };
}

// The first one is what players see until they pick another.
export const LOOKS = { future: future(), classic: classic() };

// A small scene: two runners, one on the floor and one under the ceiling, and a hole ahead. The card's icon.
const at = (x, y, g, body) => `<g transform="translate(${x} ${y}) scale(1 ${g})">${body}</g>`;
const col = (top, bottom, boost) => Array.from({ length: ROWS }, (_, r) => r < top || r >= ROWS - bottom ? SOLID : boost && r === ROWS - bottom - 1 ? BOOST_DOWN : 0);
export const scene = (L, id) => `<svg viewBox="0 0 64 48" aria-hidden="true"><clipPath id="${id}"><rect width="64" height="48" rx="4"/></clipPath><g clip-path="url(#${id})">
  <rect width="64" height="48" fill="${L.sky}"/>
  <g transform="scale(.2 .2) translate(0 -100)">${L.near}</g>
  <g transform="scale(.2) translate(0 -100)">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => L.column(col(4, i > 4 && i < 7 ? 0 : 4, i === 1), i * T)).join("")}
  ${at(176, 183, -1, L.runner("#e8473f", "a"))}${at(128, 257, 1, L.runner("#2f7de1", "b"))}</g></g></svg>`;
export const icon = scene(Object.values(LOOKS)[0], "cr-icon");
