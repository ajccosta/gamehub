// Hive's bug pictures, each a few flat shapes on a 10×10 grid in the bug's colour. Legs, heads and
// stripes are drawn in currentColor, so they read dark on a light tile and light on a dark one. The
// card icon, the tiles on the board and the hand all draw from BUG_ART.

const legs = (pairs, d) => `<path d="${pairs.map(([y, dy]) => `M5 ${y}L${5 - d} ${y + dy}M5 ${y}L${5 + d} ${y + dy}`).join("")}" stroke="currentColor" stroke-width=".55" stroke-linecap="round" fill="none"/>`;

export const BUG_ART = {
  queen: `<ellipse cx="3.3" cy="4" rx="1.9" ry="1.1" fill="#d9e9f2" transform="rotate(-30 3.3 4)"/>
    <ellipse cx="6.7" cy="4" rx="1.9" ry="1.1" fill="#d9e9f2" transform="rotate(30 6.7 4)"/>
    <ellipse cx="5" cy="6" rx="1.9" ry="2.9" fill="#eab21b"/>
    <path d="M3.3 5.3h3.4M3.2 6.9h3.6" stroke="currentColor" stroke-width=".7"/><circle cx="5" cy="2.6" r="1" fill="currentColor"/>`,
  beetle: `${legs([[4.5, -1], [6, 0], [7.5, 1]], 3.3)}<circle cx="5" cy="2.4" r="1.1" fill="currentColor"/>
    <ellipse cx="5" cy="6" rx="2.6" ry="3.1" fill="#8656b8"/><path d="M5 3v6" stroke="currentColor" stroke-width=".5"/>`,
  hopper: `<path d="M3.9 5.4 1.6 3.2 2.3 8.8M6.1 5.4 8.4 3.2 7.7 8.8" stroke="currentColor" stroke-width=".6" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
    <path d="M4.4 2 3.4.8M5.6 2 6.6.8" stroke="currentColor" stroke-width=".4" stroke-linecap="round"/>
    <ellipse cx="5" cy="5.6" rx="1.4" ry="3.6" fill="#47a03a"/><circle cx="5" cy="2.2" r=".9" fill="#2f7a25"/>`,
  spider: `<path d="${[[3, -1.6], [4, -.4], [5, .8], [6, 2]].map(([y, dy]) => `M5 4.6L${2.6} ${y}L${1} ${y + dy}M5 4.6L${7.4} ${y}L${9} ${y + dy}`).join("")}" stroke="currentColor" stroke-width=".5" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
    <circle cx="5" cy="6.3" r="1.9" fill="#9a4a24"/><circle cx="5" cy="3.6" r="1.2" fill="#9a4a24"/>`,
  ant: `${legs([[4.4, -1.6], [4.4, 0], [4.4, 1.6]], 3)}<circle cx="5" cy="2.2" r="1" fill="#2f6fc0"/>
    <ellipse cx="5" cy="4.4" rx=".9" ry="1.1" fill="#2f6fc0"/><ellipse cx="5" cy="7.2" rx="1.6" ry="1.9" fill="#2f6fc0"/>`,
  mosquito: `${legs([[4.6, -2.8], [5, 1.6], [5.4, 3.6]], 4)}<ellipse cx="3.4" cy="4.3" rx="1.8" ry=".8" fill="#d9e9f2" transform="rotate(-25 3.4 4.3)"/>
    <ellipse cx="6.6" cy="4.3" rx="1.8" ry=".8" fill="#d9e9f2" transform="rotate(25 6.6 4.3)"/>
    <ellipse cx="5" cy="5.8" rx=".9" ry="2.6" fill="#8c929c"/><circle cx="5" cy="2.8" r=".8" fill="#8c929c"/><path d="M5 2V.6" stroke="currentColor" stroke-width=".4" stroke-linecap="round"/>`,
  ladybug: `<circle cx="5" cy="5.6" r="3.2" fill="#d8382e"/><path d="M3.1 3.3a2.2 2 0 0 1 3.8 0z" fill="currentColor"/>
    <path d="M5 3.3v5.5" stroke="currentColor" stroke-width=".45"/>
    <g fill="currentColor"><circle cx="3.5" cy="5.2" r=".6"/><circle cx="6.5" cy="5.2" r=".6"/><circle cx="3.8" cy="7.2" r=".55"/><circle cx="6.2" cy="7.2" r=".55"/></g>`,
};

// The six corners of a pointy-topped hexagon of circumradius r around (cx, cy).
export const hexPoints = (cx, cy, r) => Array.from({ length: 6 }, (_, i) => {
  const a = Math.PI / 180 * (60 * i - 30);
  return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
}).join(" ");

// The tile colours: the light set and the dark set, as in the boxed game.
export const SIDES = [{ fill: "#f3ecdc", ink: "#2b2520" }, { fill: "#2d2926", ink: "#f3ecdc" }];

// A bug on its tile as a small picture, for the hand and the card.
export function tile(bug, seat, { cls = "hv-chip" } = {}) {
  const s = SIDES[seat];
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" style="color:${s.ink}">
    <polygon points="${hexPoints(12, 12, 11.4)}" fill="${s.fill}" stroke="${s.ink}" stroke-opacity=".35" stroke-width=".8"/>
    <svg x="4.5" y="4.5" width="15" height="15" viewBox="0 0 10 10">${BUG_ART[bug]}</svg></svg>`;
}
