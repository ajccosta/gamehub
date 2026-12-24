// Desenrasca's pictures, flat shapes on a 24×24 grid: one entry each in PICS, drawn the same on the card,
// the look-away screens, the buttons and the score. A head wears its team's colour.
import { PALETTE } from "../rabisco/ink.js";
import { TOOLS } from "../rabisco/art.js";

const INK = "#1d2233", WHITE = "#ffffff", GREEN = "#23924f", RED = "#e0392f", YELLOW = "#f7cf2e", WOOD = "#a5673f";
export const TEAM_COLORS = ["#e8743b", "#2b88d9", "#3fa35b", "#9a5fd0"];

const stroke = (d, color = INK, w = 2) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const head = (color, eyes) => `<circle cx="12" cy="12" r="10" fill="${color}"/>${eyes}`;
const eyes = [8, 16].map(x => `<circle cx="${x}" cy="11" r="3" fill="${WHITE}"/><circle cx="${x}" cy="11" r="1.4" fill="${INK}"/>`).join("");
export const PICS = {
  shut: color => head(color, stroke("M5.5 11q2.5 2.6 5 0M13.5 11q2.5 2.6 5 0M9.5 17h5")),
  open: color => head(color, eyes + stroke("M8.5 16.5q3.5 3 7 0")),
  got: () => stroke("M4 13l5.5 5.5L20 6", GREEN, 4),
  pass: () => stroke("M6 6l12 12M18 6L6 18", RED, 4),
  peek: () => `<path d="M1 12q11-14 22 0-11 14-22 0z" fill="${WHITE}" stroke="${INK}" stroke-width="1.6"/><circle cx="12" cy="12" r="4" fill="${TEAM_COLORS[1]}"/><circle cx="12" cy="12" r="1.8" fill="${INK}"/>`,
};
const svg = (inner, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${inner}</svg>`;
export const pic = (id, color) => svg(PICS[id](color));

// The card: a doodled sun on an easel, one team looking and the other with its eyes shut.
export const icon = svg(`${stroke("M15 30L10 45M33 30l5 15", WOOD, 3)}<rect x="8" y="3" width="32" height="27" rx="2" fill="#cfd5e2"/><rect x="10" y="5" width="28" height="23" rx="1" fill="${PALETTE[0]}"/>
  <circle cx="21" cy="16" r="4.5" fill="${YELLOW}"/>${stroke("M21 7.5v1M21 23.5v1M12.5 16h1M28.5 16h1M15 10l.7.7M27 10l-.7.7M15 22l.7-.7M27 22l-.7-.7", RED)}
  <g transform="translate(27 7) scale(.6)">${TOOLS.pen.art}</g>
  <g transform="translate(1 26) scale(.88)">${PICS.open(TEAM_COLORS[0])}</g><g transform="translate(26 26) scale(.88)">${PICS.shut(TEAM_COLORS[1])}</g>`, 48);
