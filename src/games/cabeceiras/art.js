// Cabeceiras' pictures: flat shapes, one entry each, used by the card icon, the pitch, the scoreboard and
// the rules alike. Heads are in heads.js, on a skull of radius 10. A new power-up needs an entry in ICONS
// (a 20×20 tile round (0, 0)), a new kind of scenery one in BACKS.
import { HEADS, headSvg } from "./heads.js";
import { POWERS, powerOf } from "./powers.js";
import { GOAL, FEEL, W, GROUND, legDir } from "./rules.js";

export const TONES = { good: ["#dff2d8", "#3f9150"], bad: ["#fbdcd6", "#c8442f"], odd: ["#fff1c4", "#c98a1b"] };
const DARK = "#23282e", ICE = "#8fd0ee";

// The ball, radius 10.
export const BALL = `<circle r="10" fill="#fff"/><path d="M0 -4.2L4 -1.3L2.5 3.4L-2.5 3.4L-4 -1.3Z" fill="${DARK}"/><path d="M-3.4 -9.4L0 -7.6L3.4 -9.4A10 10 0 0 0 -3.4 -9.4ZM9.9 -1.6L7.4 1L8.2 5.7A10 10 0 0 0 9.9 -1.6ZM-9.9 -1.6L-7.4 1L-8.2 5.7A10 10 0 0 1 -9.9 -1.6ZM-3 9.5L0 7.6L3 9.5A10 10 0 0 1 -3 9.5Z" fill="${DARK}"/><circle r="9.5" fill="none" stroke="${DARK}" stroke-width="1"/>`;
// A boot in the player's colour, its ankle at (0, 0), the toe to the right; `plaster` wraps it up.
export const boot = (color, plaster) => plaster
  ? `<path d="M-6 -6H4V0Q12 0 13 7V9H-7Z" fill="#fff" stroke="${DARK}" stroke-width="1.4" stroke-linejoin="round"/><path d="M-6 -2H4M-7 3H10M-1 -6V9" stroke="#9a9488" stroke-width="1.2" fill="none"/>`
  : `<path d="M-6 -6H4V0Q12 0 13 6H-7Z" fill="${color}"/><path d="M-7 6H13V8.6H-7Z" fill="${DARK}"/><path d="M4 0L8 .6M3 3L7 3.4" stroke="#fff" stroke-width="1.3"/>`;
// What falls or walks onto the pitch: a bomb of radius 10 and a goat 30 wide, both round (0, 0).
export const BOMB = `<circle r="10" fill="#2f3338"/><circle cx="-3.4" cy="-3.4" r="2.4" fill="#596068"/><rect x="-3" y="-13" width="6" height="4" fill="#596068"/><path d="M0 -13Q2 -18 7 -17" fill="none" stroke="#8a5a2e" stroke-width="1.6"/><circle cx="7.4" cy="-17" r="2.4" fill="#f08a24"/>`;
export const GOAT = `<path d="M-13 -2L-16 -7L-11 -5Z" fill="#e9e2d2"/><rect x="-13" y="-6" width="20" height="13" rx="5" fill="#f4eee0"/><g fill="#d8cfbb"><rect x="-11" y="5" width="3" height="11"/><rect x="-6" y="5" width="3" height="11"/><rect x="0" y="5" width="3" height="11"/><rect x="4" y="5" width="3" height="11"/></g><path d="M5 -13Q3 -20 -2 -18Q1 -16 2 -12Z" fill="#8a7b69"/><path d="M2 -14H10L16 -8V-4H9L6 2H1Z" fill="#f4eee0"/><path d="M2 -12L-3 -9L3 -8Z" fill="#d8cfbb"/><path d="M11 -4H14L12 2Z" fill="#c9bda4"/><circle cx="8.6" cy="-9.6" r="1.4" fill="${DARK}"/>`;

const scale = (k, svg, x = 0, y = 0) => `<g transform="translate(${x} ${y}) scale(${k})">${svg}</g>`;
const up = (x, y, c, k = 1) => `<path d="M${x} ${y - 5 * k}L${x + 3.6 * k} ${y - .6 * k}H${x + 1.4 * k}V${y + 5 * k}H${x - 1.4 * k}V${y - .6 * k}H${x - 3.6 * k}Z" fill="${c}"/>`;
const down = (x, y, c) => `<g transform="rotate(180 ${x} ${y})">${up(x, y, c)}</g>`;
const goalMark = h => `<path d="M-6 7V${7 - h}H6V7" fill="none" stroke="${DARK}" stroke-width="2"/><path d="M-2 7V${8 - h}M2 7V${8 - h}M-5 ${7 - h / 2}H5" stroke="#8a8f98" stroke-width=".8"/>`;
const face = headSvg(HEADS[0]);
const flake = `<g stroke="#3a8fb7" stroke-width="1.8" stroke-linecap="round"><path d="M0 -8V8M-6.9 -4L6.9 4M-6.9 4L6.9 -4"/><path d="M-2.4 -7L0 -4.6L2.4 -7M-2.4 7L0 4.6L2.4 7" fill="none"/></g>`;
const BOOT = boot("#2f7de1");
export const ICONS = {
  fast: `<path d="M-7 -6L-1 0L-7 6M0 -6L6 0L0 6" fill="none" stroke="${DARK}" stroke-width="2.6"/>`,
  slow: `<path d="M-8 6H5Q8 6 8 2V-2" fill="none" stroke="#8a7b69" stroke-width="3" stroke-linecap="round"/><circle cx="-1.6" cy="0" r="5.4" fill="#c98a4b"/><circle cx="-1.6" cy="0" r="2.4" fill="#8a5a2e"/><path d="M7 -3L5 -6M8.4 -3L9.6 -6" stroke="#8a7b69" stroke-width="1"/>`,
  high: scale(.62, BOOT, -4, 4) + up(5.4, -2, DARK, 1.1),
  low: scale(.62, BOOT, -4, 4) + down(5.4, -3, DARK),
  freezeThem: flake, freezeMe: flake,
  goalThem: goalMark(12) + up(0, -1, DARK, .7),
  goalBad: goalMark(12) + up(0, -1, DARK, .7),
  goalMe: goalMark(6) + down(0, -4.6, DARK),
  grow: scale(.76, face, -1, 0),
  shrink: scale(.34, face, 0, 3) + down(0, -5.4, DARK),
  leg: scale(.72, boot("", true), -2, -1),
  bigBall: scale(.8, BALL),
  smallBall: scale(.36, BALL),
  bouncy: scale(.4, BALL, 4.6, -4) + `<path d="M-8 -2Q-6 -6 -4 7Q-1 -8 1.6 -2.4M-8 7.6H8" fill="none" stroke="${DARK}" stroke-width="1.5"/>`,
  dead: `<g transform="translate(0 3) scale(.8 .4)">${BALL}</g><path d="M-8 7.6H8" stroke="${DARK}" stroke-width="1.5"/>`,
  bombs: scale(.58, BOMB, -1, 2.4),
  invader: scale(.52, GOAT, 0, 1),
};
// A power-up in its bubble, radius 12: the ring says whether it is good (+) or bad (-) for whoever takes it.
export function bubble(k) {
  const tone = powerOf(k).tone, [fill, ring] = TONES[tone];
  const sign = tone === "odd" ? "" : `<circle cx="8.6" cy="8.6" r="4" fill="${ring}"/><path d="M6.4 8.6H10.8${tone === "good" ? "M8.6 6.4V10.8" : ""}" stroke="#fff" stroke-width="1.4"/>`;
  return `<circle r="11.4" fill="${fill}" stroke="${ring}" stroke-width="1.6"/>${scale(.8, ICONS[k])}${sign}`;
}
export const powerSvg = (k, cls = "cb-ico") => `<svg class="${cls}" viewBox="-13 -13 26 26" aria-hidden="true">${bubble(k)}</svg>`;
export const headIcon = (h, cls = "cb-head") => `<svg class="${cls}" viewBox="-17 -17 32 31" aria-hidden="true">${headSvg(h)}</svg>`;
export const legend = tone => POWERS.filter(p => p.tone === tone).map(p => powerSvg(p.id, "cb-ico cb-inline")).join("");

// What an upgrade in the championship's shop looks like.
export const SHOP = { run: ICONS.fast, jump: ICONS.high, kick: scale(.62, BOOT, -4, 1) + scale(.32, BALL, 6.4, -2) };
export const shopSvg = id => `<svg class="cb-ico" viewBox="-10 -10 20 20" aria-hidden="true">${SHOP[id]}</svg>`;

// ---- A player -------------------------------------------------------------------------------------------
// Head h on its boot, the head's centre at (0, 0) looking right, in pitch units: swing u, `sway` the
// boot's tilt while running. Also: plaster (a broken leg), ice, dizzy (stars, turning with it).
export function player(h, color, { u = 0, sway = 0, plaster = false, ice = false, dizzy = -1 } = {}) {
  // Standing, the boot is straight below; kicking, it goes where the rules have the leg.
  const [lx, ly] = legDir(u), k = Math.min(1, u * 4), n = Math.hypot(lx * k, ly * k + 1 - k), dx = lx * k / n, dy = (ly * k + 1 - k) / n;
  const x = dx * (14 + 14 * k), y = FEEL.hip + dy * (14 + 14 * k), turn = Math.min(0, Math.atan2(dy, dx) * 180 / Math.PI - 90);
  const leg = k > .1 ? `<path d="M0 ${FEEL.hip}L${r1(x)} ${r1(y)}" stroke="#f4f1ea" stroke-width="9"/>` : "";
  const stars = dizzy < 0 ? "" : [0, 1, 2].map(i => { const a = dizzy + i * 2.09; return `<path transform="translate(${r1(Math.cos(a) * 20)} ${r1(-24 + Math.sin(a) * 5)})" d="M0 -5L1.5 -1.5L5 -1.2L2.2 1L3.2 4.6L0 2.6L-3.2 4.6L-2.2 1L-5 -1.2L-1.5 -1.5Z" fill="#f2c230"/>`; }).join("");
  return `${leg}<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(turn + sway)})">${boot(color, plaster)}</g><g transform="scale(2)">${headSvg(h)}</g>${stars}`
    + (ice ? `<rect x="-26" y="-30" width="54" height="57" rx="5" fill="${ICE}" opacity=".55"/><path d="M-19 -23L-9 -23M-19 -18L-14 -18" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>` : "");
}
const r1 = v => Math.round(v * 10) / 10;

// ---- The pitch ---------------------------------------------------------------------------------------------
// Everything reaches well past the pitch's own 800 × 450, for screens of another shape.
const L = -700, R = 1500, wide = (y, h, c) => `<rect x="${L}" y="${y}" width="${R - L}" height="${h}" fill="${c}"/>`;
const every = (gap, f) => { let out = ""; for (let x = L, i = 0; x < R; x += gap, i++) out += f(x, i); return out; };
const cloud = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" opacity=".8"><circle r="16"/><circle cx="20" cy="-8" r="20"/><circle cx="44" cy="0" r="15"/><rect x="-2" y="2" width="48" height="14"/></g>`;
export const BACKS = {
  hills: l => cloud(160, 90) + cloud(560, 60, .8) + every(420, x => `<ellipse cx="${x + 120}" cy="${GROUND}" rx="300" ry="120" fill="${l.far}"/>`)
    + `<g transform="translate(560 ${GROUND - 98})"><rect x="-22" y="-26" width="44" height="34" fill="#f4eee0"/><path d="M-27 -26H27L0 -46Z" fill="#c8442f"/><rect x="18" y="-58" width="15" height="66" fill="#f4eee0"/><path d="M16 -58H35L25.5 -76Z" fill="#c8442f"/><rect x="-5" y="-9" width="10" height="17" fill="#6f6253"/></g>`,
  sea: l => `<circle cx="600" cy="90" r="34" fill="#f2c230"/>` + cloud(180, 80) + wide(GROUND - 110, 110, l.far) + every(120, (x, i) => `<path d="M${x} ${GROUND - 80 + i % 3 * 22}q10 -7 20 0t20 0" fill="none" stroke="#bfe6f2" stroke-width="3"/>`)
    + `<path d="M330 ${GROUND - 108}h70l-12 20h-46z" fill="#c8442f"/><path d="M362 ${GROUND - 170}v58h-30zM368 ${GROUND - 160}v48h24z" fill="#fff"/>`,
  peaks: l => every(260, (x, i) => `<path d="M${x} ${GROUND}L${x + 170} ${170 + i % 3 * 40}L${x + 340} ${GROUND}Z" fill="${l.far}"/><path d="M${x + 170} ${170 + i % 3 * 40}l-28 ${38 - i % 3 * 6}l16 -6l12 12l14 -12l14 6z" fill="#fff"/>`)
    + every(330, x => `<path d="M${x} ${GROUND}l24 -70l24 70z" fill="#5d8a72"/>`),
  barn: l => `<circle cx="640" cy="80" r="30" fill="#f4eee0"/>` + every(90, (x, i) => `<path d="M${x} ${GROUND}v-${44 + i % 2 * 14}h90v60z" fill="${l.far}"/>`)
    + `<g transform="translate(180 ${GROUND})"><rect x="-60" y="-110" width="120" height="110" fill="#a5472f"/><path d="M-72 -106L0 -156L72 -106Z" fill="#6f3a2b"/><rect x="-24" y="-64" width="48" height="64" fill="#f4eee0"/><path d="M-24 -64L24 0M24 -64L-24 0" stroke="#a5472f" stroke-width="5"/></g>`,
  city: l => `<circle cx="180" cy="130" r="40" fill="#f6d9a0"/>` + every(110, (x, i) => { const h = 90 + (i * 53) % 130; return `<rect x="${x}" y="${GROUND - h}" width="96" height="${h}" fill="${l.far}"/>` + [0, 1, 2].map(k => `<rect x="${x + 14 + k * 26}" y="${GROUND - h + 16 + (i + k) % 2 * 24}" width="12" height="15" fill="#f6d9a0"/>`).join(""); }),
  fair: l => every(140, (x, i) => `<circle cx="${x + 30}" cy="${40 + i * 37 % 90}" r="2" fill="#fff"/>`) + `<g transform="translate(610 ${GROUND - 140})"><path d="M0 0L-60 140M0 0L60 140" stroke="${l.far}" stroke-width="9"/><circle r="104" fill="none" stroke="${l.far}" stroke-width="8"/>${[0, 45, 90, 135].map(a => `<path transform="rotate(${a})" d="M-104 0H104" stroke="${l.far}" stroke-width="4"/>`).join("")}${[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => `<circle cx="${r1(104 * Math.cos(a * Math.PI / 180))}" cy="${r1(104 * Math.sin(a * Math.PI / 180))}" r="13" fill="${["#c8442f", "#3f9150", "#2f7de1", "#c98a1b"][i % 4]}"/>`).join("")}</g>`
    + every(60, (x, i) => `<path d="M${x} 24q30 22 60 0" fill="none" stroke="#6b77a8" stroke-width="2"/><path d="M${x + 22} 33h16l-8 15z" fill="${["#e8473f", "#f2c230", "#4fa964", "#5aa0ef"][i % 4]}"/>`),
  stars: l => every(47, (x, i) => `<circle cx="${x}" cy="${(i * 71) % 330 + 10}" r="${1 + i % 3 * .7}" fill="#fff"/>`) + `<circle cx="600" cy="110" r="46" fill="#3a8fb7"/><path d="M566 92q22 -26 40 -8q-6 20 -22 18q2 20 -14 14zM612 128q22 -14 30 0q-12 22 -24 22z" fill="#6cae75"/>`
    + every(380, x => `<path d="M${x} ${GROUND}q70 -80 150 -36t170 36z" fill="${l.far}"/>`),
};
const MARKS = { stars: every(170, (x, i) => `<ellipse cx="${x + 40}" cy="${GROUND + 24 + i % 2 * 14}" rx="${20 + i % 3 * 8}" ry="5" fill="#8f929e"/>`) };
export const pitchSvg = ({ look: l }) => wide(-900, 1400, l.sky) + BACKS[l.back](l) + wide(GROUND, 800, l.ground) + wide(GROUND, 7, l.line) + (MARKS[l.back] || "")
  // Past the ends the ball can't go: a post and a high net.
  + [[L, -3], [W + 3, R]].map(([a, b]) => `<rect x="${a}" y="-900" width="${b - a}" height="${900 + GROUND}" fill="${DARK}" opacity=".28"/>`).join("") + `<path d="M-2 -900V${GROUND}M${W + 2} -900V${GROUND}" stroke="#dfe6dc" stroke-width="4"/>`;
// A goal `h` high at the left (side 0) or right end, in its keeper's colour.
export function goalSvg(side, h, color) {
  const x = v => side ? W - v : v, top = GROUND - h, w = GOAL.w;
  let net = "";
  for (let v = 12; v < w - 4; v += 11) net += `M${x(v)} ${r1(top - 9 + 9 * v / w)}V${GROUND}`;
  for (let y = 12; y < h; y += 12) net += `M${x(0)} ${r1(top + y - 6)}L${x(w)} ${r1(top + y)}`;
  return `<path d="${net}" stroke="#dfe6dc" stroke-width="1.2" opacity=".75" fill="none"/><path d="M${x(0)} ${r1(top - 9)}L${x(w)} ${r1(top)}" stroke="#fff" stroke-width="${GOAL.bar * 2}" stroke-linecap="round"/><path d="M${x(w - 1)} ${r1(top)}V${GROUND + 3}" stroke="#fff" stroke-width="5"/><path d="M${x(w - 1)} ${GROUND - 14}V${GROUND + 3}" stroke="${color}" stroke-width="5"/>`;
}
// The things in the way: a round-ended line each, straw or a painted board.
export const solidSvg = ([x1, y1, x2, y2, r], color) => `<path d="M${r1(x1)} ${y1}L${r1(x2)} ${y2}" stroke="${DARK}" stroke-width="${r * 2}" stroke-linecap="round"/><path d="M${r1(x1)} ${y1}L${r1(x2)} ${y2}" stroke="${color}" stroke-width="${r * 2 - 3}" stroke-linecap="round"/>`;
// Which way the wind blows and how hard: a windsock, -1 to 1.
export const sockSvg = w => `<path d="M0 0V-44" stroke="#dfe6dc" stroke-width="3"/><g transform="translate(0 -40) scale(${w < 0 ? -1 : 1} 1) rotate(${r1(75 - 75 * Math.abs(w))})"><path d="M0 -7L36 -4V4L0 7Z" fill="#fff"/><path d="M8 -6.300L17 -5.600V5.600L8 6.300ZM26 -4.900L36 -4V4L26 4.900Z" fill="#e8473f"/></g>`;

// The card icon: a header at goal.
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true"><rect width="64" height="48" rx="6" fill="#a9d6ea"/><path d="M0 34Q16 22 34 31T64 28V40H0Z" fill="#7fb069"/><path d="M0 39H64V42A6 6 0 0 1 58 48H6A6 6 0 0 1 0 42Z" fill="#3f9150"/>
  <path d="M52 20V39M56 19V39M60 19V39M48 25H64M48 31H64" stroke="#fff" stroke-width=".7" opacity=".8"/><path d="M48 39V18.500L64 16.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
  <g transform="translate(19 23) scale(.56)">${player(HEADS[0], "#2f7de1")}</g>${scale(.52, BALL, 39, 11)}<path d="M33 17L30 19.500M31 13.500L27.5 14.5" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/></svg>`;
