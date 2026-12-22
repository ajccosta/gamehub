// Pandemónio's map: the Iberian peninsula, 36 cities in four regions of nine, one disease each. A city
// is [name, longitude, latitude, disease] (a few nudged apart to leave room on the board); the board
// projects them, so a new city is one row here and one or two roads below. Roads join cities by
// name; every city has at least two.
import { scope } from "../../i18n.js";

const { msg } = scope("pandemonio");

export const CITIES = [
  // 0 blue: the Atlantic north-west
  ["A Coruña", -8.30, 43.42, 0], ["Santiago", -8.54, 42.88, 0], ["Lugo", -7.56, 43.01, 0],
  ["Oviedo", -5.85, 43.36, 0], ["Vigo", -8.72, 42.24, 0], ["Ourense", -7.86, 42.34, 0],
  ["Braga", -8.22, 41.66, 0], ["Porto", -8.61, 41.15, 0], ["Bragança", -6.76, 41.81, 0],
  // 1 yellow: the south
  ["Badajoz", -6.97, 38.88, 1], ["Huelva", -6.95, 37.26, 1], ["Sevilla", -5.98, 37.39, 1],
  ["Cádiz", -6.29, 36.53, 1], ["Córdoba", -4.78, 37.89, 1], ["Málaga", -4.42, 36.72, 1],
  ["Granada", -3.60, 37.18, 1], ["Almería", -2.46, 36.84, 1], ["Murcia", -1.13, 37.99, 1],
  // 2 red: Portugal's centre and south
  ["Aveiro", -8.65, 40.64, 2], ["Viseu", -7.91, 40.66, 2], ["Coimbra", -8.33, 40.10, 2],
  ["Leiria", -8.95, 39.58, 2], ["Lisboa", -9.14, 38.72, 2], ["Setúbal", -8.70, 38.22, 2],
  ["Évora", -7.91, 38.57, 2], ["Beja", -7.70, 37.85, 2], ["Faro", -7.93, 37.02, 2],
  // 3 purple: the plateau and the east
  ["León", -5.57, 42.60, 3], ["Bilbao", -2.93, 43.26, 3], ["Valladolid", -4.72, 41.65, 3],
  ["Salamanca", -5.66, 40.97, 3], ["Zaragoza", -0.88, 41.65, 3], ["Barcelona", 2.17, 41.39, 3],
  ["Madrid", -3.70, 40.42, 3], ["Toledo", -4.02, 39.86, 3], ["Valencia", -0.38, 39.47, 3],
];

// The names other languages spell their own way; NAMES is every city's name to show with tr.
const SPELT = [msg("A Coruña"), msg("Sevilla"), msg("Cádiz"), msg("Córdoba"), msg("Almería"), msg("Murcia"), msg("León"),
  msg("Bilbao"), msg("Zaragoza"), msg("Valencia")];
export const NAMES = CITIES.map(([name]) => SPELT.find(m => m.k === name) || name);

const ROADS = [
  "A Coruña-Santiago", "A Coruña-Lugo", "Santiago-Lugo", "Santiago-Vigo", "Santiago-Ourense", "Lugo-Ourense",
  "Lugo-Oviedo", "Vigo-Ourense", "Vigo-Braga", "Ourense-Bragança", "Braga-Porto", "Braga-Bragança",
  "Oviedo-León", "Oviedo-Bilbao", "Bragança-León", "Bragança-Salamanca", "Porto-Aveiro", "Porto-Viseu",
  "Aveiro-Viseu", "Aveiro-Coimbra", "Viseu-Coimbra", "Viseu-Salamanca", "Coimbra-Leiria", "Leiria-Lisboa",
  "Lisboa-Setúbal", "Lisboa-Évora", "Setúbal-Évora", "Évora-Beja", "Évora-Badajoz",
  "Beja-Faro", "Faro-Huelva", "Beja-Huelva", "Huelva-Sevilla", "Sevilla-Cádiz", "Sevilla-Córdoba",
  "Sevilla-Málaga", "Cádiz-Málaga", "Badajoz-Sevilla", "Badajoz-Toledo", "Badajoz-Salamanca", "Córdoba-Granada",
  "Córdoba-Toledo", "Málaga-Granada", "Granada-Almería", "Granada-Murcia", "Almería-Murcia", "Murcia-Valencia",
  "León-Valladolid", "Valladolid-Salamanca", "Valladolid-Madrid", "Valladolid-Bilbao", "Salamanca-Madrid",
  "Bilbao-Zaragoza", "Madrid-Toledo", "Madrid-Zaragoza", "Madrid-Valencia", "Zaragoza-Barcelona",
  "Barcelona-Valencia",
];

const idx = name => { const i = CITIES.findIndex(c => c[0] === name); if (i < 0) throw new Error("no city " + name); return i; };
export const EDGES = ROADS.map(r => r.split("-").map(idx));
export const NB = CITIES.map((_, i) => EDGES.flatMap(([a, b]) => a === i ? [b] : b === i ? [a] : []));
export const START = idx("Madrid");

// Roads between every two cities (breadth first), for the computer's sense of how far things are.
export const DIST = CITIES.map((_, s) => {
  const d = CITIES.map(() => 99), q = [s];
  d[s] = 0;
  while (q.length) { const c = q.shift(); for (const n of NB[c]) if (d[n] > d[c] + 1) { d[n] = d[c] + 1; q.push(n); } }
  return d;
});

// The coast and the border, [longitude, latitude], for the board's outline.
export const COAST = [[-9.3, 43.0], [-8.3, 43.6], [-7.0, 43.6], [-5.8, 43.6], [-4.0, 43.45], [-3.0, 43.4], [-1.8, 43.4],
  [-1.0, 43.05], [0.5, 42.7], [1.7, 42.5], [3.2, 42.4], [3.1, 41.9], [2.2, 41.35], [1.0, 41.05], [0.6, 40.6], [-0.1, 40.0],
  [-0.3, 39.4], [0.2, 38.75], [-0.5, 38.3], [-0.8, 37.6], [-1.7, 37.3], [-2.1, 36.75], [-3.0, 36.75], [-4.4, 36.7],
  [-5.0, 36.45], [-5.6, 36.0], [-6.1, 36.3], [-6.4, 36.8], [-7.0, 37.2], [-7.4, 37.17], [-8.0, 37.0], [-8.9, 37.0],
  [-8.8, 37.9], [-8.9, 38.5], [-9.5, 38.7], [-9.4, 39.4], [-8.9, 40.1], [-8.7, 41.0], [-8.9, 41.9], [-8.9, 42.4]];
export const BORDER = [[-8.87, 41.87], [-8.2, 42.1], [-7.4, 41.85], [-6.6, 41.95], [-6.2, 41.6], [-6.9, 41.0], [-6.8, 40.3],
  [-7.0, 39.6], [-7.3, 39.4], [-7.0, 38.9], [-7.2, 38.2], [-7.0, 38.0], [-7.5, 37.5], [-7.4, 37.17]];
