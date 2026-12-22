// Sueca's pictures: the four suits on a 10×10 grid, the card faces and backs drawn from them, and the
// home screen icon made of the same cards. One table, so a suit looks the same everywhere.
import { SUITS, RANKS, suitOf, rankOf, pointsOf } from "./rules.js";
import { scope } from "../../i18n.js";

const { t } = scope("sueca");

const RED = "#c8442f", BLACK = "#23262e";
const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const poly = pts => `<polygon points="${pts}"/>`;

export const SUIT_ART = {
  clubs: { name: () => t("clubs"), sign: "♣", color: BLACK, shape: circle(5, 2.9, 2.1) + circle(2.7, 6, 2.1) + circle(7.3, 6, 2.1) + poly("5,5 3.3,9.7 6.7,9.7") },
  diamonds: { name: () => t("diamonds"), sign: "♦", color: RED, shape: poly("5,0.2 9,5 5,9.8 1,5") },
  hearts: { name: () => t("hearts"), sign: "♥", color: RED, shape: circle(3, 3.6, 2.35) + circle(7, 3.6, 2.35) + poly("0.85,4.5 9.15,4.5 5,9.6") },
  spades: { name: () => t("spades"), sign: "♠", color: BLACK, shape: circle(3, 5.7, 2.2) + circle(7, 5.7, 2.2) + poly("0.95,5.2 9.05,5.2 5,0.4") + poly("5,6 3.3,9.7 6.7,9.7") },
};
const art = c => SUIT_ART[SUITS[suitOf(c)]];

// Pieces of a card, in a 50×70 box, so the icon can draw the same cards.
const face = c => {
  const a = art(c), r = RANKS[rankOf(c)].id, p = pointsOf(c);
  return `<rect x="1" y="1" width="48" height="68" rx="5" fill="#fbf7ec" stroke="#cfc6b0" stroke-width="1.5"/>
    <text x="6" y="17" font-size="15" font-weight="700" font-family="system-ui, sans-serif" fill="${a.color}">${r}</text>
    <g fill="${a.color}" transform="translate(6.5 21) scale(.8)">${a.shape}</g>
    <g fill="${a.color}" transform="translate(16 30) scale(2.6)">${a.shape}</g>
    ${p ? `<text x="44" y="64" font-size="9" text-anchor="end" font-family="system-ui, sans-serif" fill="#9a907a">${p}</text>` : ""}`;
};
const back = `<rect x="1" y="1" width="48" height="68" rx="5" fill="#2c4f9e" stroke="#1d3770" stroke-width="1.5"/>
  <rect x="6" y="6" width="38" height="58" rx="3" fill="none" stroke="#f3ead3" stroke-width="1.5"/>
  <g fill="#f3ead3">${poly("25,16 33,35 25,54 17,35")}</g><g fill="#2c4f9e">${poly("25,26 29,35 25,44 21,35")}</g>`;

export const cardSvg = c => `<svg viewBox="0 0 50 70" aria-label="${t("{rank} of {suit}", { rank: RANKS[rankOf(c)].id, suit: art(c).name() })}">${face(c)}</svg>`;
export const backSvg = () => `<svg viewBox="0 0 50 70" aria-hidden="true">${back}</svg>`;

// The home card: an Ace of hearts over a 7 of spades, fanned.
export const icon = `<svg viewBox="0 0 32 32" aria-hidden="true">
  <g transform="translate(3 6) rotate(-14 8 11) scale(.32)">${face(38)}</g>
  <g transform="translate(13 4.5) rotate(10 8 11) scale(.32)">${face(29)}</g></svg>`;
