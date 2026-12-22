// Azulém's pictures: flat shapes on a 10×10 grid, used by the card icon, the factories, the pattern
// lines, the wall and the floor alike. TILES has one entry per colour (the rules' colour index), so a
// new tile is one entry here. `of(n)` is n tiles of it, in words.
import { scope } from "../../i18n.js";

const { msg } = scope("azulem");

export const TILES = [
  { of: n => msg("{n} blue", { n }), fill: "#2a5db0", mark: `<path d="M5 2 8 5 5 8 2 5z" fill="#cfe0f7"/>` },
  { of: n => msg("{n} yellow", { n }), fill: "#f2b82e", mark: `<circle cx="5" cy="5" r="2.4" fill="#b9791a"/>` },
  { of: n => msg("{n} red", { n }), fill: "#d2453a", mark: `<path d="M4 2h2v2h2v2H6v2H4V6H2V4h2z" fill="#f7d9c4"/>` },
  { of: n => msg("{n} black", { n }), fill: "#2b2b33", mark: `<rect x="2.5" y="2.5" width="5" height="5" fill="none" stroke="#a9b0c2" stroke-width="1.2"/>` },
  { of: n => msg("{n} teal", { n }), fill: "#5fb8b0", mark: `<path d="M5 2 8 7.5H2z" fill="#1f5f5a"/>` },
];
// The first-player marker: a cream tile with a 1.
export const MARKER = { name: "first player", fill: "#f4ecd6", mark: `<path d="M4 3.2 5.6 2h1v6H5V4.2l-1 .7z" fill="#5b4a30"/>` };
export const COLORS = { factory: "#efe3c8", factoryEdge: "#c9b48a", slot: "#000", board: "#f6efdd", boardEdge: "#d9c9a3", ink: "#5b4a30" };

const tileOf = c => c === 5 ? MARKER : TILES[c];

// Colour c (or 5, the marker) as a square of side s with its top-left corner at (x, y).
export function tile(c, x, y, s, extra = "") {
  const t = tileOf(c), k = s / 10;
  return `<g transform="translate(${x} ${y}) scale(${k})"${extra}><rect width="10" height="10" rx="1.2" fill="${t.fill}"/>${t.mark}</g>`;
}
// An empty space showing, faintly, the colour that belongs there (the wall); c < 0 for a plain one.
export function slot(c, x, y, s, extra = "") {
  const k = s / 10;
  if (c < 0) return `<g transform="translate(${x} ${y}) scale(${k})"${extra}><rect width="10" height="10" rx="1.2" fill="${COLORS.slot}" fill-opacity=".08"/></g>`;
  return `<g transform="translate(${x} ${y}) scale(${k})" opacity=".28"${extra}><rect width="10" height="10" rx="1.2" fill="${TILES[c].fill}"/>${TILES[c].mark}</g>`;
}
// A factory display: a round plate, tiles drawn on it by the caller.
export const plate = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${COLORS.factory}" stroke="${COLORS.factoryEdge}" stroke-width="${r * .08}"/>`;

// The card icon: a factory plate holding four tiles.
export const icon = `<svg viewBox="0 0 32 32" aria-hidden="true">${plate(16, 16, 14.5)}
  ${tile(0, 6.5, 6.5, 9)}${tile(2, 16.5, 6.5, 9)}${tile(1, 6.5, 16.5, 9)}${tile(4, 16.5, 16.5, 9)}</svg>`;
