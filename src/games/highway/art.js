// The High Way's picture: a road running into the distance with a car on it, for the card icon and
// the board alike.
export const COLORS = { grass: "#5f9e4a", road: "#3b3f46", line: "#f2d04b", sky: "#9cc8ea" };

export const car = color => `<rect x="-5" y="-3" width="10" height="6" rx="1.5" fill="${color}"/>
  <rect x="-3" y="-5" width="6" height="3" rx="1" fill="${color}"/><rect x="-2.4" y="-4.5" width="4.8" height="2" rx=".6" fill="#cfe6f7"/>
  <circle cx="-3" cy="3" r="1.4" fill="#1d232b"/><circle cx="3" cy="3" r="1.4" fill="#1d232b"/>`;

export const road = () => `<rect width="32" height="13" fill="${COLORS.sky}"/><rect y="13" width="32" height="19" fill="${COLORS.grass}"/>
  <path d="M14 13 L18 13 L29 32 L3 32 Z" fill="${COLORS.road}"/>
  <path d="M15.8 15 h.4 v2 h-.4 Z M15.6 20 h.8 v3 h-.8 Z M15.3 26 h1.4 v4 h-1.4 Z" fill="${COLORS.line}"/>`;

export const icon = `<svg viewBox="0 0 32 32" aria-hidden="true"><clipPath id="hw-c"><rect width="32" height="32" rx="5"/></clipPath>
  <g clip-path="url(#hw-c)">${road()}<g transform="translate(21 25)">${car("#d6453d")}</g></g></svg>`;
