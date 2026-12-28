// What's new in the hub itself, said for a few days in a small label on the home page's edge. A new feature is
// one new entry here: `added` counts as it does on a game's card (isNew), and the first entry still new is shown.
import { isNew } from "./games/index.js";
import { msg } from "./i18n.js";
import { CONTROLLER } from "./pad/icon.js";

export const NEWS = [
  { added: "2026-12-28", text: msg("Controller support"), icon: CONTROLLER },
];
export const newsNow = (now = Date.now()) => NEWS.find(n => isNew(n, now)) || null;
