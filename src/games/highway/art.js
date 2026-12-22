// The High Way's picture, after the game's own app icon: a dark road winding over grass between
// red-and-white kerbs, under the yellow LED "HW" sign. The card icon and the board both draw it.
export const COLORS = { grass: "#1c8a4a", road: "#2c2f36", kerb: "#d6303f", line: "#eef0f2", sign: "#101216", rim: "#474b55", led: "#f6c230" };

// The sign's LED letters, one string per row of its pixel grid.
const LETTERS = ["X.X..X.X.X", "X.X..X.X.X", "XXX..X.X.X", "X.X..X.X.X", "X.X...X.X."];

export const sign = (x, y) => `<rect x="${x}" y="${y}" width="20" height="11" rx="2" fill="${COLORS.sign}" stroke="${COLORS.rim}" stroke-width="1.2"/>
  ${LETTERS.flatMap((row, r) => [...row].map((c, k) => c === "X"
    ? `<rect x="${(x + 3.1 + k * 1.4).toFixed(1)}" y="${(y + 2 + r * 1.4).toFixed(1)}" width="1.25" height="1.25" fill="${COLORS.led}"/>` : "")).join("")}`;

const WAY = "M11 34 C12 26 23 27 23 19 C23 14 19.5 11 18.5 4";

export const road = () => `<rect width="32" height="32" fill="${COLORS.grass}"/>
  <path d="${WAY}" fill="none" stroke="${COLORS.line}" stroke-width="9.6"/>
  <path d="${WAY}" fill="none" stroke="${COLORS.kerb}" stroke-width="9.6" stroke-dasharray="1.5 1.5"/>
  <path d="${WAY}" fill="none" stroke="${COLORS.road}" stroke-width="7.4"/>
  <path d="${WAY}" fill="none" stroke="${COLORS.line}" stroke-width=".9" stroke-dasharray="1.8 1.6" stroke-linecap="round"/>`;

// The whole picture: the road, then the sign over its far end.
export const scene = () => `${road()}${sign(6, 3)}`;

export const icon = `<svg viewBox="0 0 32 32" aria-hidden="true"><clipPath id="hw-c"><rect width="32" height="32" rx="5"/></clipPath>
  <g clip-path="url(#hw-c)">${scene()}</g></svg>`;

// The little pictures on the race setup's rows, 16 across in the sign's yellow.
const row = inner => `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="${COLORS.led}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
export const ROWS = {
  track: row(`<path d="M3 13 C3 8 13 9 13 3"/><path d="M3 5.5 V2.5 H6.5 M13 10.5 V13.5 H9.5" stroke="${COLORS.line}" stroke-width="1.2"/>`),
  laps: row(`<path d="M12.5 4.5 A6 5 0 1 0 14 8.5"/><path d="M9.5 4.7 H13 V1.4"/>`),
  size: row(`<path d="M2 8 H14 M4.5 5.2 L1.7 8 L4.5 10.8 M11.5 5.2 L14.3 8 L11.5 10.8"/>`),
  hills: row(`<path d="M1.5 13 L6 4.5 L9 9.5 L10.8 7 L14.5 13 Z"/>`),
  collisions: row(`<path d="M8 1.5 L9.6 5.6 L14 4.4 L11.4 8 L14 11.6 L9.6 10.4 L8 14.5 L6.4 10.4 L2 11.6 L4.6 8 L2 4.4 L6.4 5.6 Z" stroke-width="1.4"/>`),
};
