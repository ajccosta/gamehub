// Quem Sou Eu?'s pictures, flat shapes on small grids: a player's head in their colour, the card on it and a picture for
// each group of characters. The card icon and the table both draw from these.
const INK = "#1d2233", RED = "#e0392f", BLUE = "#2b66d9", YELLOW = "#f7cf2e", GREY = "#8a90a0", GREEN = "#23924f", WHITE = "#fff";

// On a 24×24 grid, by the ids of characters.js; `unknown` is the card its own player sees.
export const SYMBOLS = {
  unknown: `<path d="M7.5 8.5a4.5 4.5 0 1 1 7 3.7c-1.7 1.1-2.5 1.9-2.5 3.8" fill="none" stroke="${RED}" stroke-width="3.4" stroke-linecap="round"/><circle cx="12" cy="20.5" r="2" fill="${RED}"/>`,
  cartoons: `<g fill="${INK}"><circle cx="5.5" cy="6.5" r="4"/><circle cx="18.5" cy="6.5" r="4"/><circle cx="12" cy="14" r="8"/></g><circle cx="9" cy="12.5" r="1.8" fill="${WHITE}"/><circle cx="15" cy="12.5" r="1.8" fill="${WHITE}"/><path d="M8 16.5h8a4 4 0 0 1-8 0z" fill="${RED}"/>`,
  screen: `<path d="M2 10h20v11H2z" fill="${INK}"/><path d="M2 8.5L21 3l1 3.5L3 12z" fill="${GREY}"/><path d="M10 12.5l6 3.2-6 3.2z" fill="${YELLOW}"/>`,
  heroes: `<path d="M12 2l9 3v7c0 5-4 8.5-9 10.5C7 20.5 3 17 3 12V5z" fill="${BLUE}"/><path d="M13.5 5L7 13.5h4L10 19l7-8.5h-4.5z" fill="${YELLOW}"/>`,
  games: `<path d="M7 7h10a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2.5H9A4 4 0 0 1 2 15v-3a5 5 0 0 1 5-5z" fill="${GREY}"/><path d="M6.5 9.5h2v2h2v2h-2v2h-2v-2h-2v-2h2z" fill="${INK}"/><circle cx="15.5" cy="13.5" r="1.4" fill="${RED}"/><circle cx="18.5" cy="11" r="1.4" fill="${YELLOW}"/>`,
  tales: `<path d="M3 21V9h3v2h2V9h2v2h4V9h2v2h2V9h3v12z" fill="${GREY}"/><path d="M9.5 21v-4a2.5 2.5 0 0 1 5 0v4z" fill="${INK}"/><path d="M12 9V2" stroke="${INK}" stroke-width="1.5"/><path d="M12 2l6 2-6 2z" fill="${RED}"/>`,
  history: `<path d="M12 2l10 6H2z" fill="${INK}"/><path d="M4 9.5h3v8H4zM10.5 9.5h3v8h-3zM17 9.5h3v8h-3z" fill="${GREY}"/><path d="M2 18.5h20V22H2z" fill="${INK}"/>`,
  stars: `<path d="M12 2l3 6.6 7.2.8-5.4 4.8L18.4 21 12 17.4 5.6 21l1.6-6.8L1.8 9.4 9 8.6z" fill="${YELLOW}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`,
  brands: `<path d="M2 3h9l11 11-8 8L2 11z" fill="${RED}"/><circle cx="6.5" cy="7.5" r="1.8" fill="${WHITE}"/><path d="M13.5 10.5l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="${YELLOW}"/>`,
  portugal: `<path d="M2 5h8v14H2z" fill="${GREEN}"/><path d="M10 5h12v14H10z" fill="${RED}"/><circle cx="10" cy="12" r="4" fill="${YELLOW}"/><path d="M8 10h4v2.5a2 2 0 0 1-4 0z" fill="${WHITE}"/>`,
};
const svg = (inner, box, cls) => `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 ${box}" aria-hidden="true">${inner}</svg>`;
export const symbol = id => svg(SYMBOLS[id], "24 24", "qse-symbol");

// A head and shoulders on a 48×40 grid, and the crown of whoever won.
const HEAD = color => `<path d="M6 40a18 10 0 0 1 36 0z" fill="${color}"/><circle cx="24" cy="18" r="16" fill="${color}"/>
  <circle cx="18" cy="18" r="3.4" fill="${WHITE}"/><circle cx="30" cy="18" r="3.4" fill="${WHITE}"/><circle cx="18" cy="17" r="1.7" fill="${INK}"/><circle cx="30" cy="17" r="1.7" fill="${INK}"/>
  <path d="M18 25a7 5 0 0 0 12 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
export const head = color => svg(HEAD(color), "48 40", "qse-head");
export const crown = svg(`<path d="M2 19L1 6l6 5 5-8 5 8 6-5-1 13z" fill="${YELLOW}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`, "24 22", "qse-crown");

export const icon = svg(`<g transform="translate(0 9)">${HEAD(BLUE)}</g><rect x="11" y="1" width="26" height="19" rx="3" fill="${WHITE}" stroke="${INK}" stroke-width="2"/><g transform="translate(15.5 2) scale(.7)">${SYMBOLS.unknown}</g>`, "48 48");
