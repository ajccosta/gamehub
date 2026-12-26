// The pictures people choose for themselves: simple faces on a 10×10 grid, over one of a few colours. What
// can be picked is in friends-rules.js, which the server checks too; a new one is an entry there and here.
// Wherever a person shows (a friend, a request, the account), it's this picture.
import { t } from "./i18n.js";

const DARK = "#2b2f3a", eyes = (y, dx = 1.2, r = .5) => `<g fill="${DARK}"><circle cx="${5 - dx}" cy="${y}" r="${r}"/><circle cx="${5 + dx}" cy="${y}" r="${r}"/></g>`;
export const FACES = {
  cat: { name: () => t("Cat"), art: `<path d="M2 1.8 4.2 3.2h1.6L8 1.8v4.4a3 2.6 0 0 1-6 0z" fill="#fff"/>${eyes(5.2)}<path d="M4.5 6.4h1L5 7z" fill="#e0759a"/>` },
  fox: { name: () => t("Fox"), art: `<path d="M1.6 1.8 4 3.2h2l2.4-1.4-.4 4L5 8.6 2 5.8z" fill="#f0a35e"/><path d="M2 5.8 5 5.4l3 .4L5 8.6z" fill="#fff"/>${eyes(4.9)}<circle cx="5" cy="8" r=".6" fill="${DARK}"/>` },
  frog: { name: () => t("Frog"), art: `<g fill="#8fd35f"><circle cx="3.2" cy="3" r="1.4"/><circle cx="6.8" cy="3" r="1.4"/><ellipse cx="5" cy="5.6" rx="3.5" ry="2.6"/></g>${eyes(3, 1.8, .6)}<path d="M3 6.2q2 1.4 4 0" fill="none" stroke="${DARK}" stroke-width=".5" stroke-linecap="round"/>` },
  owl: { name: () => t("Owl"), art: `<path d="M2.2 1.6 5 2.6l2.8-1v4.6a2.8 2.6 0 0 1-5.6 0z" fill="#a9794f"/><g fill="#fff"><circle cx="3.7" cy="4.4" r="1.2"/><circle cx="6.3" cy="4.4" r="1.2"/></g>${eyes(4.4, 1.3)}<path d="M4.4 5.6h1.2L5 6.8z" fill="#f2b417"/>` },
  bear: { name: () => t("Bear"), art: `<g fill="#8a5a3a"><circle cx="2.8" cy="2.8" r="1.2"/><circle cx="7.2" cy="2.8" r="1.2"/><circle cx="5" cy="5.2" r="3.2"/></g><ellipse cx="5" cy="6.4" rx="1.5" ry="1.2" fill="#e9cfae"/>${eyes(4.4)}<ellipse cx="5" cy="6" rx=".6" ry=".4" fill="${DARK}"/>` },
  robot: { name: () => t("Robot"), art: `<path d="M5 1.2v1.6" stroke="#fff" stroke-width=".5"/><circle cx="5" cy="1.3" r=".6" fill="#fff"/><rect x="2" y="2.7" width="6" height="5.3" rx="1" fill="#dfe5ee"/>${eyes(4.6, 1.3, .7)}<path d="M3.6 6.6h2.8" stroke="${DARK}" stroke-width=".6"/>` },
  ghost: { name: () => t("Ghost"), art: `<path d="M2.2 8.4V4.6a2.8 2.9 0 0 1 5.6 0v3.8L6.4 7.4 5 8.4 3.6 7.4z" fill="#fff"/>${eyes(4.4, 1.1, .6)}<ellipse cx="5" cy="6" rx=".5" ry=".6" fill="${DARK}"/>` },
  rocket: { name: () => t("Rocket"), art: `<path d="M3.4 5.4 2 7.6l1.6-.4zM6.6 5.4 8 7.6l-1.6-.4z" fill="${DARK}"/><path d="M5 1.2Q7 3 6.6 7.2H3.4Q3 3 5 1.2z" fill="#fff"/><circle cx="5" cy="4.2" r=".9" fill="#58b7e8"/><path d="M4.2 7.4h1.6L5 9z" fill="#ffd34d"/>` },
};
export const COLOUR = {
  red: { name: () => t("Red"), fill: "#d9534a" }, orange: { name: () => t("Orange"), fill: "#e88a2e" }, green: { name: () => t("Green"), fill: "#3b9a5f" },
  teal: { name: () => t("Teal"), fill: "#1f9a9a" }, blue: { name: () => t("Blue"), fill: "#3f78cf" }, purple: { name: () => t("Purple"), fill: "#8059c4" },
};
// Someone who hasn't picked one: the head and shoulders of the account button.
const NOBODY = `<g fill="#fff"><circle cx="5" cy="3.8" r="1.7"/><path d="M1.8 8.6a3.2 3 0 0 1 6.4 0z"/></g>`;
const entry = (table, k) => Object.prototype.hasOwnProperty.call(table, k) ? table[k] : null;

// {figure, colour} or null -> svg. Only ever draws what's in the tables, whatever it's given.
export function picture(pic, cls = "face") {
  const f = pic && entry(FACES, pic.figure), c = pic && entry(COLOUR, pic.colour);
  return `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2.4" fill="${c ? c.fill : "#8b93a3"}"/>${f ? f.art : NOBODY}</svg>`;
}
export const faceName = k => FACES[k].name(), colourName = k => COLOUR[k].name();
