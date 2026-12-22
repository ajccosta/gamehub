// The map: Portugal and the Spanish towns along the border, drawn for this game (not the published
// board). Cities sit where they are on a real map (1° of latitude = 100 units, longitude squeezed to
// match), and a route's length in carriages follows the distance. A new city or route is one entry.
// A name other languages spell their own way is a msg; names are shown with tr.
import { scope } from "../../i18n.js";

const { msg } = scope("ribatejo");
const CITY_LIST = [
  ["vigo", "Vigo", 80, 36], ["ourense", "Ourense", 146, 26], ["viana", "Viana", 72, 91], ["braga", "Braga", 103, 105],
  ["chaves", "Chaves", 176, 86], ["braganca", "Bragança", 231, 79], ["zamora", "Zamora", 309, 110], ["porto", "Porto", 89, 145],
  ["vilareal", "Vila Real", 156, 130], ["salamanca", "Salamanca", 316, 163], ["aveiro", "Aveiro", 85, 196], ["viseu", "Viseu", 142, 194],
  ["guarda", "Guarda", 192, 206], ["rodrigo", "C. Rodrigo", 249, 200], ["coimbra", "Coimbra", 102, 239], ["leiria", "Leiria", 73, 286],
  ["castelo", "C. Branco", 175, 278], ["abrantes", "Abrantes", 120, 314], ["santarem", "Santarém", 82, 336], ["portalegre", "Portalegre", 179, 331],
  ["caceres", "Cáceres", 261, 313], ["lisboa", "Lisboa", 48, 388], ["setubal", "Setúbal", 67, 410], ["evora", "Évora", 142, 403],
  ["badajoz", "Badajoz", 215, 372], ["merida", "Mérida", 263, 368], ["sines", "Sines", 69, 464], ["beja", "Beja", 146, 458],
  ["mertola", "Mértola", 162, 496], ["lagos", "Lagos", 84, 548], ["faro", "Faro", 141, 556], ["huelva", "Huelva", 216, 534],
  ["sevilla", msg("Sevilla"), 291, 521],
];
export const CITIES = CITY_LIST.map(([id, name, x, y]) => ({ id, name, x, y }));
const C = Object.fromEntries(CITIES.map((c, i) => [c.id, i]));

// [from, to, colour ("grey" takes any one colour), second colour for a double route]
const ROUTE_LIST = [
  ["vigo", "ourense", "blue"], ["vigo", "viana", "grey"], ["ourense", "chaves", "red"], ["ourense", "zamora", "yellow"],
  ["viana", "braga", "grey"], ["viana", "porto", "white"], ["braga", "porto", "green", "orange"], ["braga", "chaves", "purple"],
  ["braga", "vilareal", "grey"], ["chaves", "vilareal", "black"], ["chaves", "braganca", "orange"], ["braganca", "zamora", "green"],
  ["braganca", "vilareal", "white"], ["porto", "vilareal", "red", "yellow"], ["porto", "aveiro", "blue", "black"], ["vilareal", "viseu", "orange"],
  ["zamora", "salamanca", "red"], ["aveiro", "viseu", "purple"], ["aveiro", "coimbra", "grey", "grey"], ["viseu", "guarda", "yellow"],
  ["viseu", "coimbra", "green"], ["guarda", "rodrigo", "black"], ["rodrigo", "salamanca", "white"], ["guarda", "castelo", "red"],
  ["coimbra", "castelo", "blue"], ["coimbra", "leiria", "orange", "white"], ["coimbra", "abrantes", "grey"], ["leiria", "santarem", "grey"],
  ["leiria", "abrantes", "purple"], ["leiria", "lisboa", "black"], ["santarem", "abrantes", "yellow"], ["lisboa", "santarem", "red", "green"],
  ["lisboa", "setubal", "grey", "grey"], ["lisboa", "evora", "white"], ["abrantes", "castelo", "green"], ["abrantes", "portalegre", "black"],
  ["castelo", "portalegre", "grey"], ["castelo", "caceres", "purple"], ["rodrigo", "caceres", "orange"], ["salamanca", "caceres", "blue"],
  ["portalegre", "badajoz", "white"], ["portalegre", "caceres", "yellow"], ["caceres", "merida", "red"], ["badajoz", "merida", "grey", "grey"],
  ["santarem", "evora", "blue"], ["evora", "badajoz", "orange", "purple"], ["evora", "portalegre", "red"], ["setubal", "evora", "yellow"],
  ["setubal", "sines", "green"], ["evora", "beja", "black", "blue"], ["sines", "beja", "orange"], ["sines", "lagos", "purple"],
  ["beja", "mertola", "grey"], ["mertola", "faro", "white"], ["lagos", "faro", "red", "blue"], ["faro", "huelva", "black"],
  ["mertola", "huelva", "green"], ["huelva", "sevilla", "yellow", "white"], ["merida", "sevilla", "black"], ["badajoz", "huelva", "purple"],
  ["beja", "badajoz", "grey"], ["mertola", "sevilla", "orange"],
];
// Each route: {a, b, len, color, twin} (twin: the other half of a double route, or -1).
export const ROUTES = [];
for (const [a, b, color, color2] of ROUTE_LIST) {
  const p = CITIES[C[a]], q = CITIES[C[b]], len = Math.max(1, Math.min(6, Math.round(Math.hypot(p.x - q.x, p.y - q.y) / 25)));
  const i = ROUTES.length;
  ROUTES.push({ a: C[a], b: C[b], len, color, twin: -1 });
  if (color2) { ROUTES.push({ a: C[a], b: C[b], len, color: color2, twin: i }); ROUTES[i].twin = i + 1; }
}

// Destination tickets, worth (about) the fewest carriages that join the two cities. LONG ones are
// dealt one to each player at the start, besides the ordinary ones.
const TICKET_LIST = [
  ["vigo", "lisboa"], ["porto", "faro"], ["braganca", "sevilla"], ["viana", "huelva"], ["ourense", "evora"], ["zamora", "lagos"],
  ["porto", "lisboa"], ["braga", "coimbra"], ["porto", "salamanca"], ["vigo", "guarda"], ["chaves", "castelo"], ["braganca", "viseu"],
  ["aveiro", "caceres"], ["coimbra", "evora"], ["viseu", "badajoz"], ["guarda", "merida"], ["leiria", "portalegre"], ["lisboa", "faro"],
  ["lisboa", "badajoz"], ["setubal", "lagos"], ["santarem", "beja"], ["evora", "huelva"], ["beja", "sevilla"], ["sines", "faro"],
  ["abrantes", "merida"], ["vilareal", "aveiro"], ["salamanca", "badajoz"], ["rodrigo", "coimbra"], ["castelo", "lisboa"], ["caceres", "sevilla"],
  ["viana", "vilareal"], ["porto", "guarda"], ["zamora", "porto"], ["leiria", "setubal"], ["portalegre", "faro"], ["mertola", "lisboa"],
];
const LONG = 6;   // the first six are the long ones

// Fewest carriages between two cities over every route.
function distance(from, to) {
  const d = CITIES.map(() => Infinity), done = CITIES.map(() => false);
  d[from] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || u === to) return d[to];
    done[u] = true;
    for (const r of ROUTES) if (r.a === u || r.b === u) { const v = r.a === u ? r.b : r.a; if (d[u] + r.len < d[v]) d[v] = d[u] + r.len; }
  }
}
export const TICKETS = TICKET_LIST.map(([a, b], i) => ({ a: C[a], b: C[b], value: distance(C[a], C[b]) + (i < LONG ? 2 : 0), long: i < LONG }));
