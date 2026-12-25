// Espinho's pictures: flat shapes in court units (rules.js), used by the card icon, the court and the
// buttons alike. A new thing on the court is one entry in THINGS, drawn round (0, 0).
import { J, PARTS, COURT, BUTTON, HATCH, BALL, TRAP } from "./rules.js";

export const COLORS = {
  sky: "#bfe3f0", sea: "#3f9bb8", foam: "#e8f6fa", sand: "#ecd59f", sand2: "#dcc083", wall: "#7a8794", wallTop: "#94a1ad",
  skin: "#f0c39a", hair: ["#5b3a26", "#c98a3a"], blood: "#a3271c", steel: "#c9d3db", steel2: "#8b98a4", dark: "#22303a",
  red: "#e0382c", green: "#35b558", off: "#46545f", text: "#ffe9a8", yellow: "#f6c945", blue: "#2c6fb7",
};
const C = COLORS;
const f1 = v => Math.round(v * 10) / 10;

export const THINGS = {
  ball: `<circle r="${BALL}" fill="#fff"/><path d="M-13 -7.5A15 15 0 0 1 13 -7.5Q0 0 -13 -7.5z" fill="${C.yellow}"/>
    <path d="M-13 7.5A15 15 0 0 0 13 7.5Q0 0 -13 7.5z" fill="${C.blue}"/><circle r="14.2" fill="none" stroke="${C.dark}" stroke-width="1.6" opacity=".55"/>`,
  // The bone-breaker: a steel disc with three jaws.
  trap: `${[0, 120, 240].map(a => `<path transform="rotate(${a})" d="M-7 -14 0 -${TRAP + 5} 7 -14z" fill="${C.steel2}"/>`).join("")}
    <circle r="16" fill="${C.steel}"/><circle r="16" fill="none" stroke="${C.steel2}" stroke-width="3"/>
    ${[60, 180, 300].map(a => `<circle transform="rotate(${a})" cy="-8" r="3.6" fill="${C.dark}"/>`).join("")}<circle r="3.4" fill="${C.red}"/>`,
  spear: `<rect x="-1.8" y="${COURT.tip + 16}" width="3.6" height="${COURT.floor - COURT.tip - 16}" fill="#8a6232"/>
    <path d="M0 ${COURT.tip} 5 ${COURT.tip + 17} 0 ${COURT.tip + 26} -5 ${COURT.tip + 17}z" fill="${C.steel}"/>
    <path d="M0 ${COURT.tip} 5 ${COURT.tip + 17} 0 ${COURT.tip + 11}z" fill="${C.blood}"/><rect x="-3" y="${COURT.tip + 26}" width="6" height="5" fill="${C.red}"/>`,
  hatch: `<circle r="26" fill="${C.steel2}"/><circle r="20" fill="${C.dark}"/>${[0, 120, 240].map(a => `<path transform="rotate(${a})" d="M0 0V-20" stroke="${C.steel2}" stroke-width="3"/>`).join("")}`,
};
export const at = (k, x, y, turn = 0, size = 1) => `<g transform="translate(${f1(x)} ${f1(y)})${turn ? ` rotate(${f1(turn)})` : ""}${size !== 1 ? ` scale(${size})` : ""}">${THINGS[k]}</g>`;

// ---- The puppet ---------------------------------------------------------------------------------

// How each part is drawn: its width and colour ("kit" is the player's own), in drawing order. Arms start
// at the shoulders and legs at the sides of the hip, `side` units off the spine.
const LOOK = {
  armL: { w: 9, fill: "skin", side: -9 }, foreL: { w: 8, fill: "skin" }, thighL: { w: 11, fill: "skin", side: -5 }, shinL: { w: 9, fill: "skin" },
  thighR: { w: 11, fill: "skin", side: 5 }, shinR: { w: 9, fill: "skin" },
  torso: { w: 21, fill: "kit" }, armR: { w: 9, fill: "skin", side: 9 }, foreR: { w: 8, fill: "skin" },
};
const PART = Object.fromEntries(PARTS.map(p => [p.k, p]));

// Body `q` ([[x, y], …] by joint) in `kit`, looking right or left; `who` picks the hair. A joint pulled
// apart shows a red line across the gap.
export function puppet(q, { kit, left = false, who = 0 }) {
  const chest = q[J.chest], hip = q[J.hip], ax = hip[0] - chest[0], ay = hip[1] - chest[1], al = Math.hypot(ax, ay) || 1;
  const nx = ay / al, ny = -ax / al;   // to the right of the spine
  let gaps = "", limbs = "";
  for (const [k, { w, fill, side = 0 }] of Object.entries(LOOK)) {
    const p = PART[k], a = q[p.a], b = q[p.b];
    const x1 = a[0] + nx * side, y1 = a[1] + ny * side, dx = b[0] - x1, dy = b[1] - y1, l = Math.hypot(dx, dy) || 1;
    const most = p.len * 1.08, cut = l > most ? (l - most) / 2 / l : 0;
    if (cut) gaps += `<path d="M${f1(x1)} ${f1(y1)}L${f1(b[0])} ${f1(b[1])}" stroke="${C.blood}" stroke-width="4"/>`;
    limbs += `<path d="M${f1(x1 + dx * cut)} ${f1(y1 + dy * cut)}L${f1(b[0] - dx * cut)} ${f1(b[1] - dy * cut)}" stroke="${fill === "kit" ? kit : C[fill]}" stroke-width="${w}"/>`;
    if (k === "torso") limbs += `<path d="M${f1(hip[0] - nx * 6)} ${f1(hip[1] - ny * 6)}L${f1(hip[0] + nx * 6)} ${f1(hip[1] + ny * 6)}" stroke="${C.dark}" stroke-width="12"/>`;
  }
  const [hx, hy] = q[J.head], s = left ? -1 : 1, hair = C.hair[who % C.hair.length];
  const neck = Math.hypot(hx - chest[0], hy - chest[1]) > 20 ? C.blood : C.skin;
  return `<g stroke-linecap="round" fill="none">${gaps}<path d="M${f1(hx)} ${f1(hy)}L${f1(chest[0])} ${f1(chest[1])}" stroke="${neck}" stroke-width="7"/>${limbs}</g>
    <g transform="translate(${f1(hx)} ${f1(hy)}) scale(${s} 1)">${who % 2 ? `<rect x="-12" y="-9" width="9" height="21" rx="4" fill="${hair}"/>` : ""}
    <circle r="11" fill="${C.skin}"/><path d="M-11 0A11 11 0 0 1 9 -6.5Q-2 -5 -5 1z" fill="${hair}"/>
    <circle cx="2" cy="-.5" r="1.5" fill="${C.dark}"/><circle cx="7" cy="-.5" r="1.5" fill="${C.dark}"/><path d="M2 5h5" stroke="${C.dark}" stroke-width="1.4"/></g>`;
}

// ---- The court ----------------------------------------------------------------------------------

export const VIEW = { x: COURT.left - 14, y: COURT.top, w: COURT.right - COURT.left + 28, h: COURT.floor - COURT.top + 38 };
const WAVE = VIEW.w / 14; // seven crests and troughs, wall to wall
const span = `x="${VIEW.x}" width="${VIEW.w}"`;
export const court = `<rect ${span} y="${VIEW.y}" height="${VIEW.h}" fill="${C.sky}"/>
  <circle cx="650" cy="-60" r="42" fill="${C.yellow}" opacity=".8"/>
  <rect ${span} y="150" height="90" fill="${C.sea}"/><path d="M${VIEW.x} 240${`q${WAVE / 2} -12 ${WAVE} 0t${WAVE} 0`.repeat(7)}V262H${VIEW.x}z" fill="${C.foam}"/>
  <rect ${span} y="250" height="${COURT.floor - 250}" fill="${C.sand}"/><rect ${span} y="${COURT.floor}" height="60" fill="${C.sand2}"/>
  ${HATCH.map(h => at("hatch", h.x, h.y)).join("")}
  <rect x="${VIEW.x}" y="${VIEW.y}" width="14" height="${VIEW.h}" fill="${C.wall}"/><rect x="${COURT.right}" y="${VIEW.y}" width="14" height="${VIEW.h}" fill="${C.wall}"/>`;

// The button on side `side` (0 left, 1 right): lit when it works, pushed in while it doesn't.
export function button(side, ready) {
  const out = ready ? BUTTON.out + 5 : 4, x = side ? COURT.right - out : COURT.left;
  return `<rect x="${side ? COURT.right - 3 : COURT.left}" y="${BUTTON.top - 7}" width="3" height="${BUTTON.bottom - BUTTON.top + 14}" fill="${C.dark}"/>
    <rect x="${x}" y="${BUTTON.top}" width="${out}" height="${BUTTON.bottom - BUTTON.top}" rx="3" fill="${ready ? C.red : C.off}"/>`;
}

// The card icon: a dive and a reach over the spear.
const POSES = [
  [[205, 150], [203, 166], [178, 194], [228, 140], [250, 118], [184, 150], [160, 138], [156, 214], [138, 226], [170, 226], [160, 246]],
  [[432, 214], [434, 230], [440, 264], [406, 218], [388, 196], [462, 246], [480, 262], [430, 294], [424, 314], [452, 292], [462, 312]],
];
// Joints there in the order head, chest, hip, the hand and arm toward the net, the others, the legs.
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true"><rect width="64" height="48" rx="3" fill="${C.sky}"/><rect y="25" width="64" height="9" fill="${C.sea}"/><rect y="33" width="64" height="15" fill="${C.sand}"/>
  <g transform="translate(-16.5 -14.5) scale(.152)">${puppet(POSES[0], { kit: "#d2453a", who: 0 })}${puppet(POSES[1], { kit: "#2f7de1", left: true, who: 1 })}${at("spear", 320, 32)}${at("ball", 292, 128, 20, 1.5)}</g></svg>`;

// Pictures on the touch buttons, on a 20×20 grid.
const arrow = turn => `<path transform="rotate(${turn} 10 10)" d="M10 3 17 11H13V17H7V11H3z" fill="currentColor"/>`;
export const SIGNS = { left: arrow(-90), right: arrow(90), jump: arrow(0), dive: arrow(180), serve: `<g transform="translate(10 10) scale(.56)">${THINGS.ball}</g>` };
export const sign = k => `<svg viewBox="0 0 20 20" aria-hidden="true">${SIGNS[k]}</svg>`;
