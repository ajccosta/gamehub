// What's new in the hub itself, said for a few days in a small label on the home page's edge. A new feature is
// one new entry here: `added` counts as it does on a game's card (isNew), and the first entry still new is shown.
import { isNew } from "./games/index.js";
import { msg } from "./i18n.js";

const CONTROLLER = `<svg viewBox="0 0 36 24" aria-hidden="true"><path d="M10 3h16c4 0 6 3 7 8l1.6 7c.8 4-3.6 5.6-6 2.4L25 16.5H11l-3.6 3.9C5 23.6.6 22 1.4 18L3 11c1-5 3-8 7-8z" fill="#5a6b94"/>
  <path d="M9.5 6h3v2.5H15v3h-2.5V14h-3v-2.5H7v-3h2.5z" fill="#f4f6fb"/><circle cx="25" cy="6.5" r="1.7" fill="#6fe0b4"/><circle cx="28.5" cy="10" r="1.7" fill="#ff8a80"/><circle cx="25" cy="13.5" r="1.7" fill="#8fb4ff"/><circle cx="21.5" cy="10" r="1.7" fill="#f2a0d8"/></svg>`;

export const NEWS = [
  { added: "2026-12-28", text: msg("Controller support"), icon: CONTROLLER },
];
export const newsNow = (now = Date.now()) => NEWS.find(n => isNew(n, now)) || null;
