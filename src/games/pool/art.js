// Pool's pictures, flat shapes in the table's own units (centimetres), used by the card icon and the
// table alike. Balls are drawn round (0, 0): place them with a transform. BALLS holds each variant's
// balls by id, so a new ball or game is one entry here.
import { pockets } from "./physics.js";

export const COLORS = { cloth: "#2f8a57", clothDark: "#27764a", rail: "#6b4226", railEdge: "#4f2f1b", pocket: "#111",
  spot: "#e8efe9", cue: "#f7f4ea", stick: "#d9b98a", butt: "#3b2a1e", line: "#ffffff" };

const POOL = { 1: "#f2c12e", 2: "#2659b8", 3: "#d63a2f", 4: "#6b3fa0", 5: "#f07a26", 6: "#2e8b4f", 7: "#8c2f2a", 8: "#1b1b1b" };
const SNOOKER = { 16: "#f2c12e", 17: "#1f8a4c", 18: "#7a4a25", 19: "#2a5bc0", 20: "#f08aa8", 21: "#1b1b1b" };

// Each ball: {fill, stripe?, label?}.
const pool = Object.fromEntries([...Array(16).keys()].map(id => [id, id === 0 ? { fill: COLORS.cue }
  : id <= 8 ? { fill: POOL[id], label: id } : { fill: COLORS.cue, stripe: POOL[id - 8], label: id }]));
export const BALLS = {
  eight: pool,
  nine: pool,
  snooker: Object.fromEntries([...Array(22).keys()].map(id => [id, { fill: id === 0 ? COLORS.cue : id <= 15 ? "#c8202a" : SNOOKER[id] }])),
};

// A ball of radius r: a disc, a band for a stripe, a number on a small white disc, and a highlight.
export function ball(variant, id, r) {
  const b = BALLS[variant][id], h = r * .55, a = Math.sqrt(r * r - h * h);
  const stripe = b.stripe ? `<path d="M${a} ${-h} L${-a} ${-h} A${r} ${r} 0 0 0 ${-a} ${h} L${a} ${h} A${r} ${r} 0 0 0 ${a} ${-h} Z" fill="${b.stripe}"/>` : "";
  const label = b.label ? `<circle r="${r * .45}" fill="#fff"/><text y="${r * .17}" font-size="${r * .5}" text-anchor="middle" font-weight="700" fill="#222">${b.label}</text>` : "";
  return `<circle r="${r}" fill="${b.fill}" stroke="#000" stroke-opacity=".25" stroke-width="${r * .08}"/>${stripe}${label}<circle cx="${-r * .35}" cy="${-r * .4}" r="${r * .18}" fill="#fff" fill-opacity=".55"/>`;
}

// The table: wooden rails round the cloth, six pockets, and the markings (snooker's baulk line and D,
// pool's head string and foot spot).
export function table(t, variant) {
  const c = COLORS, rail = t.rail, pk = pockets(t);
  const holes = pk.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="${(i < 4 ? t.corner : t.middle) * .8}" fill="${c.pocket}"/>`).join("");
  const marks = variant === "snooker"
    ? `<line x1="73.7" y1="0" x2="73.7" y2="${t.W}" stroke="${c.line}" stroke-opacity=".5" stroke-width=".5"/>
       <path d="M73.7 ${t.W / 2 - 29.2} A29.2 29.2 0 0 0 73.7 ${t.W / 2 + 29.2}" fill="none" stroke="${c.line}" stroke-opacity=".5" stroke-width=".5"/>`
    : `<line x1="${t.L / 4}" y1="0" x2="${t.L / 4}" y2="${t.W}" stroke="${c.line}" stroke-opacity=".3" stroke-width=".5"/>
       <circle cx="${t.L * .75}" cy="${t.W / 2}" r=".9" fill="${c.spot}" fill-opacity=".6"/>`;
  return `<rect x="${-rail}" y="${-rail}" width="${t.L + 2 * rail}" height="${t.W + 2 * rail}" rx="${rail * .6}" fill="${c.rail}"/>
    <rect x="${-rail * .25}" y="${-rail * .25}" width="${t.L + rail * .5}" height="${t.W + rail * .5}" fill="${c.clothDark}"/>
    <rect x="0" y="0" width="${t.L}" height="${t.W}" fill="${c.cloth}"/>${marks}${holes}`;
}

// The cue, tip at (0, 0), lying along -x (so rotate it to point where the shot goes).
export const stick = (len, w) => `<rect x="${-len}" y="${-w / 2}" width="${len}" height="${w}" rx="${w / 2}" fill="${COLORS.stick}"/>
  <rect x="${-len}" y="${-w * .6}" width="${len * .35}" height="${w * 1.2}" rx="${w / 2}" fill="${COLORS.butt}"/>
  <rect x="${-w * 1.2}" y="${-w / 2}" width="${w * 1.2}" height="${w}" fill="#cfe3ef"/>`;

// The card icon: a short table, close up, with a racked triangle and the white.
const T = { L: 150, W: 84, R: 8, corner: 9, middle: 8, rail: 9 };
const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
const RACK = [[1], [9, 2], [3, 8, 10]];
export const icon = `<svg viewBox="${-T.rail} ${-T.rail} ${T.L + 2 * T.rail} ${T.W + 2 * T.rail}" aria-hidden="true">${table(T, "eight")}
  ${RACK.flatMap((row, r) => row.map((id, j) => at(92 + r * 14, T.W / 2 + (j - (row.length - 1) / 2) * 16.2, ball("eight", id, T.R)))).join("")}
  ${at(36, T.W / 2, ball("eight", 0, T.R))}</svg>`;
