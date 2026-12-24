// Minhocas' pictures. ITEMS holds one drawing per weapon (the keys of weapons.js) and per thing in
// flight, each on a 10×10 tile and facing right; the picker, the rules, the worm's grip, the shots on the
// board and the card icon all draw from it. BUTTONS are the signs of the touch controls and the keys, on the same tile.
import { THEMES } from "./themes.js";

const STEEL = "#5b6470", DARK = "#333a44", WOOD = "#b9793f", RED = "#d6453d", GREEN = "#4f7d3a", CREAM = "#f6ecd2", YELLOW = "#f2b632";

export const ITEMS = {
  bazooka: `<rect x="0.5" y="3.6" width="7" height="2.8" rx=".5" fill="${GREEN}"/><path d="M7.5 3.8 9.7 5 7.5 6.2z" fill="${RED}"/><rect x="2.6" y="6.2" width="1.3" height="2.2" fill="${DARK}"/><rect x="0" y="3.2" width="1.2" height="3.6" rx=".3" fill="${DARK}"/>`,
  grenade: `<circle cx="5" cy="6" r="3.3" fill="${GREEN}"/><path d="M2 5h6v1.6H2z" fill="#3a6129"/><rect x="4" y="1.4" width="2" height="1.8" fill="${STEEL}"/><path d="M6 1.4h2.4v1H7v2.2H6z" fill="${DARK}"/>`,
  cluster: `<circle cx="5" cy="6" r="3.3" fill="${YELLOW}"/><circle cx="3.6" cy="5.4" r=".9" fill="${RED}"/><circle cx="6.4" cy="5.4" r=".9" fill="${RED}"/><circle cx="5" cy="7.6" r=".9" fill="${RED}"/><rect x="4" y="1.4" width="2" height="1.8" fill="${STEEL}"/>`,
  shotgun: `<rect x="3" y="3.4" width="7" height="1.6" fill="${STEEL}"/><rect x="4.6" y="5" width="3" height="1" rx=".4" fill="${WOOD}"/><path d="M0 5 3 3.2h1.4V5.6H3L.6 7.6z" fill="${WOOD}"/>`,
  dynamite: `<rect x="1.8" y="3.4" width="1.9" height="5.6" rx=".4" fill="${RED}"/><rect x="4" y="3.4" width="1.9" height="5.6" rx=".4" fill="${RED}"/><rect x="6.2" y="3.4" width="1.9" height="5.6" rx=".4" fill="${RED}"/><rect x="1.4" y="5.4" width="7.1" height="1.3" fill="${CREAM}"/><path d="M5 3.4V2l1.6-1" fill="none" stroke="${DARK}" stroke-width=".5"/><circle cx="6.9" cy=".9" r=".8" fill="${YELLOW}"/>`,
  bat: `<path d="M1 8.6 2 9.6 9.4 3.4A1.9 1.9 0 0 0 6.8.8z" fill="${WOOD}"/><path d="M1 8.6 2 9.6 3.6 8.2 2.4 7z" fill="${DARK}"/>`,
  strike: `<path d="M0 3.4 2 3l1 .8h5.4L10 5H1.4z" fill="${STEEL}"/><path d="M4 4.2 2.6 1.4h1.2L6.4 4.2z" fill="${DARK}"/><path d="M3 6.2h1.4v1.6L3.7 9 3 7.8zM6 6.2h1.4v1.6L6.7 9 6 7.8z" fill="${RED}"/>`,
  teleport: `<ellipse cx="5" cy="8" rx="4" ry="1.4" fill="#4a8fd0"/><ellipse cx="5" cy="8" rx="2.4" ry=".7" fill="#cfe6fb"/><path d="M5 .8 7.4 3.6H6V6.8H4V3.6H2.6z" fill="#7a4fb0"/>`,
  rocket: `<rect x="2" y="3.7" width="4.8" height="2.6" fill="${CREAM}"/><path d="M6.8 3.7 9.6 5 6.8 6.3z" fill="${RED}"/><path d="M3 3.7 1 1.9V8.1L3 6.3z" fill="${STEEL}"/>`,
  bomblet: `<circle cx="5" cy="5" r="2.6" fill="${RED}"/><rect x="2.6" y="4.4" width="4.8" height="1.2" fill="${YELLOW}"/>`,
};

const line = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
export const BUTTONS = {
  left: `<path d="M7 1.6v6.8L2 5z" fill="currentColor"/>`,
  right: `<path d="M3 1.6v6.8L8 5z" fill="currentColor"/>`,
  up: `<path d="M1.6 7h6.8L5 2z" fill="currentColor"/>`,
  down: `<path d="M1.6 3h6.8L5 8z" fill="currentColor"/>`,
  jump: line("M1.4 8.4C2.4 3.4 5.4 1.8 8 4.6M8.4 1.8V5H5.4"),
  flip: line("M8 8.6C9 2 3 .6 2.6 4.6M.9 3 2.6 5 4.6 3.4"),
  fire: `<circle cx="5" cy="5" r="2" fill="currentColor"/>` + line("M5 .9v1.6M5 7.5v1.6M.9 5h1.6M7.5 5h1.6"),
  enter: line("M8.6 1.8V5.6H1.8M4 3.4 1.8 5.6 4 7.8"),
  erase: line("M3.4 1.8H9.2V8.2H3.4L.8 5zM4.6 3.8 7 6.2M7 3.8 4.6 6.2"),
  mouse: `<path d="M2.2 4.8V4A2.8 2.8 0 0 1 5 1.2V4.8z" fill="currentColor"/><rect x="2.2" y="1.2" width="5.6" height="7.8" rx="2.8" fill="none" stroke="currentColor" stroke-width=".9"/>`,
  end: line("M2 5.2 4.2 7.6 8.2 2.6"),
  center: `<circle cx="5" cy="5" r="1.4" fill="currentColor"/>` + line("M1 3.2V1h2.2M6.8 1H9v2.2M9 6.8V9H6.8M3.2 9H1V6.8"),
};

const tile = table => (k, cls = "") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${table[k]}</svg>`;
export const itemSvg = tile(ITEMS), buttonSvg = tile(BUTTONS);
// An item on the board, `size` across, its middle at (0, 0).
export const item = (k, size) => `<g transform="scale(${size / 10}) translate(-5 -5)">${ITEMS[k]}</g>`;

// An earthworm looping along, its belly at (0, 0), facing right, about 16 tall: ringed brown body, the
// saddle every grown earthworm has in its team's colour, and a leaf for a hat.
const SKIN = "#a9604a", RING = "#8a4938";
export const worm = color => `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="M-8-2.4C-5-2.4-5-6.8-1.6-6.8S1.6-2.6 4-3.2 5.6-8 5.4-11" stroke="${SKIN}" stroke-width="4.8"/>
<path d="M-6.3-5.2-5-1M2.2-6 3-1.2M3.4-7.6 7.9-7.2" stroke="${RING}" stroke-width=".7" stroke-linecap="butt"/>
<path d="M-3.2-6.6-.2-6.6" stroke="${color}" stroke-width="5.8" stroke-linecap="butt"/></g>
<circle cx="5.7" cy="-11.6" r="2.9" fill="${SKIN}"/><circle cx="7.1" cy="-12" r=".8" fill="#24160f"/>
<path d="M5-14C1.6-13.6.6-15.6.4-17 3.4-17.6 5.6-16.4 5-14z" fill="${GREEN}"/>`;

// The instant replay's own (broadcast.js): the umpire, its foam hand up, the ball of the wipe, and the
// star behind the call, in the call's colour.
const spikes = Array.from({ length: 36 }, (_, i) => { const a = i * Math.PI / 18, r = i % 2 ? 37 : i % 4 ? 50 : 46; return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`; }).join("L");
export const props = {
  umpire: `<svg viewBox="-16 -30 34 32" aria-hidden="true"><g class="mn-tv-hand"><path d="M-11-4V-16" stroke="${SKIN}" stroke-width="2.4" stroke-linecap="round"/><path d="M-15.4-21.6a1.3 1.3 0 0 1 2.6 0V-20.4H-12V-22.6A1.4 1.4 0 0 1-10.6-24H-9V-29.4a1.5 1.5 0 0 1 3 0V-17.5A2 2 0 0 1-8-15.5H-12.4A3 3 0 0 1-15.4-18.5z" fill="${YELLOW}" stroke="${DARK}" stroke-width=".6"/></g>
${worm(DARK)}<path d="M2-13.2A3.8 3.8 0 0 1 9.2-13.6L12.4-13V-12.2H2z" fill="${DARK}"/><path d="M6.4-12.2H9.6V-8.4H6.4M8-12.2V-8.4M6.4-10.3H9.6" fill="none" stroke="${CREAM}" stroke-width=".55"/></svg>`,
  ball: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="${CREAM}" stroke="${DARK}" stroke-width="2"/><path d="M20 12C40 34 40 66 20 88M80 12C60 34 60 66 80 88" fill="none" stroke="${RED}" stroke-width="2.6"/><path d="M20 12C40 34 40 66 20 88M80 12C60 34 60 66 80 88" fill="none" stroke="${RED}" stroke-width="11" stroke-dasharray="1.8 5"/></svg>`,
  burst: `<svg class="mn-tv-burst" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${spikes}z" fill="${YELLOW}"/><path d="M${spikes}z" fill="var(--call)" transform="translate(50 50) scale(.88) translate(-50 -50)"/></svg>`,
};

const T = THEMES[0].colors;
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true"><rect width="64" height="48" rx="4" fill="${T.sky}"/>
<path d="M0 34C10 26 20 27 27 33A8 8 0 0 0 42 33C48 27 56 25 64 28V48H0z" fill="${T.soil}"/>
<path d="M0 34C10 26 20 27 27 33L25.6 35.6C19 30 10 29 0 37.4zM42 33C48 27 56 25 64 28V31C56 28 49 30 43.4 35.4z" fill="${T.top}"/>
<path d="M0 44H64V48H0z" fill="${T.water}"/>
<g transform="translate(13 30.4) scale(1.15)">${worm("#e08a2c")}</g><g transform="translate(53 28.4) scale(-1.15 1.15)">${worm("#3f77c9")}</g>
<path d="M23 14C25 9 28 6.5 31 6" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="1.5 2.5" stroke-linecap="round"/>
<g transform="translate(37 7) rotate(18)">${item("rocket", 10)}</g></svg>`;
