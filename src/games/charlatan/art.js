// Charlatan's resource pictures: the same simple faces as the dice on its card, each drawn on a
// 10×10 grid over its resource colour. The card icon, the dice, the hexes, the hand and the cost
// legend all draw from FACES, so a resource looks the same everywhere.
import { RES_INFO } from "./rules.js";

export const FACES = {
  grain: `<path d="M5 9.2V3" stroke="#9a7417" stroke-width=".6" stroke-linecap="round"/>
    <g fill="#9a7417"><ellipse cx="5" cy="2" rx=".6" ry="1.1"/>${[3.6, 5.3, 7].map(y => `<ellipse cx="4.1" cy="${y}" rx=".6" ry="1.1" transform="rotate(-35 4.1 ${y})"/><ellipse cx="5.9" cy="${y}" rx=".6" ry="1.1" transform="rotate(35 5.9 ${y})"/>`).join("")}</g>`,
  ore: `<path d="M1.2 8.5 4.3 2.5 6 5.3 7.2 3.8 9 8.5z" fill="#5d6475"/><path d="M3.4 4.2 4.3 2.5 5.2 4.1 4.3 4.7z" fill="#fff"/>`,
  lumber: `<path d="M5 1.5 8.2 7H1.8z" fill="#22603a"/><rect x="4.4" y="7" width="1.2" height="1.8" fill="#6d4a2a"/>`,
  wool: `<g fill="#fff">${[[3.4, 4.4], [5, 3.8], [6.6, 4.4], [3.4, 6], [5, 6.4], [6.6, 6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5"/>`).join("")}</g>
    <ellipse cx="8.2" cy="4.6" rx="1" ry="1.2" fill="#3c4a2c"/><path d="M3.6 7.6v1.3M6.2 7.6v1.3" stroke="#3c4a2c" stroke-width=".7" stroke-linecap="round"/>`,
  brick: `<g fill="#8f3d1f"><rect x="1" y="2" width="3.8" height="1.8" rx=".2"/><rect x="5.2" y="2" width="3.8" height="1.8" rx=".2"/>
    <rect x="1" y="4.2" width="1.7" height="1.8" rx=".2"/><rect x="3.1" y="4.2" width="3.8" height="1.8" rx=".2"/><rect x="7.3" y="4.2" width="1.7" height="1.8" rx=".2"/>
    <rect x="1" y="6.4" width="3.8" height="1.8" rx=".2"/><rect x="5.2" y="6.4" width="3.8" height="1.8" rx=".2"/></g>`,
  gold: `<circle cx="5" cy="5" r="3.4" fill="#fbe08a" stroke="#a87808" stroke-width=".6"/>
    <circle cx="5" cy="5" r="2.2" fill="none" stroke="#a87808" stroke-width=".4"/><path d="M4.4 3.8h1.2v2.4H4.4z" fill="#a87808"/>`,
  // A knight that stands in for any resource: a four-point star.
  any: `<path d="M5 1.2 6 4 8.8 5 6 6 5 8.8 4 6 1.2 5 4 4z" fill="#fff" stroke="#9a7417" stroke-width=".4" stroke-linejoin="round"/>`,
};

// A face as a picture: on a small tile of its colour, like a die (the "any" star on lavender),
// or bare where the colour is already behind it (a die, a hex).
export function face(res, { tile = true, cls = "res-ico" } = {}) {
  const key = res || "any";
  const bg = tile ? `<rect width="10" height="10" rx="2" fill="${res ? RES_INFO[res].color : "#b9a2d8"}"/>` : "";
  return `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${bg}${FACES[key]}</svg>`;
}
