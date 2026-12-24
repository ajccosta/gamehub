// Aldeia's pictures: one figure per role on a 10x10 grid, used by the card, the home screen's icon and
// the news. FIGURES has the same keys as ROLES (roles.js).
import { roleOf } from "./roles.js";

const INK = "#2b2440", SKIN = "#e8bd95", RED = "#b8343c", GOLD = "#e0a63a", GREEN = "#4f7d4c", BLUE = "#4a6d99", GREY = "#8b8a99", WHITE = "#fff8ea", BROWN = "#7a5238";
const eyes = (y = 4.6, x1 = 3.9, x2 = 6.1) => `<circle cx="${x1}" cy="${y}" r=".42" fill="${INK}"/><circle cx="${x2}" cy="${y}" r=".42" fill="${INK}"/>`;
const body = c => `<path d="M1.6 10a3.4 2.9 0 0 1 6.8 0z" fill="${c}"/>`;
const head = `<circle cx="5" cy="4.7" r="2.5" fill="${SKIN}"/>`;

export const FIGURES = {
  // A wolf's head: ears, muzzle and yellow eyes.
  wolf: `<path d="M1.4 .8 4 2.6h2L8.6 .8 8.9 5 5 9.6 1.1 5z" fill="${GREY}"/><path d="M3.2 5.8h3.6L5 9.6z" fill="${WHITE}"/><path d="M4.2 8h1.6L5 9.3z" fill="${INK}"/><path d="M2.6 4.2l1.8.9-1.5.4zM7.4 4.2l-1.8.9 1.5.4z" fill="${GOLD}"/>`,
  // A straw hat.
  villager: body(GREEN) + head + eyes() + `<path d="M.9 3.7h8.2v.9H.9z" fill="${GOLD}"/><path d="M3 3.7q0-2.6 2-2.6t2 2.6z" fill="${GOLD}"/><path d="M3 2.9h4v.8H3z" fill="${RED}"/>`,
  // A blindfold, tied at the side.
  blinder: body(BLUE) + head + `<path d="M2.5 3.8h5l1.8-1-.4 1.7.7 1.2-2.1-.4H2.5z" fill="${INK}"/><path d="M4.1 6.3h1.8v.4H4.1z" fill="${INK}"/>`,
  // Two people side by side.
  companion: `<path d="M.2 10a2.6 3 0 0 1 5.2 0z" fill="${BLUE}"/><path d="M4.6 10a2.6 3 0 0 1 5.2 0z" fill="${RED}"/><circle cx="2.8" cy="5.2" r="1.9" fill="${SKIN}"/><circle cx="7.2" cy="5.2" r="1.9" fill="${SKIN}"/>` + eyes(5.2, 2.2, 3.4) + eyes(5.2, 6.6, 7.8),
  // A ring with two keys.
  rattler: `<circle cx="5" cy="2.6" r="1.7" fill="none" stroke="${GREY}" stroke-width=".7"/><path d="M3.5 3.7l1 .5-2 4.4-.9-.4zM5.5 4.2l1-.5 1.9 4.5-.9.4z" fill="${GOLD}"/><path d="M2.9 6.9l1.3.6-.4.8-1.3-.6zM7.1 6.9l-1.3.6.4.8 1.3-.6z" fill="${GOLD}"/>`,
  // A tombstone and a spade.
  digger: `<path d="M1 9V4.2a2.4 2.4 0 0 1 4.8 0V9z" fill="${GREY}"/><path d="M3.1 3.4h.6v1h1v.6h-1v1.8h-.6V5h-1v-.6h1z" fill="${WHITE}"/><path d="M7.4 1h.8v5h-.8z" fill="${BROWN}"/><path d="M6.4 5.6h2.8v1.9L7.8 9 6.4 7.5z" fill="${INK}"/><path d="M.4 9h9.2v.8H.4z" fill="${GREEN}"/>`,
  // A hood and a scythe.
  reaper: `<path d="M1 10q0-8.6 3.6-8.6T8 10z" fill="${INK}"/><circle cx="4.6" cy="5" r="1.7" fill="${WHITE}"/>` + eyes(4.9, 4, 5.2) + `<path d="M8.4 1.2h.7V10h-.7z" fill="${BROWN}"/><path d="M9.1 1.2Q6 .2 4.6 2 6.8 1.6 9.1 2.2z" fill="${GREY}"/>`,
  // A bottle with a cross.
  healer: `<path d="M4 .8h2v2H4z" fill="${BROWN}"/><path d="M4.1 2.6h1.8v1.1L8.2 7.6Q8.8 9.6 7 9.6H3Q1.2 9.6 1.8 7.6L4.1 3.7z" fill="${GREEN}"/><path d="M4.5 5h1v1.1h1.1v1H5.5v1.1h-1V7.1H3.4v-1h1.1z" fill="${WHITE}"/>`,
  // A two-cornered hat and a moustache.
  carabineer: body(INK) + head + eyes(4.9) + `<path d="M.8 3.9Q1.8 .6 5 .6t4.2 3.3Q5 2.9 .8 3.9z" fill="${INK}"/><circle cx="5" cy="2" r=".7" fill="${RED}"/><path d="M3.2 6.6Q4 5.6 5 6q1-.4 1.8.6-1 .3-1.8-.1-.8.4-1.8.1z" fill="${BROWN}"/>`,
  // A jester's cap.
  lunatic: body(RED) + head + eyes(5.1) + `<path d="M3.8 6.1q1.2 1 2.4 0" fill="none" stroke="${INK}" stroke-width=".4"/><path d="M2.4 4.2 .9 1.4l2.8.6z" fill="${RED}"/><path d="M3.2 3.9 5 .9l1.8 3z" fill="${GOLD}"/><path d="M7.6 4.2l1.5-2.8-2.8.6z" fill="${BLUE}"/><path d="M2.3 3.4h5.4v.9H2.3z" fill="${INK}"/><circle cx=".9" cy="1.4" r=".5" fill="${GOLD}"/><circle cx="9.1" cy="1.4" r=".5" fill="${GOLD}"/><circle cx="5" cy=".8" r=".5" fill="${RED}"/>`,
};

const label = card => card === "X" ? `<path d="M1.35 .45l.3.7.75.05-.57.5.18.75-.66-.4-.66.4.18-.75-.57-.5.75-.05z" fill="${RED}"/>`
  : `<text x="1.35" y="2.35" text-anchor="middle" font-size="2" font-weight="700" font-family="Georgia,serif" fill="${card === "A" ? RED : INK}">${card}</text>`;
const FACE = `<rect x=".2" y=".2" width="9.6" height="12.6" rx="1" fill="${WHITE}" stroke="${INK}" stroke-width=".3"/>`;
const BACK = `<rect x=".2" y=".2" width="9.6" height="12.6" rx="1" fill="#33406e" stroke="${INK}" stroke-width=".3"/><rect x="1" y="1" width="8" height="11" rx=".6" fill="none" stroke="#f1d58a" stroke-width=".3"/><path d="M6.6 8.6A2.6 2.6 0 1 1 5.6 4a2.2 2.2 0 0 0 1 4.6z" fill="#f1d58a"/>`;
// The inside of a card, 10x13; no card: its back.
const inner = card => card ? FACE + `<g transform="translate(1.1 3.1) scale(.78)">${FIGURES[roleOf(card)]}</g>` + label(card) : BACK;
export const cardSVG = card => `<svg viewBox="0 0 10 13" aria-hidden="true">${inner(card)}</svg>`;

const house = (x, y, w, wall, roof, lit) => `<path d="M${x} ${y}h${w}v10h-${w}z" fill="${wall}"/><path d="M${x - 1} ${y}l${w / 2 + 1}-4 ${w / 2 + 1} 4z" fill="${roof}"/><path d="M${x + w / 2 - 1} ${y + 2}h2v2.4h-2z" fill="${lit}"/>`;
// The village under the narrator's words: a moon by night, a sun by day. It keeps to the right at a fixed height;
// the hill runs on to the left as far as the stage goes, over the sky colour the stylesheet gives.
export const sceneSVG = night => `<svg viewBox="0 0 60 20" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">`
  + (night ? `<circle cx="41.5" cy="10.5" r="2.5" fill="#f1e3a8"/><circle cx="40.4" cy="9.9" r="2.1" fill="#232a52"/><g fill="#f1e3a8"><circle cx="11" cy="9.6" r=".3"/><circle cx="20" cy="8.4" r=".3"/><circle cx="32" cy="9" r=".3"/><circle cx="53" cy="8.6" r=".3"/></g>` : `<circle cx="41.5" cy="10.5" r="2.5" fill="#f6cf56"/>`)
  + `<path d="M-400 17q200-3 400-2q15-5 30-1t30-2v8H-400z" fill="${night ? "#1a2f3a" : "#7fae6a"}"/>`
  + [[6, 12, 6], [15, 13, 5], [25, 11.5, 7], [37, 13, 5], [46, 12, 6]].map(([x, y, w], i) => house(x, y, w, night ? "#56587c" : WHITE, night ? "#3a3357" : "#c4553f", night ? i % 2 ? "#f1c75a" : "#2b2440" : BLUE)).join("") + `</svg>`;

// Three cards of the village on the home screen's card.
export const icon = `<svg viewBox="0 0 40 30">${[["Q", 4.5, 5, -10], ["6", 23.5, 5, 10], ["A", 13, 3, 0]].map(([c, x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a} 6 9) scale(1.35)">${inner(c)}</g>`).join("")}</svg>`;
