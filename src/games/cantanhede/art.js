// Cantanhede's pictures, flat and simple, each on a 10×10 grid. The card icon, the board, the dice in
// the panel, the pair chips and the rules all draw from SHAPES and die(), so a die, a runner or a
// marker looks the same everywhere. Dice are the hub's dice: Charlatan's rounded 10×10 tile with the
// pips Snakes and Ladders uses.

// Each column's colour: sums the same distance from 7 share one, like the board's bands.
const BANDS = ["#c8553d", "#e08a2e", "#d9b12c", "#5f9e4a", "#2f8a8a", "#3d6fb3"];
export const colColor = c => BANDS[5 - Math.abs(7 - c)];

const PIPS = { 1: [[5, 5]], 2: [[3, 3], [7, 7]], 3: [[3, 3], [5, 5], [7, 7]], 4: [[3, 3], [7, 3], [3, 7], [7, 7]],
  5: [[3, 3], [7, 3], [5, 5], [3, 7], [7, 7]], 6: [[3, 2.8], [7, 2.8], [3, 5], [7, 5], [3, 7.2], [7, 7.2]] };

export const SHAPES = {
  // A die's tile and face; `ring` colours the edge (a pair's colour in the panel).
  die: (v, ring = "#3a3a3a") => `<rect x=".5" y=".5" width="9" height="9" rx="2" fill="#fff" stroke="${ring}" stroke-width=".6"/>
    ${(PIPS[v] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".95" fill="#2b2b2b"/>`).join("")}`,
  // A runner: a white pawn ringed in the player's colour.
  runner: color => `<circle cx="5" cy="3.2" r="2" fill="#fff" stroke="${color}" stroke-width=".7"/>
    <path d="M2.4 9 3.6 5.4h2.8L7.6 9z" fill="#fff" stroke="${color}" stroke-width=".7" stroke-linejoin="round"/>`,
  // A marker: a little cube in the player's colour.
  marker: color => `<rect x="2" y="2" width="6" height="6" rx="1.2" fill="${color}" stroke="rgb(0 0 0 / .3)" stroke-width=".5"/>
    <rect x="3.2" y="3.2" width="2" height="2" rx=".5" fill="rgb(255 255 255 / .45)"/>`,
  // A claimed column's top: a pennant in the claimer's colour.
  flag: color => `<path d="M3 9.2V1" stroke="#3a3a3a" stroke-width=".7" stroke-linecap="round"/><path d="M3.3 1.2 8.6 3.2 3.3 5.4z" fill="${color}"/>`,
};

// A shape as a picture: <svg> of the 10×10 grid.
export const pic = (inner, cls = "") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${inner}</svg>`;
export const die = (v, ring) => pic(SHAPES.die(v, ring), "ch-die-ico");

// The pictures in the rules (index.js) and their translations (lang/).
const inline = svg => `<span class="ch-inline">${svg}</span>`;
export const RULE_PICS = { dice: inline(die(3) + die(5) + die(2) + die(6)), runner: inline(pic(SHAPES.runner("#e8473f"))), flag: inline(pic(SHAPES.flag("#2f7de1"))) };

// The card icon: the middle of the board (columns 6, 7 and 8) with a marker and a runner climbing,
// and a die in front.
const cells = (x, n, c) => Array.from({ length: n }, (_, k) => `<rect x="${x}" y="${28 - 4 * (k + 1)}" width="5" height="3.4" rx="1" fill="${colColor(c)}"/>`).join("");
export const ICON = `<svg viewBox="0 0 32 32" aria-hidden="true">
  ${cells(5, 5, 6)}${cells(13.5, 6, 7)}${cells(22, 5, 8)}
  <g transform="translate(13 1.6) scale(.6)">${SHAPES.runner("#e8473f")}</g>
  <g transform="translate(4.5 8.6) scale(.6)">${SHAPES.marker("#2f7de1")}</g>
  <g transform="translate(17 17) scale(1.4)">${SHAPES.die(5)}</g></svg>`;
