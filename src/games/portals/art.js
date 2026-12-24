// Portals' hand-made flat SVG art: one palette and one set of shapes. The chamber, the buttons on the
// screen (PICS) and the card on the home screen all draw from them, so a thing looks the same everywhere.
import { W, H } from "./chambers.js";
import { PORTAL_HALF } from "./physics.js";

export const COLORS = {
  bg: "#dfe6ee", grid: "#cfd8e3", steel: "#394452", steelEdge: "#27303b",
  panel: "#f8fafc", panelEdge: "#b8c5d4",
  goo: "#7fa628", gooTop: "#a8d438",
  bounce: "#2563eb", bounceTop: "#60a5fa",
  speed: "#ea580c", speedTop: "#fb923c",
  fizzler: "#8b5cf6", grate: "#64748b",
  cube: "#cbd5e1", cubeEdge: "#475569", cubeCore: "#ec4899",
  btnBase: "#475569", btnOff: "#dc2626", btnOn: "#ef4444",
  wireOff: "#d97706", wireOn: "#0ea5e9",
  laser: "#ef4444", laserGlow: "#fca5a5",
  doorClosed: "#475569", doorOpen: "#0ea5e9", doorFrame: "#1e293b",
  // Seat 0: iconic Blue + Orange; Seat 1 (co-op): Cyan + Violet.
  portals: [
    ["#0284c7", "#f97316"],
    ["#06b6d4", "#9333ea"],
  ],
  portalInner: [
    ["#7dd3fc", "#fed7aa"],
    ["#a5f3fc", "#e9d5ff"],
  ],
  suit: ["#f1f5f9", "#fef3c7"],
  visor: "#0f172a",
};

// A chamber's fixed parts, one entry each: what the chamber calls them, and how one is drawn. In the
// order they are laid down.
const rect = (r, fill, more = "") => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${fill}"${more}/>`;
const upright = (x, y1, y2, more) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" ${more}/>`;
const GELS = { bounce: [COLORS.bounce, COLORS.bounceTop], speed: [COLORS.speed, COLORS.speedTop] };
const PARTS = {
  goo: r => rect(r, COLORS.goo) + rect({ ...r, h: 2.5 }, COLORS.gooTop),
  solids: r => rect(r, COLORS.steel, ` stroke="${COLORS.steelEdge}" stroke-width="1"`),
  panels(p) {
    const flat = Math.abs(p.ny) > 0.5;
    const r = flat
      ? { x: Math.min(p.x1, p.x2), y: p.y1 - (p.ny > 0 ? 4 : 0), w: Math.abs(p.x2 - p.x1), h: 4 }
      : { x: p.x1 - (p.nx > 0 ? 4 : 0), y: Math.min(p.y1, p.y2), w: 4, h: Math.abs(p.y2 - p.y1) };
    return rect(r, COLORS.panel, ` stroke="${COLORS.panelEdge}" stroke-width="0.7"`);
  },
  gels: g => rect({ x: g.x1, y: g.y - 2.6, w: g.x2 - g.x1, h: 2.8 }, GELS[g.kind][0], ` rx="1.2"`)
    + `<line x1="${g.x1 + 2}" y1="${g.y - 1.8}" x2="${g.x2 - 2}" y2="${g.y - 1.8}" stroke="${GELS[g.kind][1]}" stroke-width="0.9" stroke-linecap="round"/>`,
  grates: g => upright(g.x, g.y1, g.y2, `stroke="${COLORS.grate}" stroke-width="2.4" stroke-dasharray="3 2.5"`),
  fizzlers: f => rect({ x: f.x - 1.8, y: f.y1, w: 3.6, h: f.y2 - f.y1 }, COLORS.fizzler, ` opacity="0.35"`)
    + upright(f.x, f.y1, f.y2, `stroke="${COLORS.fizzler}" stroke-width="1.2" stroke-dasharray="4 3"`),
  lasers: l => rect({ x: l.x - 3, y: l.y - 4, w: 6, h: 8 }, COLORS.steelEdge, ` rx="1"`)
    + `<circle cx="${l.x + l.dx * 2}" cy="${l.y + l.dy * 2}" r="2.2" fill="${COLORS.laser}"/>`,
};
const partsSvg = ch => Object.keys(PARTS).map(k => (ch[k] || []).map(PARTS[k]).join("")).join("");

export function chamberBgSvg(ch) {
  const grid = [];
  for (let x = 32; x < W - 16; x += 32) grid.push(upright(x, 16, 164, ""));
  for (let y = 32; y < H - 16; y += 32) grid.push(`<line x1="16" y1="${y}" x2="304" y2="${y}"/>`);
  return `${rect({ x: 0, y: 0, w: W, h: H }, COLORS.bg)}<g stroke="${COLORS.grid}" stroke-width="0.6">${grid.join("")}</g>${partsSvg(ch)}`;
}

export function wireSvg(w, on) {
  const pts = w.pts.map(([x, y]) => `${x},${y}`).join(" ");
  return `<polyline points="${pts}" fill="none" stroke="${on ? COLORS.wireOn : COLORS.wireOff}" stroke-width="1.6" stroke-dasharray="3 2.5" stroke-linecap="round"/>`;
}

export function buttonSvg(btn, on) {
  const h = on ? 1.5 : 3.5;
  return `<g transform="translate(${btn.x} ${btn.y})">
    <rect x="-12" y="-2" width="24" height="2.4" rx="0.8" fill="${COLORS.btnBase}"/>
    <rect x="-9" y="${-2 - h}" width="18" height="${h}" rx="1" fill="${on ? COLORS.btnOn : COLORS.btnOff}"/>
  </g>`;
}

export function receiverSvg(rec, on) {
  return `<g transform="translate(${rec.x} ${rec.y})">
    <circle r="5.5" fill="${COLORS.steelEdge}" stroke="${on ? COLORS.wireOn : COLORS.panelEdge}" stroke-width="1.2"/>
    <circle r="2.6" fill="${on ? COLORS.laser : "#64748b"}"/>
  </g>`;
}

export function doorSvg(exit, open) {
  const c = COLORS;
  return `<g transform="translate(${exit.x} ${exit.y})">
    <rect x="-11" y="-28" width="22" height="28" rx="2" fill="${c.doorFrame}"/>
    <rect x="-8.5" y="-25.5" width="17" height="25.5" rx="1" fill="${open ? c.doorOpen : c.doorClosed}"/>
    ${open
      ? `<rect x="-5.5" y="-22.5" width="11" height="22.5" rx="1" fill="#e0f2fe"/>`
      : `<line x1="0" y1="-25.5" x2="0" y2="0" stroke="${c.doorFrame}" stroke-width="1.4"/>`}
    <circle cx="0" cy="-31" r="2" fill="${open ? c.wireOn : c.wireOff}"/>
  </g>`;
}

export function cubeSvg(x, y) {
  const c = COLORS;
  return `<g transform="translate(${x} ${y})">
    <rect x="-6" y="-6" width="12" height="12" rx="1.5" fill="${c.cube}" stroke="${c.cubeEdge}" stroke-width="1.2"/>
    <circle r="2.6" fill="${c.cubeCore}"/>
  </g>`;
}

export function portalSvg(p, seat, slot) {
  const outer = COLORS.portals[seat % 2][slot];
  const inner = COLORS.portalInner[seat % 2][slot];
  const horiz = Math.abs(p.ny) > 0.5;
  const rx = horiz ? PORTAL_HALF : 2.8;
  const ry = horiz ? 2.8 : PORTAL_HALF;
  return `<g transform="translate(${p.x + p.nx * 0.8} ${p.y + p.ny * 0.8})">
    <ellipse rx="${rx}" ry="${ry}" fill="${outer}"/>
    <ellipse rx="${rx * 0.65}" ry="${ry * 0.65}" fill="${inner}"/>
  </g>`;
}

/** `stride` moves the legs apart while walking: -1 to 1. */
export function playerSvg(b, color, seat, stride = 0) {
  const suit = color || COLORS.suit[seat % 2];
  const dir = b.face >= 0 ? 1 : -1;
  return `<g transform="translate(${b.x} ${b.y})">
    <rect x="-4" y="3" width="3" height="${6 - Math.max(0, stride) * 2}" rx="1" fill="${COLORS.visor}"/>
    <rect x="1" y="3" width="3" height="${6 + Math.min(0, stride) * 2}" rx="1" fill="${COLORS.visor}"/>
    <rect x="-4.5" y="-4" width="9" height="8" rx="2" fill="${suit}" stroke="${COLORS.visor}" stroke-width="0.9"/>
    <circle cx="0" cy="-6.8" r="3.4" fill="${suit}" stroke="${COLORS.visor}" stroke-width="0.9"/>
    <rect x="${dir > 0 ? 0.5 : -3.2}" y="-7.8" width="2.7" height="2" rx="0.6" fill="${COLORS.visor}"/>
    <rect x="${dir > 0 ? 2 : -8}" y="-2.2" width="6" height="2.4" rx="1" fill="#475569"/>
  </g>`;
}

// ---- Moments ------------------------------------------------------------------------------------

// What a moment in the chamber looks like (the rules' `fx`), for `ms`: k goes from 0 to 1.
const ring = (e, color, r, k) => `<circle cx="${e.x}" cy="${e.y}" r="${r}" fill="none" stroke="${color}" stroke-width="1.4" opacity="${1 - k}"/>`;
const specks = (e, color, k) => [0, 1, 2, 3, 4, 5].map(i => {
  const a = i * Math.PI / 3 + 0.4, d = 3 + k * 10;
  return `<rect x="${e.x + Math.cos(a) * d - 1.2}" y="${e.y + Math.sin(a) * d - 1.2}" width="2.4" height="2.4" fill="${color}" opacity="${1 - k}"/>`;
}).join("");
export const MOMENTS = {
  open: { ms: 300, draw: (e, k) => ring(e, COLORS.portals[e.seat % 2][e.slot], 6 + k * 12, k) },
  fizzle: { ms: 350, draw: (e, k) => specks(e, COLORS.portals[e.seat % 2][e.slot], k) },
  dissolve: { ms: 500, draw: (e, k) => specks(e, COLORS.fizzler, k) },
  goo: { ms: 450, draw: (e, k) => specks(e, COLORS.gooTop, k) + ring(e, COLORS.goo, 5 + k * 9, k) },
};

// ---- Buttons ------------------------------------------------------------------------------------

// The pictures on the buttons, drawn around the middle of a 24x24 square. A portal is in its player's
// colours; an arrow is one shape, turned.
const INK = "currentColor";
const arrow = turn => `<path d="M-7 0 2 -8V-3.2H8V3.2H2V8z" fill="${INK}" transform="rotate(${turn})"/>`;
const mouse = side => `<rect x="-6" y="-9" width="12" height="18" rx="6" fill="none" stroke="${INK}" stroke-width="1.6"/>
  <path d="${side ? "M0.8 -9H1A5 5 0 0 1 6 -4V-1H0.8z" : "M-0.8 -9H-1A5 5 0 0 0 -6 -4V-1H-0.8z"}" fill="${INK}"/>`;
const PICS = {
  left: () => arrow(0),
  jump: () => arrow(90),
  right: () => arrow(180),
  portal0: seat => portalSvg({ x: 0, y: 0, nx: 0, ny: 0 }, seat, 0),
  portal1: seat => portalSvg({ x: 0, y: 0, nx: 0, ny: 0 }, seat, 1),
  cube: () => `<g transform="scale(1.35)">${cubeSvg(0, 0)}</g>`,
  reset: () => `<path d="M6.5 -3.5A7.2 7.2 0 1 0 7.2 1.5" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M9.5 -9V-1.5H2z" fill="${INK}"/>`,
  mouse0: () => mouse(0),
  mouse1: () => mouse(1),
};
export const pic = (id, seat = 0) => `<svg class="pt-pic" viewBox="-12 -12 24 24" aria-hidden="true">${PICS[id](seat)}</svg>`;

// ---- The card -----------------------------------------------------------------------------------

// A chamber in small, from the same parts.
const CARD = {
  solids: [{ x: -2, y: -2, w: 104, h: 10 }, { x: -2, y: 58, w: 36, h: 16 }, { x: 66, y: 58, w: 36, h: 16 }, { x: -2, y: 8, w: 10, h: 50 }, { x: 92, y: 8, w: 10, h: 50 }],
  panels: [{ x1: 8, y1: 16, x2: 8, y2: 56, nx: 1, ny: 0 }, { x1: 92, y1: 12, x2: 92, y2: 48, nx: -1, ny: 0 }],
  goo: [{ x: 34, y: 61, w: 32, h: 12 }],
};
export const icon = `<svg viewBox="0 0 100 72" aria-hidden="true">
  ${rect({ x: 0, y: 0, w: 100, h: 72 }, COLORS.bg)}${partsSvg(CARD)}
  ${portalSvg({ x: 8, y: 44, nx: 1, ny: 0 }, 0, 0)}${portalSvg({ x: 92, y: 28, nx: -1, ny: 0 }, 0, 1)}
  ${playerSvg({ x: 23, y: 49, face: -1 }, COLORS.suit[0], 0)}
  ${buttonSvg({ x: 77, y: 58 }, true)}${cubeSvg(77, 48.5)}
</svg>`;
