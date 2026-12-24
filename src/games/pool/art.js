// Pool's pictures, flat shapes in the table's own units (centimetres), used by the card icon, the table
// and the panels alike. Balls are drawn round (0, 0): place them with a transform. BALLS holds each
// variant's balls by id, so a new ball or game is one entry here.
import { geometry } from "./physics.js";

export const COLORS = { cloth: "#2f8a57", cushion: "#3a9d66", cushionEdge: "#1f6a43", rail: "#6b4226", railEdge: "#4f2f1b", pocket: "#111",
  spot: "#e8efe9", cue: "#f7f4ea", dots: "#b5ab8f", stick: "#d9b98a", butt: "#3b2a1e", wrap: "#8c2f2a", ferrule: "#f7f4ea", tip: "#4f86b8", line: "#ffffff", mark: "#d63a2f" };

const POOL = { 1: "#f2c12e", 2: "#2659b8", 3: "#d63a2f", 4: "#6b3fa0", 5: "#f07a26", 6: "#2e8b4f", 7: "#8c2f2a", 8: "#1b1b1b" };
const SNOOKER = { 16: "#f2c12e", 17: "#1f8a4c", 18: "#7a4a25", 19: "#2a5bc0", 20: "#f08aa8", 21: "#1b1b1b" };

// Each ball: {fill, stripe?, label?, dots?}.
const WHITE = { fill: COLORS.cue, dots: COLORS.dots };
const pool = Object.fromEntries([...Array(16).keys()].map(id => [id, id === 0 ? WHITE
  : id <= 8 ? { fill: POOL[id], label: id } : { fill: COLORS.cue, stripe: POOL[id - 8], label: id }]));
export const BALLS = {
  eight: pool,
  nine: pool,
  snooker: Object.fromEntries([...Array(22).keys()].map(id => [id, id === 0 ? WHITE : { fill: id <= 15 ? "#c8202a" : SNOOKER[id] }])),
};

// ---- Balls ------------------------------------------------------------------------------------------
//
// How a ball is turned: three unit vectors [right, down, out], the way its number reads and the way it
// faces, with z pointing at you.
export const UPRIGHT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const f = v => Math.round(v * 1000) / 1000;
const minus = v => [-v[0], -v[1], -v[2]];

// The part you can see of a round patch on a ball of radius r: all of it within `h` (a cosine) of the
// direction `a`. Whole, it's an ellipse; over the edge, the edge closes it.
function patch(a, h, r, fill) {
  const s = Math.sqrt(a[0] * a[0] + a[1] * a[1]), wide = Math.sqrt(1 - h * h) * r, thin = f(wide * Math.abs(a[2]));
  const turn = f(Math.atan2(a[1], a[0]) * 180 / Math.PI + 90);
  if (s <= h) return a[2] <= 0 ? "" : `<ellipse rx="${f(wide)}" ry="${thin}" transform="translate(${f(a[0] * h * r)} ${f(a[1] * h * r)}) rotate(${turn})" fill="${fill}"/>`;
  const c = h / s, k = Math.sqrt(1 - c * c), ux = a[0] / s, uy = a[1] / s;
  const p = side => `${f((ux * c - uy * k * side) * r)} ${f((uy * c + ux * k * side) * r)}`;
  return `<path d="M${p(-1)}A${r} ${r} 0 0 1 ${p(1)}A${f(wide)} ${thin} ${turn} ${a[2] > 0 ? "1 1" : "0 0"} ${p(-1)}Z" fill="${fill}"/>`;
}

const LABEL = .46, BAND = .56, DOT = .17;           // of the radius: the number's disc, half a stripe, the white's dots
const edge = part => Math.sqrt(1 - part * part);

// What is painted on a ball, turned as `m` says: a stripe is what two white caps leave, the number is on
// both sides, and the white has six dots, so you can see it spin.
export function paint(variant, id, r, m = UPRIGHT) {
  const b = BALLS[variant][id], [right, down, out] = m;
  let s = `<circle r="${r}" fill="${b.stripe || b.fill}"/>`;
  if (b.stripe) s += patch(down, BAND, r, b.fill) + patch(minus(down), BAND, r, b.fill);
  if (b.dots) for (const a of m) s += patch(a, edge(DOT), r, b.dots) + patch(minus(a), edge(DOT), r, b.dots);
  if (b.label) for (const [x, n] of [[right, out], [minus(right), minus(out)]]) {
    s += patch(n, edge(LABEL), r, "#fff");
    if (n[2] > .3) s += `<text transform="matrix(${f(x[0])} ${f(x[1])} ${f(down[0])} ${f(down[1])} ${f(n[0] * .89 * r)} ${f(n[1] * .89 * r)})" y="${f(r * .2)}" font-size="${f(r * .56)}" text-anchor="middle" font-weight="700" fill="#222">${b.label}</text>`;
  }
  return s;
}
// The light on it, which stays put as it rolls.
export const shine = r => `<circle r="${r}" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="${f(r * .08)}"/><circle cx="${f(-r * .38)}" cy="${f(-r * .42)}" r="${f(r * .17)}" fill="#fff" fill-opacity=".6"/>`;
export const ball = (variant, id, r) => paint(variant, id, r) + shine(r);

// ---- The table --------------------------------------------------------------------------------------

// Wooden rails with their diamonds, the pockets, the cushions where the physics has them, and the
// markings (snooker's baulk line and D, pool's head string and foot spot).
export function table(t, variant) {
  const c = COLORS, rail = t.rail, { L, W } = t, geo = geometry(t), deep = 1.55 * (t.hole || t.R);
  const holes = geo.pockets.map(p => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.r)}" fill="${c.pocket}" stroke="${c.railEdge}" stroke-width="${f(rail * .12)}"/>`).join("");
  // A cushion: its nose, and at each end the jaw that starts there, carried on to the cushion's back.
  const jaw = (x, y) => geo.segs.find(s => s.jaw && s.ax === x && s.ay === y);
  const cushions = geo.segs.filter(s => !s.jaw).map(s => {
    const back = (x, y) => { const j = jaw(x, y), k = deep / -(j.ex * s.nx + j.ey * s.ny); return `${f(x + j.ex * k)} ${f(y + j.ey * k)}`; };
    return `<path d="M${s.ax} ${s.ay}L${s.bx} ${s.by}L${back(s.bx, s.by)}L${back(s.ax, s.ay)}Z" fill="${c.cushion}"/>
      <path d="M${s.ax} ${s.ay}L${s.bx} ${s.by}" stroke="${c.cushionEdge}" stroke-width="${f(rail * .06)}"/>`;
  }).join("");
  const o = (deep + rail) / 2, sights = [];
  for (let i = 1; i < 8; i++) if (i !== 4) sights.push([L * i / 8, -o], [L * i / 8, W + o]);
  for (let i = 1; i < 4; i++) sights.push([-o, W * i / 4], [L + o, W * i / 4]);
  const marks = variant === "snooker"
    ? `<path d="M73.7 0V${W}M73.7 ${W / 2 - 29.2}A29.2 29.2 0 0 0 73.7 ${W / 2 + 29.2}" fill="none" stroke="${c.line}" stroke-opacity=".5" stroke-width=".5"/>`
    : `<path d="M${L / 4} 0V${W}" stroke="${c.line}" stroke-opacity=".25" stroke-width=".5"/><circle cx="${L * .75}" cy="${W / 2}" r=".9" fill="${c.spot}" fill-opacity=".6"/>`;
  return `<rect x="${-rail}" y="${-rail}" width="${L + 2 * rail}" height="${W + 2 * rail}" rx="${rail * .7}" fill="${c.rail}"/>
    ${sights.map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rail * .07)}" fill="${c.spot}"/>`).join("")}
    <rect x="${-deep}" y="${-deep}" width="${L + 2 * deep}" height="${W + 2 * deep}" fill="${c.cloth}"/>${marks}${holes}${cushions}`;
}

// The cue's parts from tip to butt: from `a` to `b` behind the tip, `ra` and `rb` thick (half), for a cue
// `len` long and `w` thick at the butt.
export function stickParts(len, w) {
  const c = COLORS, half = x => (.45 + .55 * x / len) * w / 2;
  return [[0, w * .35, c.tip], [w * .35, w * 1.3, c.ferrule], [w * 1.3, len * .68, c.stick], [len * .68, len * .71, c.ferrule], [len * .71, len * .8, c.butt], [len * .8, len * .94, c.wrap], [len * .94, len, c.butt]]
    .map(([a, b, fill]) => ({ a, b, ra: half(a), rb: half(b), fill }));
}
// That cue from above, tip at (0, 0), lying along -x (so rotate it to point where the shot goes).
export const stick = (len, w) => stickParts(len, w).map(({ a, b, ra, rb, fill }) => `<path d="M${f(-a)} ${f(-ra)}L${f(-b)} ${f(-rb)}V${f(rb)}L${f(-a)} ${f(ra)}Z" fill="${fill}"/>`).join("");

// The card icon: a short table, close up, with a racked triangle and the white.
const T = { L: 150, W: 84, R: 8, hole: 3.3, corner: 10, middle: 7.5, rail: 11 };
const at = (x, y, svg) => `<g transform="translate(${f(x)} ${f(y)})">${svg}</g>`;
const RACK = [[1], [9, 2], [3, 8, 10]];
export const icon = `<svg viewBox="${-T.rail} ${-T.rail} ${T.L + 2 * T.rail} ${T.W + 2 * T.rail}" aria-hidden="true">${table(T, "eight")}
  ${RACK.flatMap((row, r) => row.map((id, j) => at(92 + r * 14, T.W / 2 + (j - (row.length - 1) / 2) * 16.2, ball("eight", id, T.R)))).join("")}
  ${at(36, T.W / 2, ball("eight", 0, T.R))}</svg>`;
