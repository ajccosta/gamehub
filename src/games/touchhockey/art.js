// Touch Hockey's pictures: one entry per table theme, drawn as flat shapes on the table's own units by
// the card icon, the lobby's theme chips and the board alike. Pieces are drawn round (0, 0): place them
// with a transform. Mallets wear their player's colour in every theme.
import { W, H, PR, MR, mouth } from "./rules.js";
import { scope } from "../../i18n.js";

const { msg } = scope("touchhockey");

// Each theme: the table, its rim, the lines (and the goal arcs at each end, the near one first), the
// puck (with a star on it in some) and a glow round lines and pieces in the neon one.
export const THEMES = [
  { id: "classic", name: msg("Classic"), summary: msg("classic table"), table: "#f4f4f2", rim: "#c9ccd0", line: "#e28b8b", arcs: ["#e28b8b", "#e28b8b"], puck: "#23262b", ring: "#4a4f57" },
  { id: "glow", name: msg("Neon"), summary: msg("neon table"), table: "#0b0b0b", rim: "#2a2a2a", line: "#3fd629", arcs: ["#ff5a1f", "#3b6bff"], puck: "#f3e02a", ring: "#fff6a0", glow: true },
  { id: "blue", name: msg("Blue"), summary: msg("blue table"), table: "#5a51de", rim: "#c9ccd0", line: "#ecebff", arcs: ["#ecebff", "#ecebff"], puck: "#efd92c", ring: "#c9b61e" },
  { id: "green", name: msg("Green"), summary: msg("green table"), table: "#1fbf14", rim: "#c9ccd0", line: "#f6ea1c", arcs: ["#f6ea1c", "#f6ea1c"], puck: "#23262b", ring: "#4a4f57" },
  { id: "doodle", name: msg("Doodle"), summary: msg("doodle table"), table: "#fbfcff", rim: "#9db7d6", line: "#e2574c", arcs: ["#f0a326", "#f0a326"], puck: "#3e5fa8", ring: "#2c447c", star: "#e2574c", grid: "#cfdcec" },
  { id: "space", name: msg("Space"), summary: msg("space table"), table: "#08103a", rim: "#c9ccd0", line: "#2b3670", arcs: ["#c9ccd0", "#c9ccd0"], puck: "#f3d92a", ring: "#c9ae1a", star: "#1b2140", stars: "#f3d92a" },
];
export const themeOf = id => THEMES.find(t => t.id === id) || THEMES[0];

const starPath = r => Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI * i / 5 - Math.PI / 2, k = i % 2 ? r * .45 : r;
  return `${i ? "L" : "M"}${(Math.cos(a) * k).toFixed(2)} ${(Math.sin(a) * k).toFixed(2)}`;
}).join("") + "Z";

// The table for game g: its theme, and each end's goal mouth.
const K = W / 100;  // the pictures were laid out on a table 100 wide

// Shapes with lines `width` wide, and in a glowing theme wider, fainter lines beneath. Not a blur filter:
// the whole table is drawn again whenever the puck moves, and blurring it took most of a frame.
const HALO = [[3.8 * K, .1], [2.4 * K, .15], [1.2 * K, .25]];  // how much wider, how strong
const lit = (t, width, shapes) => (t.glow ? HALO.map(([w, o]) => `<g stroke-width="${width + w}" stroke-opacity="${o}">${shapes}</g>`).join("") : "")
  + `<g stroke-width="${width}">${shapes}</g>`;
const disc = (t, r, color) => lit(t, 0, `<circle r="${r}" fill="${color}" stroke="${color}"/>`);
export function table(g) {
  const t = themeOf(g.theme), lw = 1.4 * K, cx = W / 2, cy = H / 2, R = W * .17, A = W * .2;
  const slot = side => {
    const [a, b] = mouth(g, side), y = side === 0 ? H - K : -4 * K;
    const color = t.glow ? t.arcs[side] : "#1d232b";
    return lit(t, 0, `<rect x="${a}" y="${y}" width="${b - a}" height="${5 * K}" rx="${2 * K}" fill="${color}" stroke="${color}"/>`);
  };
  const sq = 6 * K, grid = t.grid ? Array.from({ length: Math.floor(W / sq) }, (_, i) => `<line x1="${(i + 1) * sq}" y1="0" x2="${(i + 1) * sq}" y2="${H}"/>`).join("")
    + Array.from({ length: Math.floor(H / sq) }, (_, i) => `<line x1="0" y1="${(i + 1) * sq}" x2="${W}" y2="${(i + 1) * sq}"/>`).join("") : "";
  const sky = t.stars ? [[14, 20], [80, 34], [30, 62], [88, 96], [12, 118], [62, 140], [44, 12], [70, 70]]
    .map(([x, y], i) => `<path d="${starPath((1.4 + (i % 3) * .5) * K)}" transform="translate(${x * W / 100} ${y * H / 160})" fill="${t.stars}"/>`).join("") : "";
  return `<rect x="${-3 * K}" y="${-3 * K}" width="${W + 6 * K}" height="${H + 6 * K}" rx="${9 * K}" fill="${t.rim}"/>
    <rect x="0" y="0" width="${W}" height="${H}" rx="${6 * K}" fill="${t.table}"/>
    ${grid && `<g stroke="${t.grid}" stroke-width="${.4 * K}">${grid}</g>`}${sky}
    <g fill="none">${lit(t, lw, `
      <line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="${t.line}" stroke-dasharray="${5 * K} ${3 * K}"/>
      <circle cx="${cx}" cy="${cy}" r="${R}" stroke="${t.line}"/>
      <path d="M${cx - A} ${H} A${A} ${A} 0 0 1 ${cx + A} ${H}" stroke="${t.arcs[0]}"/>
      <path d="M${cx - A} 0 A${A} ${A} 0 0 0 ${cx + A} 0" stroke="${t.arcs[1]}"/>
      ${t.glow ? `<rect x="0" y="0" width="${W}" height="${H}" rx="${6 * K}" stroke="${t.line}"/>` : ""}
    `)}</g>${slot(0)}${slot(1)}`;
}

export function puck(r, g) {
  const t = themeOf(g && g.theme);
  return `<g>${disc(t, r, t.puck)}<circle r="${r * .72}" fill="none" stroke="${t.ring}" stroke-width="${r * .16}"/>`
    + (t.star ? `<path d="${starPath(r * .55)}" fill="${t.star}"/>` : "") + `</g>`;
}

// A mallet seen from above: a rim in the player's colour, a darker ring and the knob in the middle.
export function mallet(r, color, g) {
  const t = themeOf(g && g.theme);
  return `<g>${disc(t, r, color)}<circle r="${r * .78}" fill="#000" fill-opacity=".22"/>`
    + `<circle r="${r * .62}" fill="${color}"/><circle r="${r * .36}" fill="#fff" fill-opacity=".28"/></g>`;
}

const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
// A small table in theme `id`, for the card (classic) and the lobby's theme chips.
export const tableIcon = (id, pad = 34 * K) => {
  const g = { theme: id };
  return `<svg viewBox="${-pad} ${-6 * K} ${W + 2 * pad} ${H + 12 * K}" aria-hidden="true">${table(g)}
    ${at(W * .62, H * .3, puck(PR, g))}${at(W * .36, H * .8, mallet(MR, "#d8322c", g))}</svg>`;
};
export const icon = tableIcon("classic");
