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
