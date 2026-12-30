// The quiz's pictures: flat shapes, one table for what questions show (PICTURES, by the key they carry in the state) and
// one for the quiz types' tiles (ICONS, by type id), which the lobby, the round's title and the card all draw from.
import { flagArt } from "./flags.js";
import { SHAPES } from "./bank/shapes.js";
import { TYPES, typeById } from "./types.js";

const INK = "#1d2233", WHITE = "#fff", RED = "#e0392f", BLUE = "#2b66d9", YELLOW = "#f7cf2e", GREEN = "#2f9e62", GREY = "#8a90a0", SKIN = "#f6c9a0";
export const COLOURS = { flags: "#2b66d9", world: "#2f8f5b", nature: "#16808c", culture: "#c4622a", head: "#7a4fc4", portugal: "#a92c40" };
const svg = (box, inner, cls = "qz-art") => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${inner}</svg>`;
const p = (d, c, more = "") => `<path d="${d}" fill="${c}"${more}/>`;
const line = (d, w, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const disc = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const word = (s, x, y, size, c) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="800" font-family="var(--display, sans-serif)" text-anchor="middle" fill="${c}">${s}</text>`;

// --- what questions show ---
const PLANETS = {
  mercury: disc(12, 12, 6, "#a39c94") + disc(10, 10, 1.4, "#8a837b") + disc(14.5, 13.5, 1.8, "#8a837b") + disc(10.5, 15, .9, "#8a837b"),
  venus: disc(12, 12, 8, "#e8c67a") + line("M6 10q5-2 11 0M6.5 14.5q5 2 10.5-.5", 1.4, "#d3a751"),
  earth: disc(12, 12, 8, "#2f7fd0") + p("M7 7.5q3-2.5 5-1.5l-1 3-2 1-1 3-2.5-2zM13 12l4-1 1.5 2-2.5 4-2-1z", "#4fae5b") + p("M9 5.7q3-1.6 6 0q-3 1.4-6 0z", WHITE),
  mars: disc(12, 12, 7, "#cf5b36") + p("M9.6 6.5q2.4-1.3 4.8 0q-2.4 1.1-4.8 0z", WHITE) + disc(9.5, 12, 1.7, "#b1472a") + disc(14.5, 14.5, 1.2, "#b1472a"),
  jupiter: disc(12, 12, 10, "#e3c39d") + p("M2.6 8.5h18.8l.5 2.5H2.1zM2.9 15.5h18.2l-1.5 2.5H4.4z", "#b9845a"),
  saturn: disc(12, 12, 6.5, "#e6cd8f") + p("M5.7 10.5h12.6v2H5.7z", "#cfae68") + `<ellipse cx="12" cy="12" rx="11" ry="3" fill="none" stroke="#b99a5b" stroke-width="1.6"/>` + p("M5.7 10.4a6.5 6.5 0 0 1 12.6 0z", "#e6cd8f"),
  uranus: disc(12, 12, 7.5, "#9fdbe0") + `<ellipse cx="12" cy="12" rx="2.2" ry="10.5" fill="none" stroke="#6fb3ba" stroke-width=".8"/>` + p("M12 4.5a7.5 7.5 0 0 1 0 15z", "#9fdbe0"),
  neptune: disc(12, 12, 7.5, "#3b5fd1") + line("M6.5 9.5h7M9 15.5h8", 1.2, "#6f8df0") + disc(14.5, 12, 1.3, "#26429e"),
};
const FIGURE = {
  circle: c => disc(0, 0, 3.4, c),
  square: c => p("M-3-3h6v6h-6z", c),
  triangle: c => p("M0-3.7L3.9 3.2h-7.8z", c),
  star: c => p("M0-4.2L1.1-1.3 4.1-1.3 1.7.6 2.6 3.5 0 1.8-2.6 3.5-1.7.6-4.1-1.3-1.1-1.3z", c),
};
const PAINT = [RED, BLUE, "#e0a800", GREEN];
// Tiles look different however they are turned.
const TILES = [
  c => p("M0 0h16a16 16 0 0 1-16 16z", c), c => p("M0 0h24L0 24z", c), c => p("M4 4h6v10h10v6H4z", c),
  c => p("M12 3l8 9h-5v9H9v-9H4z", c), c => p("M3 3h18v6H3z", c) + disc(7, 17, 3.5, c),
];
export const COLS = 6, ROWS = 4;    // the covers of a flag that appears bit by bit
// what: the picture's own part of the question; o: {opened} how much of it shows, 0 to 1
export const PICTURES = {
  flag: id => flagArt(id),
  peek(id, q, { opened = 1 } = {}) {
    const n = Math.floor(opened * COLS * ROWS), w = 30 / COLS, h = 20 / ROWS;
    const covers = opened >= 1 ? "" : (q.tiles || []).slice(n).map(i => p(`M${i % COLS * w} ${Math.floor(i / COLS) * h}h${w + .05}v${h + .05}h-${w + .05}z`, (i + Math.floor(i / COLS)) % 2 ? "#5a6278" : "#687088")).join("");
    return flagArt(id).replace("</svg>", covers + "</svg>");
  },
  shape: id => SHAPES[id] ? svg(`0 0 ${SHAPES[id].w} ${SHAPES[id].h}`, p(SHAPES[id].d, "currentColor", ` fill-rule="evenodd"`), "qz-art qz-shape") : "",
  planet: id => svg("0 0 24 24", PLANETS[id]),
  element: symbol => svg("0 0 24 24", `<rect x="1" y="1" width="22" height="22" rx="3" fill="${COLOURS.nature}"/><rect x="2.5" y="2.5" width="19" height="19" rx="2" fill="#e7f6f4"/>` + word(symbol, 12, 16.5, 13, INK)),
  figures: list => svg("0 0 80 50", list.map(([f, x, y, c]) => `<g transform="translate(${x} ${y})">${FIGURE[f](PAINT[c])}</g>`).join(""), "qz-art qz-figures"),
  tile: ([shape, colour, turn]) => svg("0 0 24 24", `<rect width="24" height="24" fill="#f3ecdc"/><g transform="rotate(${turn * 90} 12 12)">${TILES[shape](PAINT[colour])}</g>`),
};
export const pictureKey = x => Object.keys(PICTURES).find(k => x && x[k] !== undefined);
export function picture(x, o) { const k = pictureKey(x); return k ? PICTURES[k](x[k], x, o) : ""; }

// --- the quiz types ---
const flagOn = (x, y, w = 11) => `<rect x="${x}" y="${y}" width="${w}" height="${w * .66}" fill="${WHITE}"/><rect x="${x}" y="${y}" width="${w / 3}" height="${w * .66}" fill="${GREEN}"/><rect x="${x + w * 2 / 3}" y="${y}" width="${w / 3}" height="${w * .66}" fill="${RED}"/>`;
const LANDS = "M5 8l4-3 3 1.5 4-1.5 3 4-1.5 3 1 4-4 3-3-1-3 1.5-3-3 .5-3.5z", PIN = "M12 21c-4-5-6-7.5-6-10.5a6 6 0 0 1 12 0C18 13.5 16 16 12 21z";
const house = c => p("M4 11l8-6 8 6z", YELLOW) + p("M5 11h14v2H5zM6 13h2.5v5H6zM10.7 13h2.6v5h-2.6zM15.5 13H18v5h-2.5zM4.5 18h15v2h-15z", c);
const person = (x, y, c) => disc(x, y, 2.3, SKIN) + p(`M${x - 3.2} ${y + 8}q0-5 3.2-5t3.2 5z`, c);
const ICONS = {
  flag: line("M6 4v17", 1.8, YELLOW) + p("M7 5h12v9H7z", WHITE) + p("M7 5h4v9H7z", GREEN) + p("M15 5h4v9h-4z", RED),
  whichflag: flagOn(3, 4, 8) + p("M13 4h8v5.3h-8z", YELLOW) + p("M13 4h8v2.6h-8z", RED) + p("M3 13h8v5.3H3z", WHITE) + disc(7, 15.6, 1.6, RED) + p("M13 13h8v5.3h-8z", "#8fd0f5") + p("M13 14.8h8v1.7h-8z", WHITE),
  peek: p("M4 6h16v12H4z", WHITE) + p("M4 6h5.3v12H4z", GREEN) + p("M14.7 6H20v12h-5.3z", RED) + p("M4 6h4v4H4zM12 6h4v4h-4zM8 10h4v4H8zM16 14h4v4h-4zM12 14h4v4h-4z", INK),
  shape: p(LANDS, YELLOW),
  map: p("M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z", "#cfe8d5") + p("M9 4l6 2v14l-6-2z", "#a9d3b4") + `<g transform="translate(5 1) scale(.6)">${p(PIN, RED)}${disc(12, 10.5, 2.3, WHITE)}</g>`,
  capital: house(WHITE),
  capitalof: p(LANDS, "#a9d3b4") + p("M12 7l1.5 3.3 3.5.4-2.6 2.4.7 3.5-3.1-1.8-3.1 1.8.7-3.5L7 10.7l3.5-.4z", YELLOW),
  border: p("M3 5h8l2 5-2 4 1.5 5H3z", YELLOW) + p("M12.5 5H21v14h-7l-1.5-5 2-4z", "#8fd0f5"),
  bigger: p("M12 4h9v15h-9z", YELLOW) + p("M3 13h7v6H3z", WHITE),
  people: person(6.5, 9, YELLOW) + person(17.5, 9, "#8fd0f5") + person(12, 7.5, WHITE),
  sizes: p("M3 15h4v4H3z", WHITE) + p("M8.5 11h5v8h-5z", "#8fd0f5") + p("M15 5h6v14h-6z", YELLOW),
  landmark: p("M12 3l1.5 6L18 20h-3.5l-2.5-5-2.5 5H6l4.5-11z", YELLOW) + p("M8.5 12.5h7v1.5h-7z", INK),
  language: p("M3 4h12v8H8l-3 3v-3H3z", WHITE) + p("M10 13h7V9h4v9h-2v3l-3-3h-6z", YELLOW) + line("M6 7h6M6 9.5h4", 1.3, INK),
  planet: disc(12, 12, 5.5, YELLOW) + `<ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="${WHITE}" stroke-width="1.6" transform="rotate(-18 12 12)"/>` + p("M6.8 10.5a5.5 5.5 0 0 1 9.5-2z", YELLOW),
  element: p("M4 4h16v16H4z", WHITE) + word("Fe", 12, 16, 10, INK),
  symbol: p("M10 3h4v6l5 10q.5 2-1.5 2h-11q-2 0-1.5-2l5-10z", WHITE) + p("M8 14h8l2.7 5.5q0 .5-.7.5H6q-.7 0-.7-.5z", YELLOW),
  animal: p("M6 13q1-5 6-5t6 5v4H6z", YELLOW) + disc(7.5, 8, 2.6, YELLOW) + disc(16.5, 8, 2.6, YELLOW) + disc(12, 12.5, 5.5, YELLOW) + disc(9.8, 11.5, 1, INK) + disc(14.2, 11.5, 1, INK) + disc(12, 14.5, 1.5, INK),
  howmany: disc(12, 12, 8.5, WHITE) + disc(12, 12, 5.5, RED) + disc(12, 12, 2.5, WHITE),
  true: disc(7.5, 12, 5, GREEN) + `<circle cx="7.5" cy="12" r="5" fill="none" stroke="${WHITE}" stroke-width="1.2"/>` + line("M5.5 12l1.5 1.6 2.7-3", 1.5, WHITE) + disc(17, 12, 5, RED) + `<circle cx="17" cy="12" r="5" fill="none" stroke="${WHITE}" stroke-width="1.2"/>` + line("M15.3 10.3l3.4 3.4M18.7 10.3l-3.4 3.4", 1.5, WHITE),
  year: p("M4 5h16v15H4z", WHITE) + p("M4 5h16v4H4z", RED) + word("?", 12, 18.5, 9.5, INK) + line("M8 3.5v3M16 3.5v3", 1.6, INK),
  timeline: line("M3 12h18", 1.8, WHITE) + disc(6, 12, 2.6, YELLOW) + disc(12, 12, 2.6, "#8fd0f5") + disc(18, 12, 2.6, WHITE),
  who: p("M4 3h16v18H4z", YELLOW) + p("M6 5h12v14H6z", "#8fd0f5") + disc(12, 10.5, 3, SKIN) + p("M7 19q0-5 5-5t5 5z", INK),
  food: p("M3 12h18q0 7-6 7H9q-6 0-6-7z", WHITE) + p("M5 12q1-5 7-5t7 5z", YELLOW) + disc(9, 10, 1, RED) + disc(13.5, 9, 1, RED) + disc(16, 11, .8, GREEN),
  team: p("M8 4l4 2 4-2 5 4-2.5 3L17 10v10H7V10l-1.5 1L3 8z", WHITE) + word("5", 12, 17, 8, RED),
  sport: disc(12, 12, 8.5, "#c6e05a") + line("M5.5 7q5 5 0 10M18.5 7q-5 5 0 10", 1.5, WHITE),
  mix: p("M4 4h7.5v7.5H4z", YELLOW) + disc(16.5, 7.7, 3.9, "#8fd0f5") + p("M7.7 13l4 7.5h-8z", WHITE) + p("M13 13h7.5v7.5H13z", RED),
  odd: disc(7.5, 7.5, 3.5, WHITE) + disc(16.5, 7.5, 3.5, WHITE) + disc(7.5, 16.5, 3.5, WHITE) + p("M13 13h7v7h-7z", YELLOW),
  sums: line("M7.5 4v7M4 7.5h7M13.5 7.5h7M5 14l5 5M10 14l-5 5M13.5 15h7M13.5 18.5h7", 1.8, WHITE),
  next: p("M3 15h3.5v4H3zM8 12h3.5v7H8zM13 8.5h3.5V19H13z", WHITE) + `<rect x="18" y="5" width="3" height="14" fill="none" stroke="${YELLOW}" stroke-width="1.2" stroke-dasharray="2 1.2"/>`,
  roman: p("M5 4h14v2.5H5zM5 17.5h14V20H5zM7 6h3v12H7zM14 6h3v12h-3z", WHITE),
  count: `<g transform="translate(7 7)">${FIGURE.triangle(YELLOW)}</g><g transform="translate(17 7)">${FIGURE.circle(WHITE)}</g><g transform="translate(7 17)">${FIGURE.square("#ff9d94")}</g><g transform="translate(17 17)">${FIGURE.triangle(YELLOW)}</g>`,
  tile: `<g transform="translate(3 3) scale(.35)"><path d="M0 0h24v24H0z" fill="${WHITE}"/>${TILES[1](INK)}</g><g transform="translate(12.6 3) scale(.35)"><path d="M0 0h24v24H0z" fill="${WHITE}"/>${TILES[1](INK)}</g><g transform="translate(3 12.6) scale(.35)"><path d="M0 0h24v24H0z" fill="${WHITE}"/>${TILES[1](INK)}</g><g transform="translate(12.6 12.6) scale(.35)"><path d="M0 0h24v24H0z" fill="${YELLOW}"/><g transform="rotate(180 12 12)">${TILES[1](INK)}</g></g>`,
  // Portugal's
  "pt-geography": p("M9 3h6l1 2-1.5 5 .5 3-1.5 3 1 4-1 1.5h-4l.5-4-1.5-.5.5-3.5L9.5 8z", YELLOW) + disc(4.5, 18.5, 1, WHITE) + disc(3.5, 8, .8, WHITE) + disc(5.6, 7, .8, WHITE) + disc(10, 14, 1, RED),
  "pt-language": p("M3 4h18v12h-8l-5 4v-4H3z", WHITE) + word("ã", 12, 13.6, 11, INK),
  "pt-sayings": p("M3 4h18v12h-8l-5 4v-4H3z", YELLOW) + p("M7 7h4v4l-2 2.5H7.5l1-2.5H7zM13 7h4v4l-2 2.5h-1.5l1-2.5H13z", INK),
  "pt-people": disc(12, 12, 5, SKIN) + p("M5 9h14v1.6H5zM8 4h8v5H8z", INK) + `<g fill="none" stroke="${INK}" stroke-width=".9"><circle cx="10" cy="12.3" r="1.5"/><circle cx="14" cy="12.3" r="1.5"/></g>` + p("M10.2 14.8h3.6v1h-3.6z", INK) + p("M5 21q0-4.5 7-4.5t7 4.5z", WHITE) + p("M10.5 17.2h3v2.3h-3z", INK),
  "pt-food": p("M4 11h16l-2.5 8h-11z", "#d98a35") + line("M8 13l.8 4.5M12 13v4.5M16 13l-.8 4.5", 1.1, "#b56a20") + `<ellipse cx="12" cy="10.5" rx="8.5" ry="4" fill="#e9a94a"/><ellipse cx="12" cy="10.3" rx="6.8" ry="2.9" fill="${YELLOW}"/>` + disc(9.5, 10, 1, "#7a4320") + disc(13.5, 11, 1.2, "#7a4320") + disc(15, 9.3, .7, "#7a4320"),
  "pt-flag": p("M3 5h7v14H3z", GREEN) + p("M10 5h11v14H10z", "#e0392f") + disc(10, 12, 4, YELLOW) + p("M7.8 9.5h4.4v3.3q0 1.7-2.2 2.4-2.2-.7-2.2-2.4z", WHITE) + p("M9.2 10.8h1.6v2H9.2z", BLUE),
  "pt-history": p("M3 15h18l-3 5H6z", "#d98a35") + line("M12 3v12", 1.3, WHITE) + p("M6 5h12q-1.5 4 0 8H6q1.5-4 0-8z", WHITE) + p("M11 6h2v2h2v2h-2v2h-2v-2H9V8h2z", RED),
  "pt-sport": disc(12, 12, 8.5, WHITE) + p("M12 8.3l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z", INK) + line("M12 8.3V4M15.6 10.9l4-1.4M14.2 15.1l2.6 3.5M9.8 15.1l-2.6 3.5M8.4 10.9l-4-1.4", 1.2, INK),
  "pt-life": p("M7 11l3-1 1-4h4l1 5 4-3q2 7-4 10H9q-4-2-2-7z", INK) + p("M10.5 6V3.2l1.7 1.3L13.5 3l.8 1.6L16 4v2.5z", RED) + p("M10.7 7l-3 1.2 3 1z", YELLOW) + disc(13, 7.6, .7, WHITE) + p("M12 11q2-1.6 3.2 0t-3.2 3.6q-4.4-2-3.2-3.6t3.2 0z", RED) + line("M11 18v3M14.5 18v3", 1.2, YELLOW),
  "pt-true": p("M3 6h8.5v12H3z", GREEN) + p("M12.5 6H21v12h-8.5z", RED) + line("M5 12l1.7 2 3-4M15 10l3.6 4M18.6 10L15 14", 1.7, WHITE) + `<path d="M3 6h8.5v12H3zM12.5 6H21v12h-8.5z" fill="none" stroke="${YELLOW}" stroke-width="1"/>`,
  "pt-numbers": p("M5 5h14v13H5z", YELLOW) + p("M5 12h14v1.6H5zM7 18h10v2H7z", WHITE) + p("M6.5 8h3v3.5h-3zM10.5 8h3v3.5h-3zM14.5 8h3v3.5h-3z", INK) + disc(12, 15.6, 1.2, WHITE) + line("M12 5l3-3", 1.1, WHITE),
  "pt-year": line("M12 12v9M12 18q3-.5 4-3", 1.6, "#7ed09b") + p("M5 6l2 .5L8 4l2 1.7L12 3l2 2.7L16 4l1 2.5 2-.5-2.5 5.5Q14.5 14 12 14t-4.5-2.5z", "#ff5a4d") + line("M9.5 8l1.5 4M14.5 8L13 12", 1, "#a92c40"),
};
const tileArt = id => `<rect width="24" height="24" rx="5" fill="${COLOURS[typeById(id).subject]}"/>${ICONS[id]}`;
export const typeIcon = id => svg("0 0 24 24", tileArt(id));
export const typeColour = id => COLOURS[typeById(id).subject];
export const drawn = () => TYPES.filter(t => ICONS[t.id]).map(t => t.id);

// The card: four of the quizzes on a phone, a hand's worth of answers.
export const icon = svg("0 0 48 48", `<rect x="9" y="1" width="30" height="46" rx="5" fill="${INK}"/><rect x="11.5" y="5" width="25" height="37" rx="1.5" fill="#f3ecdc"/>`
  + `<g transform="translate(15 7.5)">${flagOn(0, 0, 18)}</g>`
  + [[13.5, 22, RED], [25, 22, BLUE], [13.5, 31.5, YELLOW], [25, 31.5, GREEN]].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="9.5" height="8" rx="1.8" fill="${c}"/>`).join("")
  + line("M27.3 35.5l1.9 1.9 3.3-3.7", 1.7, WHITE) + disc(24, 44.5, 1.1, GREY), "");
