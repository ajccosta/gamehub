// Snakes and Ladders' pictures, flat and simple. The card icon, the board, the dice in the panel and
// the die on each move's target all draw from here, so a snake, a ladder or a die looks the same
// everywhere. Snakes and ladders are drawn between two square centres, in board squares (1 = a square).

export const SQUARES = ["#f6ecd2", "#e8d4a2"];
export const SNAKE_COLORS = ["#3f9b4a", "#d8483c", "#7d55c7", "#e8862a", "#2a8fb8"];
const LADDER = "#9c6630";

const f = x => +x.toFixed(3);

// A snake with its head on (x1, y1) and tail on (x2, y2): a wavy body, a head with two eyes.
export function snake(x1, y1, x2, y2, color) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, wx = -dy / L, wy = dx / L;
  const waves = Math.max(1, Math.round(L / 1.3)), m = 12 * waves, pts = [];
  for (let i = 0; i <= m; i++) {
    const t = i / m, a = 0.26 * Math.sin(Math.PI * waves * t) * (1 - 0.4 * t);
    pts.push(`${f(x1 + dx * t + wx * a)} ${f(y1 + dy * t + wy * a)}`);
  }
  const ux = dx / L, uy = dy / L, ex = (s) => `${f(x1 + wx * 0.08 * s + ux * 0.04)}`, ey = (s) => `${f(y1 + wy * 0.08 * s + uy * 0.04)}`;
  return `<g class="snake"><path d="M${pts.join("L")}" fill="none" stroke="${color}" stroke-width=".2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${pts.join("L")}" fill="none" stroke="rgb(0 0 0 / .22)" stroke-width=".07" stroke-dasharray=".08 .14" stroke-linecap="round"/>
    <path d="M${f(x1)} ${f(y1)}l${f(-ux * .26)} ${f(-uy * .26)}" stroke="#d8303a" stroke-width=".035" stroke-linecap="round"/>
    <circle cx="${f(x1)}" cy="${f(y1)}" r=".17" fill="${color}"/>
    <circle cx="${ex(1)}" cy="${ey(1)}" r=".045" fill="#fff"/><circle cx="${ex(-1)}" cy="${ey(-1)}" r=".045" fill="#fff"/></g>`;
}

// A ladder from (x1, y1) to (x2, y2): two rails and evenly spaced rungs.
export function ladder(x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, wx = -dy / L * 0.16, wy = dx / L * 0.16;
  const rungs = Math.max(2, Math.round(L / 0.3)), out = [];
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs, x = x1 + dx * t, y = y1 + dy * t;
    out.push(`M${f(x - wx)} ${f(y - wy)}L${f(x + wx)} ${f(y + wy)}`);
  }
  return `<g class="ladder" stroke="${LADDER}" stroke-linecap="round"><path d="${out.join("")}" stroke-width=".05"/>
    <path d="M${f(x1 - wx)} ${f(y1 - wy)}L${f(x2 - wx)} ${f(y2 - wy)}M${f(x1 + wx)} ${f(y1 + wy)}L${f(x2 + wx)} ${f(y2 + wy)}" stroke-width=".065"/></g>`;
}

// A die showing v (1–6) on a 10×10 tile; null draws it blank.
const PIPS = { 1: [[5, 5]], 2: [[3, 3], [7, 7]], 3: [[3, 3], [5, 5], [7, 7]], 4: [[3, 3], [7, 3], [3, 7], [7, 7]],
  5: [[3, 3], [7, 3], [5, 5], [3, 7], [7, 7]], 6: [[3, 2.8], [7, 2.8], [3, 5], [7, 5], [3, 7.2], [7, 7.2]] };
export function die(v, cls = "sl-die-ico") {
  return `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y=".5" width="9" height="9" rx="2" fill="#fff" stroke="#3a3a3a" stroke-width=".6"/>
    ${(PIPS[v] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".95" fill="#2b2b2b"/>`).join("")}</svg>`;
}

// The card icon: a corner of the board with a ladder up and a snake down.
export const ICON = `<svg viewBox="0 0 3 3" aria-hidden="true"><rect width="3" height="3" rx=".35" fill="${SQUARES[0]}"/>
  ${[[1, 0], [0, 1], [2, 1], [1, 2]].map(([c, r]) => `<rect x="${c}" y="${r}" width="1" height="1" fill="${SQUARES[1]}"/>`).join("")}
  ${ladder(0.55, 2.5, 1.45, 0.5)}${snake(2.45, 0.55, 2.3, 2.5, SNAKE_COLORS[0])}</svg>`;
