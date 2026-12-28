// Cantigas de Amigo's pictures, flat shapes on a 24×24 grid, one entry each: the parts, the drums, and the
// buttons. The card icon, the squares' labels, the lanes and the buttons all draw from here.
import { PARTS } from "./music.js";

const INK = "#1d2233", WOOD = "#b8763e", PALE = "#f3ead8", GOLD = "#f2c233", STEEL = "#aab2c4", RED = "#e0392f";
const c = id => PARTS[id].color;
const plate = (y, w, col = GOLD) => `<path d="M${12 - w} ${y + 1.5}L12 ${y - 2}l${w} 3.5-${w} 1.5z" fill="${col}"/>`;
const pole = `<path d="M11 7h2v14h-2z" fill="${STEEL}"/><path d="M6 20h12v2H6z" fill="${STEEL}"/>`;
const drum = (x, y, w, h, col) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${col}"/><path d="M${x - 1} ${y - 2}h${w + 2}v3h-${w + 2}zM${x - 1} ${y + h - 1}h${w + 2}v2h-${w + 2}z" fill="${STEEL}"/>`;

export const ART = {
  // the parts
  drums:  `${drum(4, 11, 16, 9, c("drums"))}<path d="M3 2l9 7M21 2l-9 7" stroke="${WOOD}" stroke-width="2" stroke-linecap="round"/>`,
  chords: `<rect x="2" y="4" width="20" height="16" rx="2" fill="${c("chords")}"/><path d="M4 8h16v10H4z" fill="#fff"/><path d="M8 8h1v10H8zM12 8h1v10h-1zM16 8h1v10h-1z" fill="${STEEL}"/><path d="M7 8h3v6H7zM11 8h3v6h-3zM15 8h3v6h-3z" fill="${INK}"/>`,
  bass:   `<path d="M13 9l6-7 3 2-6 8z" fill="${INK}"/><path d="M4 12c2-3 4-1 6-3s4 1 5 3-2 3-3 5-1 5-5 5-6-6-3-10z" fill="${c("bass")}"/><circle cx="8" cy="16" r="2" fill="${PALE}"/><path d="M8 16L19 4" stroke="${PALE}" stroke-width="1"/>`,
  melody: `<path d="M9 3l12-1v4L11 7v11H9z" fill="${c("melody")}"/><path d="M19 4h2v11h-2z" fill="${c("melody")}"/><ellipse cx="7.5" cy="18.5" rx="3.8" ry="3" fill="${c("melody")}"/><ellipse cx="17.5" cy="15.5" rx="3.8" ry="3" fill="${c("melody")}"/>`,
  plan:   `<path d="M2 5h9v4H2zM13 5h9v4h-9z" fill="${c("plan")}"/><path d="M2 11h5v4H2zM9 11h13v4H9z" fill="${c("bass")}"/><path d="M6 17h16v4H6z" fill="${c("drums")}"/>`,
  // the whole song: a cassette
  whole:  `<rect x="1" y="4" width="22" height="16" rx="2" fill="#c2447e"/><path d="M4 7h16v7H4z" fill="${PALE}"/><circle cx="8.5" cy="10.5" r="2.2" fill="${INK}"/><circle cx="15.5" cy="10.5" r="2.2" fill="${INK}"/><path d="M7 16h10l1.5 4h-13z" fill="${INK}"/>`,
  // the drums
  kick:   `<circle cx="12" cy="12" r="10" fill="${RED}"/><circle cx="12" cy="12" r="7.5" fill="${PALE}"/><circle cx="12" cy="12" r="2.5" fill="${INK}"/>`,
  snare:  drum(4, 9, 16, 8, PALE) + `<path d="M7 12l2 3 2-3 2 3 2-3 2 3" stroke="${INK}" stroke-width="1.3" fill="none"/>`,
  clap:   `<path d="M3 14l6-9 4 3-1 3 5-4 3 4-7 9c-4 3-9 0-10-6z" fill="#f0b48a"/><path d="M15 2l-1 3M19 3l-2 2M22 7l-3 .5" stroke="${GOLD}" stroke-width="2" stroke-linecap="round"/>`,
  rim:    drum(4, 12, 16, 7, PALE) + `<path d="M2 5l18 6" stroke="${WOOD}" stroke-width="2.6" stroke-linecap="round"/>`,
  tom:    drum(5, 7, 14, 12, c("bass")),
  hat:    `${pole}${plate(8, 10)}<path d="M2 11.5l10 3 10-3-10-1.5z" fill="#d49a12"/>`,
  open:   `${pole}${plate(4, 10)}<path d="M2 12.5l10 3 10-3-10-1.5z" fill="#d49a12"/>`,
  shaker: `<rect x="7" y="2" width="10" height="20" rx="5" fill="${c("plan")}"/><path d="M7 9h10v2H7zM7 14h10v2H7z" fill="${PALE}"/>`,
  bell:   `<path d="M8 6h8l4 14H4z" fill="${STEEL}"/><path d="M10 2h4v4h-4z" fill="${INK}"/><path d="M4 18h16v2H4z" fill="#7e879c"/>`,
  crash:  `${pole}<path d="M1 10L12 4l11 2-11 5z" fill="${GOLD}"/><circle cx="12" cy="6.5" r="1.8" fill="#d49a12"/>`,
  // the tempo: a metronome, slower, faster, and back to the style's own
  tempo:  `<path d="M9 2h6l5 20H4z" fill="${WOOD}"/><path d="M6.3 14h11.4l1.6 6H4.7z" fill="${PALE}"/><path d="M12 17L18 5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><circle cx="16.2" cy="8.6" r="2.4" fill="${GOLD}"/>`,
  slower: `<path d="M4 10h16v4H4z" fill="currentColor"/>`,
  faster: `<path d="M4 10h6V4h4v6h6v4h-6v6h-4v-6H4z" fill="currentColor"/>`,
  back:   `<path d="M7 8h7a5 5 0 0 1 0 10H8" stroke="currentColor" stroke-width="3.4" fill="none"/><path d="M9 2v12L2 8z" fill="currentColor"/>`,
  // the plan's chorus row, and the buttons
  chorus: `<path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21.1l1.4-7L2 9.3l7-.8z" fill="${GOLD}"/>`,
  play:   `<path d="M6 3l15 9-15 9z" fill="currentColor"/>`,
  stop:   `<path d="M5 5h14v14H5z" fill="currentColor"/>`,
  sound:  `<path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  mute:   `<path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  tick:   `<path d="M4 13l5 5L20 6" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
};
export const art = id => `<svg class="cg-art" viewBox="0 0 24 24" aria-hidden="true">${ART[id]}</svg>`;

// The card: three lanes of a song in their parts' colours, and the melody's note on top.
const LANES = [["chords", "10010"], ["bass", "01101"], ["drums", "11011"]];
export const icon = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="7" fill="${PALE}"/>${
  LANES.map(([part, on], y) => [...on].map((v, x) => `<rect x="${5.5 + x * 7.6}" y="${22 + y * 7.4}" width="6.6" height="6.4" rx="1.2" fill="${+v ? c(part) : "#d8cfbc"}"/>`).join("")).join("")
}<g transform="translate(14 2) scale(.8)">${ART.melody}</g></svg>`;
