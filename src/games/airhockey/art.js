// Air hockey's pictures, flat shapes on the table's own units, used by the card icon and the board
// alike. Pieces are drawn round (0, 0): place them with a transform.
import { W, H, GOAL } from "./rules.js";

export const COLORS = { ice: "#e6f1f7", rim: "#b9c9d4", line: "#c8442f", crease: "#3a7bd5", goal: "#23364d", puck: "#1d232b" };

// The table: ice inside a rim, the centre line and circle, a crease and a goal slot at each end.
export function table() {
  const c = COLORS, slot = (y) => `<rect x="${W / 2 - GOAL / 2}" y="${y}" width="${GOAL}" height="5" rx="2" fill="${c.goal}"/>`;
  const crease = (y, sweep) => `<path d="M${W / 2 - 18} ${y} A18 18 0 0 ${sweep} ${W / 2 + 18} ${y}" fill="none" stroke="${c.crease}" stroke-width="1.6"/>`;
  return `<rect x="-3" y="-3" width="${W + 6}" height="${H + 6}" rx="9" fill="${c.rim}"/>
    <rect x="0" y="0" width="${W}" height="${H}" rx="6" fill="${c.ice}"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="${c.line}" stroke-width="1.6"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="12" fill="none" stroke="${c.line}" stroke-width="1.6"/>
    ${crease(0, 0)}${crease(H, 1)}${slot(-4)}${slot(H - 1)}`;
}

export const puck = r => `<circle r="${r}" fill="${COLORS.puck}"/><circle r="${r * .55}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="${r * .18}"/>`;

// A mallet: a disc in the player's colour with its handle on top.
export const mallet = (r, color) => `<circle r="${r}" fill="${color}"/><circle r="${r * .45}" fill="#000" fill-opacity=".28"/>`;

const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
export const icon = `<svg viewBox="${-34} -6 ${W + 68} ${H + 12}" aria-hidden="true">${table()}
  ${at(64, 52, puck(10))}${at(36, 128, mallet(17, "#c8442f"))}</svg>`;
