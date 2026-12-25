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
  person: "#0d9488", timer: "#7c3aed", lever: "#f59e0b", pad: "#e11d48",
  gate: "#64748b", gateEdge: "#334155", bridge: "#38bdf8", bridgeEdge: "#e0f2fe",
  visor: "#0f172a",
};

// Who is who, one entry per seat: the colours of their two portals (and of the inside of each), and a
// mark that is on their portals, their buttons and their chest, for those who can't tell the colours apart.
const poly = pts => `<polygon points="${pts}"/>`;
export const PLAYERS = [
  { portals: ["#0284c7", "#f97316"], inner: ["#7dd3fc", "#fed7aa"], suit: "#f1f5f9", mark: `<circle r="2.1"/>` },
  { portals: ["#7e22ce", "#22d3ee"], inner: ["#e9d5ff", "#cffafe"], suit: "#fef3c7", mark: poly("0,-2.5 2.5,1.9 -2.5,1.9") },
  { portals: ["#be123c", "#a3e635"], inner: ["#fecdd3", "#ecfccb"], suit: "#dcfce7", mark: poly("-1.9,-1.9 1.9,-1.9 1.9,1.9 -1.9,1.9") },
  { portals: ["#15803d", "#facc15"], inner: ["#bbf7d0", "#fef9c3"], suit: "#fce7f3", mark: poly("0,-2.8 2.2,0 0,2.8 -2.2,0") },
];
const who = seat => PLAYERS[seat % PLAYERS.length];
const markSvg = (seat, x, y, fill, edge) => `<g transform="translate(${x} ${y})" fill="${fill}" stroke="${edge}" stroke-width="0.7">${who(seat).mark}</g>`;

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
  pads: p => { // the plate that throws, and which way
    const a = Math.atan2(p.vy, p.vx) * 180 / Math.PI;
    return rect({ x: p.x - 10, y: p.y - 2.6, w: 20, h: 3 }, COLORS.pad, ` rx="1"`)
      + `<path d="M8 0H17M13.5 -3 17 0 13.5 3" transform="translate(${p.x} ${p.y - 3}) rotate(${a})" fill="none" stroke="${COLORS.pad}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`;
  },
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

// What drives a gate carries the same number as the gate. In a chamber with a single button there is
// nothing to tell apart, and no numbers.
const TAG = 7.4;             // from one number to the next
export function tagsOf(ch) {
  const ids = [...ch.buttons, ...ch.receivers].map(b => b.id);
  return new Map(ids.length > 1 ? ids.map((id, i) => [id, i + 1]) : []);
}
const tagSvg = (x, y, label, on) => `<g transform="translate(${x} ${y})"><circle r="3.3" fill="${on ? COLORS.wireOn : COLORS.doorFrame}" stroke="${COLORS.panel}" stroke-width="0.6"/>
  <text y="1.9" text-anchor="middle" font-family="system-ui, sans-serif" font-size="5.2" font-weight="800" fill="${COLORS.panel}">${label}</text></g>`;
/** The numbers in `by` in a row along (dx, dy), a stroke between those that will do instead of each other. */
function tagRow(by, any, x, y, dx, dy, tags, active) {
  const groups = any ? by.map(b => [b].flat()) : [by.flat()], gap = 2.4;
  let at = -(groups.flat().length - 1) * TAG / 2 - (groups.length - 1) * gap / 2, out = "";
  groups.forEach((ids, i) => {
    if (i) {
      const m = at - TAG / 2 + gap / 2, cx = x + dx * m, cy = y + dy * m;
      out += `<line x1="${cx - dy * 3}" y1="${cy - dx * 3}" x2="${cx + dy * 3}" y2="${cy + dx * 3}" stroke="${COLORS.panel}" stroke-width="1"/>`;
      at += gap;
    }
    for (const id of ids) { out += tagSvg(x + dx * at, y + dy * at, tags.get(id), active.has(id)); at += TAG; }
  });
  return out;
}

// How each kind of button looks: the part that goes down (h: how far it stands out), and what is on the
// wall behind it to say who or what it answers to.
const dome = (fill, h) => `<rect x="-9" y="${-2 - h}" width="18" height="${h}" rx="1" fill="${fill}"/>`;
const sign = shape => `<g transform="translate(0 -15)" fill="none" stroke="${COLORS.gate}" stroke-width="1.1" stroke-linecap="round" opacity="0.65">${shape}</g>`;
const BUTTONS = {
  plain: (on, h) => dome(on ? COLORS.btnOn : COLORS.btnOff, h),
  person: (on, h) => sign(`<circle cy="-3" r="1.9"/><path d="M-3.4 4V2A3.4 3.4 0 0 1 3.4 2V4"/>`) + dome(COLORS.person, h),
  timer: (on, h, left) => sign(`<circle r="4"/><path d="M0 -2.2V0L1.7 1.2"/>`) + dome(COLORS.timer, h)
    + (left ? `<rect x="-12" y="-0.4" width="${24 * left}" height="1.6" fill="${COLORS.wireOn}"/>` : ""),
  switch: on => `<line x1="0" y1="-2" x2="${on ? 6 : -6}" y2="-9" stroke="${COLORS.btnBase}" stroke-width="1.8" stroke-linecap="round"/><circle cx="${on ? 6 : -6}" cy="-9" r="2.4" fill="${on ? COLORS.wireOn : COLORS.lever}"/>`,
};
/** `left`: how much of its time a timer still has, 1 to 0. */
export function buttonSvg(btn, on, { tag, left = 0 } = {}) {
  return `<g transform="translate(${btn.x} ${btn.y})">
    <rect x="-12" y="-2" width="24" height="2.4" rx="0.8" fill="${COLORS.btnBase}"/>
    ${BUTTONS[btn.kind ?? "plain"](on, on ? 1.5 : 3.5, left)}${tag ? tagSvg(0, 4.4, tag, on) : ""}
  </g>`;
}

export function receiverSvg(rec, on, { tag } = {}) {
  return `<g transform="translate(${rec.x} ${rec.y})">
    <circle r="5.5" fill="${COLORS.steelEdge}" stroke="${on ? COLORS.wireOn : COLORS.panelEdge}" stroke-width="1.2"/>
    <circle r="2.6" fill="${on ? COLORS.laser : "#64748b"}"/>${tag ? tagSvg(0, 0, tag, on) : ""}
  </g>`;
}

// What comes and goes with the buttons, one entry per kind: how it looks while it is there and while it
// isn't, and where its numbers go. A door that is open leaves its ends in the wall.
const ends = g => rect({ ...g, h: 3 }, COLORS.gateEdge) + rect({ ...g, y: g.y + g.h - 2, h: 2 }, COLORS.gateEdge);
const tall = (g, ...rest) => tagRow(g.by, g.any, g.x + g.w / 2, g.y + g.h / 2, 0, 1, ...rest);
const GATES = {
  door: {
    there: g => rect(g, COLORS.gate, ` stroke="${COLORS.gateEdge}" stroke-width="1"`) + upright(g.x + g.w / 2, g.y + 2, g.y + g.h - 2, `stroke="${COLORS.gateEdge}" stroke-width="1"`),
    away: ends, tags: tall,
  },
  grille: {
    there: g => [1.2, g.w - 1.2].map(d => upright(g.x + d, g.y, g.y + g.h, `stroke="${COLORS.gate}" stroke-width="1.6"`)).join("")
      + Array.from({ length: Math.max(0, Math.ceil(g.h / 8) - 1) }, (_, i) => rect({ x: g.x, y: g.y + 7.5 + i * 8, w: g.w, h: 1 }, COLORS.gate)).join(""),
    away: ends, tags: tall,
  },
  bridge: {
    there: g => rect(g, COLORS.bridge, ` opacity="0.75"`) + rect({ ...g, h: 1.4 }, COLORS.bridgeEdge),
    away: g => rect(g, "none", ` stroke="${COLORS.bridge}" stroke-width="0.8" stroke-dasharray="2.5 2.5"`),
    tags: (g, ...rest) => tagRow(g.by, g.any, g.x + g.w / 2, g.y + g.h + 4.6, 1, 0, ...rest),
  },
};
export const gateSvg = (g, there, tags, active) => GATES[g.kind][there ? "there" : "away"](g)
  + (tags.size && g.by.length ? GATES[g.kind].tags(g, tags, active) : "");

export function doorSvg(exit, open, tags = new Map(), active = new Set()) {
  const c = COLORS;
  return `<g transform="translate(${exit.x} ${exit.y})">
    <rect x="-11" y="-28" width="22" height="28" rx="2" fill="${c.doorFrame}"/>
    <rect x="-8.5" y="-25.5" width="17" height="25.5" rx="1" fill="${open ? c.doorOpen : c.doorClosed}"/>
    ${open
      ? `<rect x="-5.5" y="-22.5" width="11" height="22.5" rx="1" fill="#e0f2fe"/>`
      : `<line x1="0" y1="-25.5" x2="0" y2="0" stroke="${c.doorFrame}" stroke-width="1.4"/>`}
    ${tags.size && exit.req.length ? tagRow(exit.req, false, 0, -32.5, 1, 0, tags, active) : `<circle cx="0" cy="-31" r="2" fill="${open ? c.wireOn : c.wireOff}"/>`}
  </g>`;
}

export function cubeSvg(x, y) {
  const c = COLORS;
  return `<g transform="translate(${x} ${y})">
    <rect x="-6" y="-6" width="12" height="12" rx="1.5" fill="${c.cube}" stroke="${c.cubeEdge}" stroke-width="1.2"/>
    <circle r="2.6" fill="${c.cubeCore}"/>
  </g>`;
}

/** `marked`: with the mark of whose it is, when there is more than one player. */
export function portalSvg(p, seat, slot, marked = false) {
  const outer = who(seat).portals[slot];
  const inner = who(seat).inner[slot];
  const horiz = Math.abs(p.ny) > 0.5;
  const rx = horiz ? PORTAL_HALF : 2.8;
  const ry = horiz ? 2.8 : PORTAL_HALF;
  return `<g transform="translate(${p.x + p.nx * 0.8} ${p.y + p.ny * 0.8})">
    <ellipse rx="${rx}" ry="${ry}" fill="${outer}"/>
    <ellipse rx="${rx * 0.65}" ry="${ry * 0.65}" fill="${inner}"/>
    ${marked ? markSvg(seat, p.nx * 1.4, p.ny * 1.4, "#fff", COLORS.visor) : ""}
  </g>`;
}

/** `stride` moves the legs apart while walking: -1 to 1. `me` points out who this screen plays. */
export function playerSvg(b, color, seat, { stride = 0, marked = false, me = false } = {}) {
  const suit = color || who(seat).suit;
  const dir = b.face >= 0 ? 1 : -1;
  return `<g transform="translate(${b.x} ${b.y})">
    <rect x="-4" y="3" width="3" height="${6 - Math.max(0, stride) * 2}" rx="1" fill="${COLORS.visor}"/>
    <rect x="1" y="3" width="3" height="${6 + Math.min(0, stride) * 2}" rx="1" fill="${COLORS.visor}"/>
    <rect x="-4.5" y="-4" width="9" height="8" rx="2" fill="${suit}" stroke="${COLORS.visor}" stroke-width="0.9"/>
    <circle cx="0" cy="-6.8" r="3.4" fill="${suit}" stroke="${COLORS.visor}" stroke-width="0.9"/>
    <rect x="${dir > 0 ? 0.5 : -3.2}" y="-7.8" width="2.7" height="2" rx="0.6" fill="${COLORS.visor}"/>
    <rect x="${dir > 0 ? 2 : -8}" y="-2.2" width="6" height="2.4" rx="1" fill="#475569"/>
    ${marked ? markSvg(seat, -dir, 0.4, "#fff", COLORS.visor) : ""}${marked && me ? `<path d="M-3 -16.5H3L0 -12.5z" fill="${COLORS.visor}"/>` : ""}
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
  open: { ms: 300, draw: (e, k) => ring(e, who(e.seat).portals[e.slot], 6 + k * 12, k) },
  fizzle: { ms: 350, draw: (e, k) => specks(e, who(e.seat).portals[e.slot], k) },
  dissolve: { ms: 500, draw: (e, k) => specks(e, COLORS.fizzler, k) },
  pad: { ms: 300, draw: (e, k) => ring(e, COLORS.pad, 5 + k * 12, k) },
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
  portal0: (seat, marked) => portalSvg({ x: 0, y: 0, nx: 0, ny: 0 }, seat, 0, marked),
  portal1: (seat, marked) => portalSvg({ x: 0, y: 0, nx: 0, ny: 0 }, seat, 1, marked),
  cube: () => `<g transform="scale(1.35)">${cubeSvg(0, 0)}</g>`,
  reset: () => `<path d="M6.5 -3.5A7.2 7.2 0 1 0 7.2 1.5" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M9.5 -9V-1.5H2z" fill="${INK}"/>`,
  mouse0: () => mouse(0),
  mouse1: () => mouse(1),
};
export const pic = (id, seat = 0, marked = false) => `<svg class="pt-pic" viewBox="-12 -12 24 24" aria-hidden="true">${PICS[id](seat, marked)}</svg>`;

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
  ${playerSvg({ x: 23, y: 49, face: -1 }, PLAYERS[0].suit, 0)}
  ${buttonSvg({ x: 77, y: 58 }, true)}${cubeSvg(77, 48.5)}
</svg>`;
