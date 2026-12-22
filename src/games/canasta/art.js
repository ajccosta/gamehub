// Canasta's card pictures: a plain paper card with the rank in the corner and the suit drawn as one
// flat shape on a 10×10 grid, the jokers a two-colour star, the back a blue card with a diamond. The
// card icon, the hand, the melds, the pile and the red 3s all draw from SUITS, JOKER_ART and card().
// Nothing here is Canasta's own: any game with a standard deck can draw from it.
import { scope } from "../../i18n.js";

const { t } = scope("canasta");

export const SUITS = [
  { name: "clubs", sym: "♣", ink: "#1f2633",
    art: `<circle cx="5" cy="3" r="1.95"/><circle cx="2.85" cy="6.1" r="1.95"/><circle cx="7.15" cy="6.1" r="1.95"/><path d="M4.5 5.5 3.7 9.3h2.6L5.5 5.5z"/>` },
  { name: "diamonds", sym: "♦", ink: "#c7362c", art: `<path d="M5 .7 8.5 5 5 9.3 1.5 5z"/>` },
  { name: "hearts", sym: "♥", ink: "#c7362c",
    art: `<path d="M5 9.2 1.3 5.2a2.3 2.3 0 0 1 3.7-2.9 2.3 2.3 0 0 1 3.7 2.9z"/>` },
  { name: "spades", sym: "♠", ink: "#1f2633",
    art: `<path d="M5 .7c2 2.5 4.3 3.8 4.3 5.7a2.1 2.1 0 0 1-3.8 1.1l.9 1.8H3.6l.9-1.8A2.1 2.1 0 0 1 .7 6.4C.7 4.5 3 3.2 5 .7z"/>` },
];
export const JOKER_ART = `<path d="M5 .6 6.3 3.7 9.6 4 7.1 6.2 7.9 9.4 5 7.7 2.1 9.4 2.9 6.2.4 4 3.7 3.7z" fill="#7b4bb7"/><circle cx="5" cy="5.4" r="1.5" fill="#e8b322"/>`;
const PAPER = "#fbf7ee", EDGE = "#c9c1ae", BACK = "#2f5f9e";
const RANKS = ["★", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

// A card face as SVG markup: rank 1 (ace) … 13 (king) of suit 0–3 (♣ ♦ ♥ ♠), or rank 0 for a joker.
// It's 50 × 70; size it with CSS.
export function face(r, s) {
  const ink = r === 0 ? "#7b4bb7" : SUITS[s].ink, pip = r === 0 ? JOKER_ART : `<g fill="${ink}">${SUITS[s].art}</g>`;
  const label = `<text x="5" y="16" font-size="${r === 10 ? 13 : 15}" font-weight="800" fill="${ink}" font-family="system-ui, sans-serif">${RANKS[r]}</text>`;
  const small = r === 0 ? "" : `<svg x="5.5" y="19" width="9" height="9" viewBox="0 0 10 10"><g fill="${ink}">${SUITS[s].art}</g></svg>`;
  // Court cards wear a flat crown over the suit.
  const crown = r >= 11 ? `<path d="M19 30l4 5 4-7 4 7 4-5v8H19z" fill="#e8b322"/>` : "";
  const big = r >= 11 ? `<svg x="17" y="39" width="22" height="22" viewBox="0 0 10 10">${pip}</svg>` : `<svg x="15" y="25" width="28" height="28" viewBox="0 0 10 10">${pip}</svg>`;
  return `<svg viewBox="0 0 50 70" aria-hidden="true"><rect x="1" y="1" width="48" height="68" rx="5" fill="${PAPER}" stroke="${EDGE}" stroke-width="1.5"/>${label}${small}${crown}${big}</svg>`;
}
export const back = () => `<svg viewBox="0 0 50 70" aria-hidden="true"><rect x="1" y="1" width="48" height="68" rx="5" fill="${BACK}" stroke="#fff" stroke-width="2"/><rect x="6" y="6" width="38" height="58" rx="3" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"/><path d="M25 18 36 35 25 52 14 35z" fill="#fff" fill-opacity=".85"/></svg>`;

// The card number used by the rules (deck * 52 + suit * 13 + rank - 1; jokers from 104) as a picture.
export const card = c => c >= 104 ? face(0, -1) : face(c % 13 + 1, Math.floor(c % 52 / 13));
export const cardName = c => c >= 104 ? t("Joker") : RANKS[c % 13 + 1] + SUITS[Math.floor(c % 52 / 13)].sym;
// A few cards ([rank, suit]) in a line of the rules' text (lang/ builds its keys with it too).
export const row = cards => `<span class="cn-rule-cards">${cards.map(([r, s]) => face(r, s)).join("")}</span>`;

// The home screen icon: a fanned meld of kings with a joker in it.
const fanned = (svg, x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><svg x="-7" y="-10" width="14" height="19.6" viewBox="0 0 50 70">${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg></g>`;
export const icon = `<svg viewBox="0 0 32 32" aria-hidden="true">${fanned(face(13, 3), 10, 17, -16)}${fanned(face(0, -1), 16, 15, 0)}${fanned(face(13, 2), 22, 17, 16)}</svg>`;
