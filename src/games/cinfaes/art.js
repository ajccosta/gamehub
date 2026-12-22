// Cinfães's pictures, flat and simple, each on a 10×10 grid. The card icon, the dice, the score sheet
// and the rules all draw from SHAPES. The dice are the hub's dice, drawn by Cantanhede's art. A box's
// picture is named in its entry in rules.js BOXES (`pic`).
import { SHAPES as HUB } from "../cantanhede/art.js";

const INKS = { a: "#2f8a8a", b: "#e08a2e", ".": "#c3cad6" };   // dice that match, the other set, the rest
const SPOTS = [[3.6, .6], [.6, 3.6], [6.6, 3.6], [1.8, 6.8], [5.4, 6.8]];

export const SHAPES = {
  die: HUB.die,
  // Five dice as plain tiles, coloured by which ones match: "aaabb" is a full house.
  tiles: s => [...s].map((c, i) => `<rect x="${SPOTS[i][0]}" y="${SPOTS[i][1]}" width="2.8" height="2.8" rx=".7" fill="${INKS[c]}"/>`).join(""),
  // Steps going up, the first n of five coloured: a straight.
  stairs: n => Array.from({ length: 5 }, (_, i) => { const h = 1.8 + 1.7 * i;
    return `<rect x="${(.5 + 1.84 * i).toFixed(2)}" y="${(9.4 - h).toFixed(1)}" width="1.6" height="${h.toFixed(1)}" rx=".4" fill="${INKS[i < n ? "a" : "."]}"/>`; }).join(""),
  // Any dice at all: a die with a question mark.
  any: () => `${HUB.die(null)}<path d="M3.5 3.7a1.5 1.5 0 1 1 2.2 1.4q-.7.4-.7 1.1" fill="none" stroke="#2b2b2b" stroke-width=".9" stroke-linecap="round"/><circle cx="5" cy="7.6" r=".6" fill="#2b2b2b"/>`,
  // The padlock on a kept die.
  lock: color => `<path d="M3.2 5V3.4a1.8 1.8 0 0 1 3.6 0V5" fill="none" stroke="${color}" stroke-width="1.1"/><rect x="2" y="4.6" width="6" height="4.6" rx="1" fill="${color}"/>`,
};

// A shape as a picture: <svg> of the 10×10 grid.
export const pic = (inner, cls = "cf-ico") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${inner}</svg>`;
export const die = (v, ring) => pic(SHAPES.die(v, ring));
export const boxPic = box => pic(SHAPES[box.pic[0]](box.pic[1]));

// The card icon: a score sheet with three of its boxes, and a five in front.
const row = (y, shape) => `<g transform="translate(5.5 ${y}) scale(.6)">${shape}</g><rect x="14" y="${y + 1.8}" width="8" height="2.4" rx="1.2" fill="#c3cad6"/>`;
export const ICON = `<svg viewBox="0 0 32 32" aria-hidden="true">
  <rect x="3" y="2" width="22" height="27" rx="3" fill="#fff" stroke="#3a3a3a" stroke-width="1"/>
  ${row(4.5, SHAPES.tiles("aaaaa"))}${row(12.5, SHAPES.tiles("aaabb"))}${row(20.5, SHAPES.stairs(5))}
  <g transform="translate(16 16) scale(1.5)">${SHAPES.die(5)}</g></svg>`;
