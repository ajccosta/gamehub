// Setúbal's pictures: every card drawn flat on a 10×14 grid. The card icon, the players' rows, the
// deck, the action buttons and the rules all draw from CARDS, so a card looks the same everywhere and
// a new kind is one entry.
import { KINDS } from "./rules.js";
import { scope } from "../../i18n.js";

const { msg, tr } = scope("setubal");

// Numbers in a wheel of colours, the modifiers on gold, the actions each on their own.
const HUES = ["#8a8f9c", "#7a5c3e", "#c0392b", "#d35400", "#e0a100", "#7cab2e", "#2e9e5b", "#169c9c",
  "#2f7fd0", "#4a5bd4", "#7d4fc9", "#b8429b", "#d6336c"];
const GOLD = "#f4c542", GOLD_INK = "#7a5300";

// The glyphs drawn on action cards, centred on (5, 7.4).
const GLYPHS = {
  // A snowflake: three bars with little branches.
  freeze: `<g stroke="#1f6fb2" stroke-width=".7" stroke-linecap="round">${[0, 60, 120].map(a =>
    `<g transform="rotate(${a} 5 7.4)"><path d="M5 4.2v6.4"/><path d="M4.1 4.9 5 5.7 5.9 4.9M4.1 9.9 5 9.1 5.9 9.9" fill="none"/></g>`).join("")}</g>`,
  // Three cards fanned out.
  flip3: [-18, 0, 18].map(a => `<rect x="3.6" y="4.9" width="2.8" height="4" rx=".5" fill="#fff" stroke="#7a3db8" stroke-width=".45" transform="rotate(${a} 5 10.4)"/>`).join(""),
  // A heart.
  second: `<path d="M5 10.2C2.2 8.2 2.6 5 4.1 5c.6 0 .9.4.9.9 0-.5.3-.9.9-.9 1.5 0 1.9 3.2-.9 5.2z" fill="#d6336c"/>`,
};

// Each kind: background, ink, and the big label or a glyph. `name` is what the card is called.
export const CARDS = Object.fromEntries(KINDS.map(k => {
  if (typeof k === "number") return [k, { bg: "#fffaf0", ink: HUES[k], label: String(k), name: String(k) }];
  if (k[0] === "+" || k === "x2") return [k, { bg: GOLD, ink: GOLD_INK, label: k === "x2" ? "×2" : k, name: k === "x2" ? "×2" : k }];
  return [k, {
    freeze: { bg: "#dff1ff", ink: "#1f6fb2", glyph: GLYPHS.freeze, name: msg("Freeze") },
    flip3: { bg: "#f1e6ff", ink: "#7a3db8", glyph: GLYPHS.flip3, name: msg("Flip Three") },
    second: { bg: "#ffe3ec", ink: "#d6336c", glyph: GLYPHS.second, name: msg("Second Chance") },
  }[k]];
}));
export const cardName = c => tr(CARDS[c].name);

// A card's shapes on the 10×14 grid (no <svg>), for placing inside other pictures.
export function cardShapes(c) {
  const d = CARDS[c], size = d.label && d.label.length > 2 ? 4.6 : 6;
  const corner = d.label ? `<text x="1.4" y="2.6" font-size="2" font-weight="800" fill="${d.ink}">${d.label}</text>` : "";
  const mid = d.label ? `<text x="5" y="${7.2 + size * .36}" font-size="${size}" font-weight="800" text-anchor="middle" fill="${d.ink}">${d.label}</text>` : d.glyph;
  return `<rect x=".3" y=".3" width="9.4" height="13.4" rx="1.4" fill="${d.bg}" stroke="${d.ink}" stroke-opacity=".55" stroke-width=".5"/>${corner}${mid}`;
}
// The back: a gold heptagon on navy, seven sides for seven numbers.
const HEPTAGON = Array.from({ length: 7 }, (_, i) => {
  const a = -Math.PI / 2 + i * 2 * Math.PI / 7;
  return `${(5 + 3 * Math.cos(a)).toFixed(2)} ${(7 + 3 * Math.sin(a)).toFixed(2)}`;
}).join("L");
export const backShapes = `<rect x=".3" y=".3" width="9.4" height="13.4" rx="1.4" fill="#243b6b" stroke="#16264a" stroke-width=".5"/>
  <rect x="1.3" y="1.3" width="7.4" height="11.4" rx=".8" fill="none" stroke="${GOLD}" stroke-opacity=".5" stroke-width=".3"/>
  <path d="M${HEPTAGON}Z" fill="${GOLD}"/><text x="5" y="8.4" font-size="3.6" font-weight="800" text-anchor="middle" fill="#243b6b">7</text>`;

const svg = (inner, cls) => `<svg class="${cls}" viewBox="0 0 10 14" aria-hidden="true">${inner}</svg>`;
export const card = (c, cls = "sb-card") => svg(cardShapes(c), cls);
export const back = (cls = "sb-card") => svg(backShapes, cls);
// A few cards in a line of the rules (index.js) and its translations (lang/).
export const row = cards => `<span class="sb-rule-cards">${cards.map(c => card(c, "sb-card small")).join("")}</span>`;

// The card icon: a hand of four cards fanned out, the deck behind.
export const icon = `<svg viewBox="0 0 30 22" aria-hidden="true">
  <g transform="translate(1.2 3.4) rotate(-8 5 7)">${backShapes}</g>
  ${[3, 12, 7, "freeze"].map((c, i) => `<g transform="translate(${8.5 + i * 3.6} ${4.2 + Math.abs(i - 1.5) * .9}) rotate(${(i - 1.5) * 12} 5 13)">${cardShapes(c)}</g>`).join("")}</svg>`;
