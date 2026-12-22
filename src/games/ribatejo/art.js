// Ticket to Ribatejo's pictures: flat shapes shared by the card icon, the map, the hand and the
// market. CARD holds each train card's look, so a new colour is one entry here.

import { scope } from "../../i18n.js";

const { msg } = scope("ribatejo");

// Each card colour: its fill, the ink drawn on it, and its name.
export const CARD = {
  red: { fill: "#d8433b", ink: "#fff", name: msg("Red") },
  orange: { fill: "#ef8a2c", ink: "#fff", name: msg("Orange") },
  yellow: { fill: "#f2c836", ink: "#4a3b00", name: msg("Yellow") },
  green: { fill: "#45a04a", ink: "#fff", name: msg("Green") },
  blue: { fill: "#3b7dd8", ink: "#fff", name: msg("Blue") },
  purple: { fill: "#8e5bc4", ink: "#fff", name: msg("Purple") },
  black: { fill: "#2e2e33", ink: "#fff", name: msg("Black") },
  white: { fill: "#f4f1e8", ink: "#555", name: msg("White") },
  loco: { fill: "#5d6270", ink: "#fff", name: msg("Locomotive"), bands: ["#d8433b", "#f2c836", "#45a04a", "#3b7dd8"] },
};
export const GREY = "#a7a7a7";   // routes any one colour can pay
export const SEA = "#9fc6e6", LAND = "#e9dfc4", SPAIN = "#e2d6b6", BORDER = "#b39c6e";

// A carriage seen from the side, 28 × 14, drawn at (0, 0) top-left: the train cards show it, the
// locomotive pulls it.
export const carriage = ink => `<rect x="0" y="0" width="28" height="11" rx="2" fill="${ink}"/>
  <rect x="3" y="2.5" width="6" height="4" rx="1" fill="currentColor"/><rect x="11" y="2.5" width="6" height="4" rx="1" fill="currentColor"/><rect x="19" y="2.5" width="6" height="4" rx="1" fill="currentColor"/>
  <circle cx="7" cy="12" r="2.4" fill="${ink}"/><circle cx="21" cy="12" r="2.4" fill="${ink}"/>`;
export const engine = (ink, bands) => `<path d="M0 11V4h14V0h8v4h3l3 3v4z" fill="${ink}"/>
  ${bands.map((b, i) => `<rect x="${1 + i * 3}" y="5.5" width="3" height="4" fill="${b}"/>`).join("")}
  <rect x="16" y="1.5" width="4" height="3" rx=".6" fill="currentColor"/>
  <circle cx="6" cy="12" r="2.4" fill="${ink}"/><circle cx="20" cy="12" r="2.4" fill="${ink}"/>`;

// A train card, 40 × 26, at (0, 0) top-left.
export function card(c) {
  const k = CARD[c];
  const pic = c === "loco" ? engine(k.ink, k.bands) : carriage(k.ink);
  return `<rect x="0" y="0" width="40" height="26" rx="4" fill="${k.fill}" stroke="#000" stroke-opacity=".2"/>
    <g transform="translate(6 6)" style="color:${k.fill}">${pic}</g>`;
}
export const cardSvg = (c, cls = "") => `<svg class="${cls}" viewBox="-1 -1 42 28" aria-hidden="true">${card(c)}</svg>`;

// One space of a route on the map, w long, centred on (0, 0) and lying along x: grey or coloured when
// free, the owner's colour with a roof stripe when claimed.
export const slot = (w, h, fill, owned) => owned
  ? `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h * .3}" fill="${fill}" stroke="#000" stroke-opacity=".45" stroke-width=".8"/>
     <rect x="${-w / 2 + 2}" y="${-h * .12}" width="${w - 4}" height="${h * .24}" fill="#fff" fill-opacity=".45"/>`
  : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h * .3}" fill="${fill}" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>`;

// A destination ticket: a pale card with the two cities' dots joined by a dashed line.
export const ticketPic = `<rect x="0" y="0" width="40" height="26" rx="4" fill="#f6ecd2" stroke="#000" stroke-opacity=".25"/>
  <path d="M9 18 Q20 4 31 10" fill="none" stroke="#8a6d3b" stroke-width="2" stroke-dasharray="3 2"/>
  <circle cx="9" cy="18" r="3.5" fill="#c0392b"/><circle cx="31" cy="10" r="3.5" fill="#c0392b"/>`;

// The land: Portugal and the Spanish side of the border, in the map's units (see map.js).
export const W = 340, H = 600;
export const COAST = [[66, 0], [68, 36], [64, 91], [80, 145], [76, 196], [69, 245], [53, 300], [29, 324], [20, 382], [40, 393],
  [60, 412], [68, 465], [58, 558], [84, 563], [141, 568], [180, 544], [215, 548], [259, 582], [272, 600]];
export const RAIA = [[68, 73], [100, 62], [130, 70], [170, 68], [210, 60], [250, 72], [268, 100], [258, 132], [248, 172], [238, 205],
  [230, 242], [222, 274], [196, 300], [205, 330], [201, 352], [206, 392], [190, 422], [184, 452], [172, 500], [180, 544]];
export function land() {
  const pts = a => a.map(p => p.join(",")).join(" ");
  // Spain fills everything east of the coast; Portugal is the part west of the border.
  const spain = [...COAST, [W, H], [W, 0]];
  const portugal = [[68, 73], ...COAST.filter(([, y]) => y > 73 && y < 544), [180, 544], ...RAIA.slice().reverse()];
  return `<rect x="0" y="0" width="${W}" height="${H}" fill="${SEA}"/>
    <polygon points="${pts(spain)}" fill="${SPAIN}"/>
    <polygon points="${pts(portugal)}" fill="${LAND}"/>
    <polyline points="${pts(RAIA)}" fill="none" stroke="${BORDER}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
}

// The card icon: two cities with a route between them, half claimed, and a train card.
export const icon = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <rect x="1" y="1" width="46" height="46" rx="8" fill="${LAND}"/>
  <path d="M1 30 Q14 26 18 47 H9 Q1 47 1 39z" fill="${SEA}"/>
  ${[0, 1, 2].map(i => `<g transform="translate(${12 + i * 9.5} ${12 + i * 6}) rotate(32)">${slot(8.5, 4.6, i < 2 ? "#d8433b" : "#3b7dd8", i < 2)}</g>`).join("")}
  <circle cx="7.5" cy="8.5" r="4" fill="#fff" stroke="#333" stroke-width="1.6"/><circle cx="40" cy="28" r="4" fill="#fff" stroke="#333" stroke-width="1.6"/>
  <g transform="translate(20 33) scale(.62)">${card("loco")}</g></svg>`;
