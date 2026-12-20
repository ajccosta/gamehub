// Mini Golf's pictures, flat shapes in course units on the soccer pitch's felt green, used by the card
// icon and the course alike. Pieces are drawn round (0, 0): place them with a transform.
import { W, H, HOLES } from "./holes.js";
import { CUP, WALL } from "./course.js";
import { COLORS as PITCH } from "../soccer/art.js";

export const COLORS = {
  felt: PITCH.grass, stripe: PITCH.stripe, rough: "#2b6a3a", wall: "#c99a5b", block: "#a97a42",
  sand: "#e8d49a", water: "#3f8fd2", ripple: "#8cc4ef", slope: "#5aad6a", cup: "#18201b", pin: "#f4f7f2",
  flag: "#e8473f", tee: "#6fbf7d", bar: "#e07a3a", ball: "#f7f7f2", aim: "#f4f7f2",
  computer: ["#8a8f98", "#2f3540", "#6b5a4e", "#4e6b62", "#5e5a7a"],
};

const pts = p => p.map(([x, y]) => `${x},${y}`).join(" ");
const rect = ([x, y, w, h], fill, r = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const sw = WALL * 2;

// A slope: a lighter patch with chevrons pointing downhill.
function slope([x, y, w, h, ax, ay]) {
  const l = Math.hypot(ax, ay), ux = ax / l, uy = ay / l, a = Math.atan2(uy, ux) * 180 / Math.PI;
  const marks = [];
  for (let i = 1; i < 4; i++) for (let j = 1; j < 3; j++) {
    marks.push(`<path d="M-2.5 -3 L1.5 0 L-2.5 3" transform="translate(${x + w * i / 4} ${y + h * j / 3}) rotate(${a})"/>`);
  }
  return `${rect([x, y, w, h], COLORS.slope, 2)}<g fill="none" stroke="${COLORS.felt}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${marks.join("")}</g>`;
}

// The flag in the cup.
export const cup = () => `<circle r="${CUP}" fill="${COLORS.cup}"/><line x1="0" y1="0" x2="0" y2="-14" stroke="${COLORS.pin}" stroke-width=".9"/><path d="M0 -14 L8 -11.5 L0 -9 Z" fill="${COLORS.flag}"/>`;

// A ball: white, its middle in the player's colour.
export const ball = (r, color) => `<circle r="${r}" fill="${COLORS.ball}"/><circle r="${r * .5}" fill="${color || COLORS.cup}"/>`;

// A moving bar, from (0, 0) to (dx, dy).
export const bar = (dx, dy) => `<line x1="0" y1="0" x2="${dx}" y2="${dy}" stroke="${COLORS.bar}" stroke-width="${sw}" stroke-linecap="round"/>`;

// Hole h, everything that stays put: the rough round it, the felt, its hazards, the walls and the tee
// (the cup and the bars are drawn on top by whoever shows it).
export function hole(h) {
  const o = HOLES[h], c = COLORS, id = `mg-felt-${h}`;
  const stripes = Array.from({ length: 10 }, (_, i) => i % 2 ? `<rect x="0" y="${i * H / 10}" width="${W}" height="${H / 10}" fill="${c.stripe}"/>` : "").join("");
  const water = (o.water || []).map(r => `${rect(r, c.water)}<path d="M${r[0] + 4} ${r[1] + r[3] / 2} q3 -2 6 0 t6 0" fill="none" stroke="${c.ripple}" stroke-width="1" stroke-linecap="round"/>`).join("");
  const line = p => `<polyline points="${pts(p)}" fill="none" stroke="${c.wall}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<rect x="-6" y="-6" width="${W + 12}" height="${H + 12}" rx="5" fill="${c.rough}"/>
    <clipPath id="${id}"><polygon points="${pts(o.walls)}"/></clipPath>
    <polygon points="${pts(o.walls)}" fill="${c.felt}"/><g clip-path="url(#${id})">${stripes}</g>
    ${(o.slopes || []).map(slope).join("")}${(o.sand || []).map(r => rect(r, c.sand, 5)).join("")}${water}
    <rect x="${o.tee[0] - 6}" y="${o.tee[1] - 3.5}" width="12" height="7" rx="1.5" fill="${c.tee}"/>
    <polygon points="${pts(o.walls)}" fill="none" stroke="${c.wall}" stroke-width="${sw}" stroke-linejoin="round"/>
    ${(o.blocks || []).map(b => `<polygon points="${pts(b)}" fill="${c.block}" stroke="${c.wall}" stroke-width="${sw}" stroke-linejoin="round"/>`).join("")}
    ${(o.baffles || []).map(line).join("")}`;
}

const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
// The card: the dogleg, a ball on the tee with its aim, and the flag.
const ICON = 1, [tx, ty] = HOLES[ICON].tee, [fx, fy] = HOLES[ICON].cup;
export const icon = `<svg viewBox="-8 -8 ${W + 16} ${H + 16}" aria-hidden="true">${hole(ICON)}${at(fx, fy, cup())}
  <line x1="${tx}" y1="${ty - 6}" x2="${tx}" y2="${ty - 52}" stroke="${COLORS.aim}" stroke-width="3" stroke-dasharray="5 4"/>
  ${at(tx, ty, ball(5, "#e8473f"))}</svg>`;
