// Bombarral's pictures: flat shapes on small grids, used by the card icon, the board and the HUD alike.
// PICS fill a 10×10 tile (one grid cell); those that change with the arena take its entry in MAPS for
// the colours. A new power-up or kind of block is one entry here. The fruit picker stands on (0, 0),
// 10 units wide and about 13 tall.
import { MAPS } from "./maps.js";

export const COLORS = { ink: "#2f2a33", straw: "#ecc766", straw2: "#c99a3c", skin: "#f0c9a0", fire: "#f0702a", flame: "#ffb52e", heart: "#fff1b8", shadow: "#0004" };

// A power-up's card, with its picture on a coloured face.
const card = (face, inner) => `<rect x=".8" y=".8" width="8.4" height="8.4" rx="1.6" fill="#fff8e8"/><rect x="1.6" y="1.6" width="6.8" height="6.8" rx="1" fill="${face}"/>${inner}`;
// The bomb: a dark pear with a leaf and a lit fuse.
const pear = `<path d="M5 2.6c1.2 0 1.5 1 1.8 2 .3 1 1.5 1.5 1.5 2.9A3.1 2.4 0 0 1 5 9.6 3.1 2.4 0 0 1 1.7 7.5c0-1.4 1.2-1.9 1.5-2.9.3-1 .6-2 1.8-2z" fill="${COLORS.ink}"/>
  <path d="M3.9 5.2c-.2 1-1 1.3-1 2.2" fill="none" stroke="#6f6878" stroke-width=".7" stroke-linecap="round"/>
  <path d="M5 2.8C5 1.8 5.4 1.3 6.2 1.1" fill="none" stroke="#8a6232" stroke-width=".6"/><path d="M4.9 2.6C4.2 1.4 3.2 1.3 2.4 1.7c.6 1 1.6 1.3 2.5.9z" fill="#5fa04a"/>`;

export const PICS = {
  // Stone: the pillars, and the blocks that fall in sudden death.
  stone: m => `<rect width="10" height="10" rx=".8" fill="${m.stone}"/><rect width="10" height="7.6" rx=".8" fill="${m.stoneTop}"/><rect x="1.6" y="1.4" width="6.8" height="4.8" rx=".5" fill="none" stroke="${m.stone}" stroke-width=".5" opacity=".6"/>`,
  // Blocks to break, one per arena (maps.js `crate`).
  crate: m => `<rect x=".4" y=".4" width="9.2" height="9.2" rx=".6" fill="${m.wood}"/><path d="M.8 3.4h8.4M.8 6.6h8.4" stroke="${m.wood2}" stroke-width=".6"/><rect x=".8" y=".8" width="8.4" height="8.4" rx=".3" fill="none" stroke="${m.wood2}" stroke-width=".9"/>`,
  cask: m => `<rect x="1" y=".5" width="8" height="9" rx="2.2" fill="${m.wood}"/><path d="M1 3h8M1 7h8" stroke="${m.wood2}" stroke-width="1"/><path d="M3.8.7v8.6M6.2.7v8.6" stroke="${m.wood2}" stroke-width=".35"/>`,
  bricks: m => `<rect x=".3" y=".3" width="9.4" height="9.4" rx=".5" fill="${m.wood}"/><path d="M.3 3.4h9.4M.3 6.6h9.4M5 .3v3.1M2.8 3.4v3.2M7.2 3.4v3.2M5 6.6v3.1" stroke="${m.wood2}" stroke-width=".6"/>`,
  bale: m => `<rect x=".4" y="1" width="9.2" height="8.2" rx="1.4" fill="${m.wood}"/><path d="M3 1v8.2M7 1v8.2" stroke="${m.wood2}" stroke-width=".8"/><path d="M4.2 3.2h1.6M4.4 5.2h1.4M4.2 7.2h1.6M1.2 4h1M7.9 6h1" stroke="${m.wood2}" stroke-width=".4"/>`,
  pear: () => pear,
  spark: () => `<circle cx="6.4" cy="1" r="1.1" fill="${COLORS.fire}"/><circle cx="6.4" cy="1" r=".55" fill="${COLORS.heart}"/>`,
  // Power-ups, keyed like the rules' POWERS.
  bomb: () => card("#8fc1e8", `<g transform="translate(1.5 1.4) scale(.7)">${pear}</g>`),
  flame: () => card("#f7d774", `<path d="M5 2c.4 1.4 2.3 2 2.3 4A2.3 2.2 0 0 1 5 8.1 2.3 2.2 0 0 1 2.7 6c0-1 .6-1.5 1-2.2.5.3.6.6.7 1C4.9 4 5.1 3 5 2z" fill="${COLORS.fire}"/><path d="M5 5c.3.8 1.1 1 1.1 1.9A1.1 1.1 0 0 1 3.9 6.9C3.9 6.2 4.7 5.8 5 5z" fill="${COLORS.heart}"/>`),
  speed: () => card("#a7dba0", `<path d="M2.9 3l2 2-2 2M5.3 3l2 2-2 2" fill="none" stroke="#2c7a45" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`),
  kick: () => card("#e6b3cf", `<path d="M3 2.4h2.2v2.8l2.3.9c.5.2.6.7.6 1.3H3z" fill="#8a3b62"/><rect x="2.8" y="7.2" width="5.4" height=".7" fill="${COLORS.ink}"/>`),
  // Flames, drawn pointing east (the view turns them): the middle of a burst, an arm and its tip.
  burst: () => `<rect width="10" height="10" rx="2.6" fill="${COLORS.fire}"/><rect x="1.4" y="1.4" width="7.2" height="7.2" rx="2.2" fill="${COLORS.flame}"/><circle cx="5" cy="5" r="2.4" fill="${COLORS.heart}"/>`,
  arm: () => `<rect y="1.2" width="10" height="7.6" fill="${COLORS.fire}"/><rect y="2.5" width="10" height="5" fill="${COLORS.flame}"/><rect y="3.9" width="10" height="2.2" fill="${COLORS.heart}"/>`,
  tip: () => `<path d="M0 1.2h5c2.5 0 4.4 1.8 4.7 3.8C9.4 7 7.5 8.8 5 8.8H0z" fill="${COLORS.fire}"/><path d="M0 2.5h4.5C6 2.5 7.3 3.7 7.6 5 7.3 6.3 6 7.5 4.5 7.5H0z" fill="${COLORS.flame}"/><path d="M0 3.9h3.6c.9 0 1.5.5 1.7 1.1-.2.6-.8 1.1-1.7 1.1H0z" fill="${COLORS.heart}"/>`,
};

// Picture k on a tile `size` wide at (x, y).
export const tile = (k, x, y, size = 10, map = MAPS[0]) => `<g transform="translate(${x} ${y}) scale(${size / 10})">${PICS[k](map)}</g>`;
// A bomb with its fuse burning, `swell` bigger or smaller about its middle.
export const bomb = (x, y, swell = 1) => `<g transform="translate(${x} ${y}) scale(${swell}) translate(-5 -5)">${PICS.pear()}${PICS.spark()}</g>`;
// A picture on its own (HUD, the rules).
export const picSvg = (k, cls = "bb-ico") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${PICS[k](MAPS[0])}</svg>`;

// The fruit picker's head: a wide straw hat with a crown in the player's colour, seen from the way they
// face (0 right, 1 down, 2 left, 3 up).
function head(color, face) {
  const eyes = { 0: [.7, 2.4], 1: [-1.6, .8], 2: [-3.2, -1.5], 3: [] }[face];
  return `<rect x="-3" y="-9.4" width="6" height="4.4" rx="1.6" fill="${face === 3 ? "#7a5236" : COLORS.skin}"/>
    ${eyes.map(x => `<rect x="${x}" y="-7.8" width=".9" height="1.5" rx=".4" fill="${COLORS.ink}"/>`).join("")}
    <ellipse cy="-9.2" rx="4.9" ry="1.5" fill="${COLORS.straw2}"/><ellipse cy="-9.5" rx="4.9" ry="1.4" fill="${COLORS.straw}"/>
    <path d="M-2.9 -9.5c0-2.3 1-3.6 2.9-3.6s2.9 1.3 2.9 3.6z" fill="${color}"/>`;
}
// The whole picker, `stride` -1, 0 or 1 for the leg in front.
export function picker(color, face = 1, stride = 0) {
  const leg = (x, up) => `<rect x="${x}" y="${-2.4 - (up ? .7 : 0)}" width="1.9" height="2.4" rx=".6" fill="${COLORS.ink}"/>`;
  return `<ellipse rx="3.4" ry="1" fill="${COLORS.shadow}"/>${leg(-2.2, stride > 0)}${leg(.3, stride < 0)}
    <rect x="-2.9" y="-5.6" width="5.8" height="4" rx="1.3" fill="${color}"/>${face === 1 ? `<rect x="-1.3" y="-4.6" width="2.6" height="1.7" rx=".4" fill="#fff" opacity=".45"/>` : ""}${head(color, face)}`;
}
export const headSvg = (color, cls = "bb-ico") => `<svg class="${cls}" viewBox="-5 -13.6 10 9.2" aria-hidden="true">${head(color, 1)}</svg>`;

// A flame of the rules ({d, end}) in cell (x, y), `thin` from 1 down to 0 as it dies.
export function flame(f, x, y, thin = 1) {
  const k = f.d < 0 ? "burst" : f.end ? "tip" : "arm";
  return `<g transform="translate(${x + 5} ${y + 5}) rotate(${Math.max(0, f.d) * 90}) scale(${f.d < 0 ? thin : 1} ${thin}) translate(-5 -5)">${PICS[k]()}</g>`;
}

// The card icon: two pickers in an orchard, a bomb about to go off between crates and another bursting.
const M = MAPS[0];
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true"><rect width="64" height="48" rx="4" fill="${M.floor}"/>
  <g transform="translate(2 -1)">${[[12, 0], [36, 0], [12, 24], [36, 24]].map(([x, y]) => tile("stone", x, y + 2, 12, M)).join("")}
  ${[[0, 2], [48, 2], [0, 38], [48, 26]].map(([x, y]) => tile("crate", x, y, 11, M)).join("")}
  <g transform="translate(24 12) scale(1.2)">${flame({ d: 2, end: true }, -10, 1)}${flame({ d: 0, end: true }, 10, 1)}${flame({ d: 1, end: true }, 0, 11)}${flame({ d: 3, end: true }, 0, -9)}${flame({ d: -1 }, 0, 1)}</g>
  <g transform="translate(6 36) scale(1.35)">${picker("#e8473f", 0, 1)}</g><g transform="translate(54 24) scale(1.35)">${picker("#2f7de1", 2, 1)}</g>
  <g transform="translate(18 43) scale(1.05)">${bomb(0, 0)}</g></g></svg>`;
