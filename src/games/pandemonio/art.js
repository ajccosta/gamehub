// Pandemónio's pictures: flat shapes on a 10×10 grid, one per thing. The card icon, the board, the
// hands, the buttons and the tracks all draw from PICS, so a cube or a station looks the same
// everywhere; a new piece is one entry here. The map itself is projected from map.js.
import { CITIES, EDGES, COAST, BORDER } from "./map.js";

// The four diseases' colours, by disease index (rules.js DISEASES).
export const HUES = ["#3a6fd8", "#e8b020", "#d6453a", "#8a4fbf"];
export const SEA = "#cfe2ee", LAND = "#f3ecd9", ROAD = "#c9b98f", INK = "#3a3428";

// Each picture: (colour) -> SVG markup on a 10×10 grid.
export const PICS = {
  // A disease cube: a square with a lighter top edge.
  cube: c => `<rect x="1.5" y="1.5" width="7" height="7" rx="1" fill="${c}" stroke="#0004" stroke-width=".5"/><rect x="2.5" y="2.4" width="5" height="1.2" rx=".5" fill="#fff" fill-opacity=".45"/>`,
  // A research station: a white house with a red cross.
  station: () => `<path d="M1.5 5 5 1.6 8.5 5V8.8H1.5z" fill="#fff" stroke="${INK}" stroke-width=".7" stroke-linejoin="round"/><path d="M5 4.4v3.4M3.3 6.1h3.4" stroke="#d6453a" stroke-width="1.1"/>`,
  // A player's pawn, in the player's colour.
  pawn: c => `<circle cx="5" cy="2.8" r="1.8" fill="${c}" stroke="#0006" stroke-width=".5"/><path d="M3.6 4.6h2.8L8 9H2z" fill="${c}" stroke="#0006" stroke-width=".5" stroke-linejoin="round"/>`,
  // A cure: a stoppered vial of the disease's colour.
  cure: c => `<path d="M3.6 1.4h2.8M4 1.4v5.8a1 1 0 0 0 2 0V1.4" fill="none" stroke="${INK}" stroke-width=".7" stroke-linejoin="round"/><path d="M4.2 4.2h1.6v3a.8.8 0 0 1-1.6 0z" fill="${c}"/>`,
  // Not yet cured: the vial empty.
  nocure: () => `<path d="M3.6 1.4h2.8M4 1.4v5.8a1 1 0 0 0 2 0V1.4" fill="none" stroke="#0005" stroke-width=".7" stroke-linejoin="round"/>`,
  // Eradicated: the vial with a check.
  gone: c => `<path d="M3.6 1.4h2.8M4 1.4v5.8a1 1 0 0 0 2 0V1.4" fill="${c}" stroke="${INK}" stroke-width=".7" stroke-linejoin="round"/><path d="M6.4 7.4 7.4 8.4 9.2 6" fill="none" stroke="#2a8a4a" stroke-width=".9" stroke-linecap="round"/>`,
  // A city card: a card with its disease's colour band.
  card: c => `<rect x="2" y="1" width="6" height="8" rx="1" fill="#fff" stroke="${INK}" stroke-width=".6"/><rect x="2.3" y="1.3" width="5.4" height="2.6" rx=".6" fill="${c}"/>`,
  // An epidemic card: green with a burst.
  epidemic: () => `<rect x="2" y="1" width="6" height="8" rx="1" fill="#3f8a3a" stroke="${INK}" stroke-width=".6"/><path d="M5 2.6 5.6 4.4 7.3 4 6.1 5.3 7 6.9 5.3 6.4 5 8 4.4 6.4 2.8 6.9 3.8 5.3 2.7 4 4.4 4.4z" fill="#fff"/>`,
  // An outbreak: a jagged burst.
  outbreak: c => `<path d="M5 .8 6.1 3.4 9 2.6 7.2 5 9 7.4 6.1 6.6 5 9.2 3.9 6.6 1 7.4 2.8 5 1 2.6 3.9 3.4z" fill="${c || "#d6453a"}" stroke="#0005" stroke-width=".4" stroke-linejoin="round"/>`,
  // The infection rate: a droplet.
  rate: () => `<path d="M5 1.2C6.6 3.6 7.8 5 7.8 6.4a2.8 2.8 0 0 1-5.6 0C2.2 5 3.4 3.6 5 1.2z" fill="#3f8a3a"/>`,
};

// A picture as a small inline SVG (for buttons, hands and tracks).
export const pic = (key, c, cls = "pd-ico") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${PICS[key](c)}</svg>`;
// The same picture placed on the board: size s centred on (x, y).
export const place = (key, c, x, y, s) => `<g transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 10})">${PICS[key](c)}</g>`;

// The board's projection: longitude and latitude to board units (a degree of latitude is longer).
export const K = 10;
const LON0 = -9.9, LAT0 = 44.1;
export const xy = ([lon, lat]) => [+((lon - LON0) * K).toFixed(2), +((LAT0 - lat) * K * 1.3).toFixed(2)];
export const W = +((3.6 - LON0) * K).toFixed(1), H = +((LAT0 - 35.7) * K * 1.3).toFixed(1);
export const SPOTS = CITIES.map(c => xy([c[1], c[2]]));

// The land, the border and the roads: the board's still background.
export function land() {
  const pts = a => a.map(p => xy(p).join(",")).join(" ");
  return `<rect x="0" y="0" width="${W}" height="${H}" fill="${SEA}"/>
    <polygon points="${pts(COAST)}" fill="${LAND}" stroke="#a9bccb" stroke-width="1" stroke-linejoin="round"/>
    <polyline points="${pts(BORDER)}" fill="none" stroke="#c8bb9a" stroke-width=".8" stroke-dasharray="2 1.5"/>
    <g stroke="${ROAD}" stroke-width="1.1" stroke-linecap="round">${EDGES.map(([a, b]) => `<line x1="${SPOTS[a][0]}" y1="${SPOTS[a][1]}" x2="${SPOTS[b][0]}" y2="${SPOTS[b][1]}"/>`).join("")}</g>`;
}

// The card icon: the map, a few cities with cubes, the station in Madrid and two pawns.
const ICON_CUBES = [["Porto", 0, 2], ["Sevilla", 1, 3], ["Lisboa", 2, 1], ["Barcelona", 3, 2], ["Oviedo", 0, 1], ["Murcia", 1, 1]];
const spot = n => SPOTS[CITIES.findIndex(c => c[0] === n)];
export const icon = `<svg viewBox="4 4 ${W - 8} ${H - 8}" aria-hidden="true">${land()}
  <g>${CITIES.map((c, i) => `<circle cx="${SPOTS[i][0]}" cy="${SPOTS[i][1]}" r="2.2" fill="${HUES[c[3]]}"/>`).join("")}</g>
  ${ICON_CUBES.map(([n, d, k]) => { const [x, y] = spot(n); return [...Array(k)].map((_, j) => place("cube", HUES[d], x - 4 + j * 6, y - 7, 9)).join(""); }).join("")}
  ${place("station", null, spot("Madrid")[0], spot("Madrid")[1] - 7, 14)}
  ${place("pawn", "#e8473f", spot("Madrid")[0] + 9, spot("Madrid")[1] + 2, 13)}
  ${place("pawn", "#24a865", spot("Coimbra")[0] + 8, spot("Coimbra")[1] + 1, 13)}</svg>`;
