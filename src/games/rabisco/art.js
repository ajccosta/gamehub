// Rabisco's pictures, flat shapes on a 24×24 grid: the drawer's tools and the paper's other
// buttons, one entry each, used by the buttons, the rules and the card icon alike.
import { PALETTE } from "./ink.js";
import { scope } from "../../i18n.js";

const { msg } = scope("rabisco");

const INK = "#1d2233", WOOD = "#f6c9a0", RED = "#e0392f", BLUE = "#2b66d9", YELLOW = "#f7cf2e", GREY = "#8a90a0";
export const TOOLS = {
  pen: { name: msg("Pen"), art: `<path d="M3 21l2-6 4 4z" fill="${WOOD}"/><path d="M3 21l.9-2.7 1.8 1.8z" fill="${INK}"/><path d="M5 15L15 5l4 4L9 19z" fill="${YELLOW}"/><path d="M15 5l2-2 4 4-2 2z" fill="${RED}"/>` },
  fill: { name: msg("Fill"), art: `<path d="M3 12l8-8 8 8-8 8z" fill="${GREY}"/><path d="M4.5 12h13L11 18.5z" fill="${BLUE}"/><path d="M20 14c1.5 2.2 2 3.2 2 4.2a2 2 0 0 1-4 0c0-1 .5-2 2-4.2z" fill="${BLUE}"/>` },
  eraser: { name: msg("Eraser"), art: `<path d="M9 20l-6-6 5-5 6 6-5 5z" fill="#f283b6"/><path d="M8 9l6-6 7 7-7 5z" fill="${BLUE}"/><path d="M9 19h12v2H9z" fill="${GREY}"/>` },
  undo: { name: msg("Undo"), art: `<path d="M9 3v4h5a6.5 6.5 0 0 1 0 13H6v-3h8a3.5 3.5 0 0 0 0-7H9v4L2 8.5z" fill="currentColor"/>` },
  clear: { name: msg("Clear"), art: `<path d="M9 2h6v2h5v3H4V4h5z" fill="${RED}"/><path d="M5 8h14l-1 14H6z" fill="${GREY}"/><path d="M9 11h2v8H9zM13 11h2v8h-2z" fill="#fff"/>` },
  // the buttons on a finished drawing (album.js)
  save: { name: msg("Save this drawing"), art: `<path d="M10 3h4v7h4l-6 7-6-7h4z" fill="${BLUE}"/><path d="M3 15h3v4h12v-4h3v7H3z" fill="${GREY}"/>` },
  album: { name: msg("All the drawings"), art: `<path d="M7 2h15v13H7z" fill="${GREY}"/><path d="M2 7h16v15H2z" fill="${INK}"/><path d="M4 9h12v11H4z" fill="#fff"/><path d="M5 19l4-6 3 4 1.5-2 2.5 4z" fill="${BLUE}"/><circle cx="13" cy="12" r="1.6" fill="${YELLOW}"/>` },
};
const svg = (inner, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${inner}</svg>`;
export const tool = id => svg(TOOLS[id].art);
// A dot as wide as the pen draws, for the width buttons.
export const dot = r => svg(`<circle cx="12" cy="12" r="${2 + r * .4}" fill="currentColor"/>`);

// The card: a sheet of paper with a doodled house and the pen at work.
export const icon = svg(`<rect x="3" y="5" width="42" height="38" rx="4" fill="#cfd5e2"/><rect x="5" y="7" width="38" height="34" rx="2" fill="${PALETTE[0]}"/>
  <path d="M10 24l9-9 9 9" fill="none" stroke="${RED}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M13 24v11h12V24" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="35" cy="14" r="4" fill="${YELLOW}"/><g transform="translate(24 18) scale(1.05)">${TOOLS.pen.art}</g>`, 48);
