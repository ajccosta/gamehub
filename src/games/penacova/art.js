// Penacova's pictures: flat shapes used by the card icon, the character cards and the court alike.
// Everything is in the court's own units (rules.js), with y going down as SVG has it: a player stands on
// (0, 0) facing right and is about 90 tall. A new character is one entry in LOOKS, a new court one in
// SCENES, both keyed as in the rules' tables.
import { W, NET, NET_H, HEAD, racketAt, SWINGS, lastKey } from "./rules.js";
import { COURTS } from "./courts.js";

const INK = "#2c2a33";
const f1 = v => Math.round(v * 10) / 10;

// ---- The shuttle: its cork on (0, 0) with the feathers behind it, flying right -------------------

export const SHUTTLE = `<path d="M-1 -2.6L-15 -7.5L-13.4 0L-15 7.5L-1 2.6z" fill="#fff" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M-4 -1.2L-13.6 -3.6M-4 1.2L-13.6 3.6M-9 -5.2V5.2" stroke="${INK}" stroke-width=".9" fill="none"/>
  <path d="M-1.5 -3.4H1a3.4 3.4 0 0 1 0 6.8H-1.5z" fill="#d9483b" stroke="${INK}" stroke-width="1.2"/>`;
export const shuttle = (x, y, angle = 0, size = 1) => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(angle)}) scale(${size})">${SHUTTLE}</g>`;
export const shuttleSvg = (cls = "pv-ico") => `<svg class="${cls}" viewBox="-17 -9 23 18" aria-hidden="true">${SHUTTLE}</svg>`;

// ---- The players --------------------------------------------------------------------------------

const eye = (x, y) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${INK}"/>`;
const smile = (x, y, w = 5) => `<path d="M${x} ${y}q${w / 2} 2.6 ${w} 0" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`;
const round = (skin, more, behind = "") => `${behind}<circle r="12" fill="${skin}"/>${more}`;

// What each character looks like: the head round its middle (0, 0), and how wide and which colours the
// rest is. The shirt is the player's own colour, so two of the same character can be told apart.
export const LOOKS = {
  nel: { skin: "#f0c39a", shorts: "#33425b", shoes: "#fff", wide: 15,
    head: s => round(s, `<path d="M-12.4 -1a12.4 12.4 0 0 1 24.6 -2.4C5 -3 0 -5 -3 -7C-5 -3 -9 -2 -12.4 -1z" fill="#6b4226"/>${eye(5, 1)}${smile(3, 5.6)}`) },
  mimi: { skin: "#f6d2b0", shorts: "#f2f0ea", shoes: "#e86f9a", wide: 13,
    head: s => round(s, `<path d="M-12.4 1a12.4 12.4 0 0 1 24.4 -4.6C6 -3 -2 -5 -5 -8C-6 -3 -9 0 -12.4 1z" fill="#d8742c"/><rect x="-12" y="-6.6" width="23.4" height="3" rx="1.5" fill="#fff"/>${eye(5, 1)}${smile(3, 5.6)}`,
      `<path d="M-9 -6C-20 -12 -27 -2 -23 9C-20 3 -15 1 -10 2z" fill="#d8742c"/>`) },
  tojo: { skin: "#e3a877", shorts: "#4a3b33", shoes: "#c9b28a", wide: 21,
    head: s => round(s, `<path d="M-11.6 2C-11 15 9 16 11.6 3L8 4.6C4 2.6 1 4 -1 6z" fill="#3b2c25"/><path d="M-12 -3a12 12 0 0 1 24 0z" fill="#3b2c25"/>${eye(5, .4)}<path d="M2 -2.6h6.4" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`) },
  zita: { skin: "#a86b43", shorts: "#f3c334", shoes: "#fff", wide: 13,
    head: s => round(s, `<path d="M-12 -2a12 12 0 0 1 23.6 -2.2z" fill="#241b1a"/>${eye(5, 1)}${smile(3, 5.6)}`,
      `<circle cx="-5" cy="-14" r="7" fill="#241b1a"/>`) },
  rolo: { skin: "#f3bf9a", shorts: "#7a4c8f", shoes: "#fff", wide: 24,
    head: s => round(s, `<rect x="-12" y="-8.4" width="24" height="4.4" rx="1.6" fill="#f3c334"/><circle cx="7.6" cy="4.4" r="2.2" fill="#e88f78"/>${eye(5, 0)}${smile(1, 6, 6)}`) },
  lurdes: { skin: "#eec6a4", shorts: "#6c5b78", shoes: "#3b2c25", wide: 16, skirt: true,
    head: s => round(s, `<path d="M-12.4 2a12.4 12.4 0 0 1 23.4 -7C5 -4 -4 -4 -12.4 2z" fill="#d9d7dc"/><circle cx="5.4" cy="1" r="3.6" fill="#fff" stroke="${INK}" stroke-width="1.2"/><path d="M1.8 1H-10" stroke="${INK}" stroke-width="1.2"/>${eye(5.8, 1)}${smile(3, 7)}`,
      `<circle cx="-12" cy="-7" r="6.4" fill="#d9d7dc"/>`) },
  chispa: { skin: "#d99a6c", shorts: "#e2572c", shoes: "#f3c334", wide: 12,
    head: s => round(s, `<path d="M-12.6 1L-19 -5L-12 -6L-15 -14L-7 -11L-5 -19L0 -12L6 -17L6.6 -10L12 -5C4 -6 -6 -6 -12.6 1z" fill="#c23a2b"/>${eye(5, .6)}${smile(2, 5, 6)}`) },
  lata: { skin: "#b9c3cb", shorts: "#7d8a94", shoes: "#56616b", wide: 18,
    head: s => `<path d="M0 -12V-19" stroke="#56616b" stroke-width="2"/><circle cy="-20" r="2.8" fill="#d9483b"/><rect x="-12" y="-12" width="24" height="23" rx="2.5" fill="${s}"/><path d="M-12 -7.6H12" stroke="#7d8a94" stroke-width="1.6"/>
      <circle cx="5" cy="-1" r="3.8" fill="#fff"/><circle cx="6" cy="-1" r="1.9" fill="${INK}"/><path d="M0 6.4H9M3 4.6V8.2M6 4.6V8.2" stroke="${INK}" stroke-width="1.2"/>` },
};

const HIP = 32, SHOULDER = 61, NECK = 76;      // heights on every body
const SMASH = 150;                              // ms into the overhead stroke that sends it down
const IDLE = { x: 32, y: 84, ux: .5, uy: .866 };

// Where the racket's head is, `ms` into swing `kind` (at the character's own pace), or held ready.
export function racketPose(kind, ms, reach = 1) {
  let r = IDLE;
  if (kind) {
    const end = lastKey(kind);
    r = racketAt(kind, ms);
    // After the stroke it comes back up in front.
    if (ms > end) {
      const k = Math.min(1, (ms - end) / (SWINGS[kind].len - end));
      r = { x: r.x + (IDLE.x - r.x) * k + 14 * k * (1 - k) * 4, y: r.y + (IDLE.y - r.y) * k };
    }
  }
  return { x: r.x * reach, y: 60 + (r.y - 60) * reach };
}
function racket(at) {
  const dx = at.x - 3, dy = at.y - SHOULDER, n = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / n, uy = dy / n;
  const hand = Math.min(27, n * .5), hx = 3 + ux * hand, hy = SHOULDER + uy * hand, turn = -Math.atan2(uy, ux) * 180 / Math.PI;
  return { hx, hy, svg: `<g transform="translate(${f1(at.x)} ${f1(-at.y)}) rotate(${f1(turn)})">
    <path d="M${f1(-(n - hand) - 4)} 0H-15" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M${f1(-(n - hand) - 5)} 0h9" stroke="#d9483b" stroke-width="4" stroke-linecap="round"/>
    <ellipse rx="${HEAD * .52}" ry="${HEAD * .42}" fill="#fff" fill-opacity=".55" stroke="${INK}" stroke-width="2.6"/>
    <path d="M-7.6 -9.6V9.6M0 -12V12M7.6 -9.6V9.6M-14 -4.4H14M-14 4.4H14" stroke="${INK}" stroke-width=".7" opacity=".55"/></g>` };
}

// The legs for a stride `run` (-1..1 through the step, null standing) or in the air.
function legs(look, run, air) {
  const half = look.wide * .28, leg = (hip, foot, lift, knee) => `<path d="M${f1(hip)} ${-HIP}Q${f1((hip + foot) / 2 + knee)} ${f1(-(HIP + lift) / 2)} ${f1(foot)} ${f1(-lift - 3)}" fill="none" stroke="${look.skin}" stroke-width="6" stroke-linecap="round"/><path d="M${f1(foot - 3)} ${f1(-lift - 2.4)}h8" stroke="${look.shoes}" stroke-width="5.6" stroke-linecap="round"/><path d="M${f1(foot - 5.4)} ${f1(-lift)}h13" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
  if (air) return leg(-half, -13, 9, 5) + leg(half, 10, 14, 8);
  if (run === null) return leg(-half, -9, 0, 1) + leg(half, 8, 0, 3);
  return leg(-half, -half - run * 15, Math.max(0, run) * 9, 4) + leg(half, half + run * 15, Math.max(0, -run) * 9, 4);
}

// A character: figure(id, {color, run, air, kind, ms, reach, holds}); `holds` puts the free hand forward,
// where the server has the shuttle.
export function figure(id, { color = "#2f7de1", run = null, air = false, kind = null, ms = 0, reach = 1, holds = false } = {}) {
  const look = LOOKS[id], w = look.wide, r = racket(racketPose(kind, ms, reach)), bob = run === null ? 0 : -Math.abs(run) * 1.6;
  const hips = look.skirt
    ? `<path d="M${-w / 2} ${-HIP - 9}h${w}l5 20h${-w - 10}z" fill="${look.shorts}"/>`
    : `<path d="M${-w / 2} ${-HIP - 7}h${w}l1.5 14h${-w / 2 - .5}l-1 -4l-1 4h${-w / 2 - .5}z" fill="${look.shorts}"/>`;
  return `${legs(look, run, air)}<g transform="translate(0 ${f1(bob)})">
    ${holds ? "" : `<path d="M-3 ${-SHOULDER + 1}Q-14 ${-SHOULDER + 12} ${air ? -18 : -8} ${-SHOULDER + (air ? 6 : 24)}" fill="none" stroke="${look.skin}" stroke-width="5" stroke-linecap="round"/>`}
    ${hips}<path d="M${-w / 2} ${-HIP - 5}V${-SHOULDER + 1}q0 -7 7 -7h${w - 14 > 0 ? w - 14 : 0}q${w < 14 ? w - 7 : 7} 0 ${w < 14 ? w - 7 : 7} 7V${-HIP - 5}z" fill="${color}"/>
    <g transform="translate(1 ${-NECK - 5})">${look.head(look.skin)}</g>
    ${holds ? `<path d="M2 ${-SHOULDER + 4}Q8 -44 22 -48" fill="none" stroke="${look.skin}" stroke-width="5" stroke-linecap="round"/>` : ""}
    ${r.svg}<path d="M3 ${-SHOULDER + 2}L${f1(r.hx)} ${f1(-r.hy)}" stroke="${color}" stroke-width="7" stroke-linecap="round"/><circle cx="${f1(r.hx)}" cy="${f1(-r.hy)}" r="4" fill="${look.skin}"/></g>`;
}
export const figureSvg = (id, color, cls = "pv-fig") => `<svg class="${cls}" viewBox="-34 -112 92 116" aria-hidden="true">${figure(id, { color })}</svg>`;
export const faceSvg = id => `<svg class="pv-face" viewBox="-20 -24 36 38" aria-hidden="true">${LOOKS[id].head(LOOKS[id].skin)}</svg>`;

// ---- The courts ---------------------------------------------------------------------------------

// Scenery reaches this far beyond the court on every side, to fill a stage of any shape.
const FAR = 900;
const tree = (x, h, c = "#4c7a45") => `<rect x="${x - 3}" y="${-h * .4}" width="6" height="${h * .4}" fill="#6b5138"/><ellipse cx="${x}" cy="${-h * .66}" rx="${h * .26}" ry="${h * .36}" fill="${c}"/>`;
const windmill = (x, k) => `<g transform="translate(${x} 0) scale(${k})"><path d="M-17 0L-13 -52H13L17 0z" fill="#f6f3ea"/><path d="M-16 -52L0 -72L16 -52z" fill="#8a4b3a"/><rect x="-5" y="-18" width="10" height="18" fill="#5a6b7d"/>
  <g transform="translate(0 -52) rotate(20)"><path d="M0 -38V38M-38 0H38" stroke="#5b4a3a" stroke-width="2"/><path d="M0 -36L12 -30L0 -8zM36 0L30 12L8 0zM0 36L-12 30L0 8zM-36 0L-30 -12L-8 0z" fill="#fff"/></g></g>`;

// What stands behind each court; the floor's edge is y = 0.
export const SCENES = {
  hall: () => {
    let out = `<rect x="${-FAR}" y="-120" width="${W + FAR * 2}" height="120" fill="#d9b98a"/>`;
    for (let x = -880; x < W + FAR; x += 40) out += `<path d="M${x} -120V0" stroke="#c9a572" stroke-width="2"/>`;
    for (let x = -840; x < W + FAR; x += 170) out += `<rect x="${x}" y="-300" width="110" height="80" rx="3" fill="#bfe0ea" stroke="#fff6e2" stroke-width="6"/><path d="M${x + 55} -300v80" stroke="#fff6e2" stroke-width="4"/>`;
    return out + `<rect x="${-FAR}" y="-124" width="${W + FAR * 2}" height="6" fill="#9c6b3a"/>`;
  },
  river: () => `<path d="M${-FAR} -90L-520 -210L-260 -120L-60 -230L150 -130L330 -215L520 -120L760 -220L1000 -130L${W + FAR} -190V0H${-FAR}z" fill="#8fb98a"/>
    <path d="M${-FAR} -70L-300 -120L-20 -80L240 -130L470 -84L820 -128L${W + FAR} -70V0H${-FAR}z" fill="#6fa06a"/>
    <rect x="${-FAR}" y="-62" width="${W + FAR * 2}" height="62" fill="#6db6cf"/><path d="M-200 -40H-90M40 -26H170M300 -44H420M520 -24H640M-480 -28H-330M800 -40H930" stroke="#d6eef4" stroke-width="3" stroke-linecap="round"/>
    ${[-420, -150, 640, 900].map((x, i) => `<g transform="translate(0 -56)">${tree(x, 90 + i % 2 * 26)}</g>`).join("")}`,
  hill: () => `<path d="M${-FAR} -40Q-300 -150 60 -70T700 -90T${W + FAR} -60V0H${-FAR}z" fill="#a9c98a"/>
    <g transform="translate(0 -84)">${windmill(96, 1.15)}</g><g transform="translate(0 -96)">${windmill(478, .85)}</g><g transform="translate(0 -84)">${windmill(-240, 1)}${windmill(840, 1.1)}</g>
    <path d="M${-FAR} -18Q0 -52 300 -24T${W + FAR} -30V0H${-FAR}z" fill="#8fb870"/>`,
};

// The court in front of its scenery: floor, lines, and the walls at both ends the shuttle comes back off.
export function court(c) {
  const wall = x => `<rect x="${x}" y="-1200" width="7" height="1200" fill="${c.wall}" opacity=".28"/><rect x="${x}" y="-120" width="7" height="120" fill="${c.wall}"/>`;
  return `<rect x="${-FAR}" y="-1300" width="${W + FAR * 2}" height="1301" fill="${c.sky}"/>${SCENES[c.id]()}
    <rect x="${-FAR}" y="0" width="${W + FAR * 2}" height="900" fill="${c.floor}"/>
    <path d="M0 5H${W}M${NET - 145} 5V13M${NET + 145} 5V13" stroke="${c.line}" stroke-width="4"/>${wall(-7)}${wall(W)}`;
}

// The net from the side: a post, its white tape, and a ribbon that shows the wind.
export function net(wind = 0, shake = 0) {
  const x = NET + shake, len = Math.min(34, Math.abs(wind) * .3 + 5), way = wind < 0 ? -1 : 1;
  return `<path d="M${NET} 0Q${NET} ${-NET_H / 2} ${f1(x)} ${-NET_H}" fill="none" stroke="${INK}" stroke-width="5"/><path d="M${NET} -30Q${f1(NET + shake * .5)} ${-NET_H * .7} ${f1(x)} ${-NET_H}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 3"/>
    <rect x="${f1(x - 4.5)}" y="${-NET_H}" width="9" height="8" rx="2" fill="#fff" stroke="${INK}" stroke-width="1.4"/>
    ${wind ? `<path d="M${f1(x)} ${-NET_H - 1}v-13l${f1(way * len)} ${f1(14 - len * .32)}l${f1(-way * len)} -3z" fill="#d9483b"/>` : ""}`;
}

// The card: one jumping smash, close enough to read at the size of a thumb.
const yard = COURTS[0];
export const icon = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${yard.sky}"/><rect y="80" width="100" height="20" fill="${yard.floor}"/><path d="M0 82H100" stroke="${yard.line}" stroke-width="4"/>
  <g transform="translate(30 84) scale(.86)">${figure("zita", { color: "#d9483b", kind: "over", ms: SMASH, air: true })}</g>${shuttle(80, 40, 36, 1.9)}</svg>`;
