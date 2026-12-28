// Telling the hub where a controller's buttons are, for one the browser doesn't know (or a player who wants them
// elsewhere): it asks for each button in turn, and one that isn't there is passed over by waiting. Kept in this
// browser, by the controller's name.
import { el, store } from "../utils.js";
import { t, tr } from "../i18n.js";
import { BUTTONS, NAMES, STICKS, glyph, kindOf } from "./layouts.js";
import { letGo, pressedNow, restOf } from "./pads.js";

const KEY = "gh-pads", WAIT = 7000;
const maps = (() => { try { return JSON.parse(store.get(KEY)) || {}; } catch { return {}; } })();
export const mapOf = id => maps[id] || null;
export const forget = id => { delete maps[id]; store.set(KEY, JSON.stringify(maps)); };

// What is asked, in order: [name in the map, picture, words].
export const steps = kind => [
  ...NAMES.map(n => [n, glyph(n, kind), tr(BUTTONS[n].label)]),
  ["lx+", glyph("move"), t("push the left stick to the right")], ["ly+", glyph("move"), t("push the left stick down")],
  ["rx+", glyph("aim"), t("push the right stick to the right")], ["ry+", glyph("aim"), t("push the right stick down")],
];

let asking = null;
export const assigning = () => !!asking;

// Asks away for the controller at `index`. `look(index)` gives it as the browser does now.
export function assign(raw, look, done = () => {}) {
  if (asking) return;
  const d = el("dialog", "pad-box pad-assign"), list = steps(kindOf(raw.id)), rest = restOf(raw), map = {};
  const picture = el("div", "pad-ask"), words = el("p", "pad-words"), left = el("div", "pad-wait"), row = el("div", "row");
  const bar = el("i"), skip = el("button", "ghost", t("I don't have it")), stop = el("button", "ghost", t("Cancel"));
  left.append(bar);
  skip.type = stop.type = "button";
  row.append(skip, stop);
  d.append(el("h2", null, t("Assign the buttons")), el("p", "note", t("Press each button as it's asked for. If your controller doesn't have it, just wait.")), picture, words, left, row);
  document.body.append(d);
  let at = -1, since = 0, free = false, frame = 0;
  const next = () => {
    at++; since = performance.now(); free = false;
    if (at >= list.length) return finish(true);
    picture.innerHTML = list[at][1];
    words.textContent = t("{n} of {all}: {what}", { n: at + 1, all: list.length, what: list[at][2] });
  };
  function finish(keep) {
    cancelAnimationFrame(frame);
    if (keep && (map.a || map.up)) { maps[raw.id] = map; store.set(KEY, JSON.stringify(maps)); }
    asking = null;
    if (d.open) d.close();
    d.remove();
    done(keep);
  }
  const watch = () => {
    frame = requestAnimationFrame(watch);
    const now = look(raw.index), t = performance.now();
    if (!now) return finish(false);
    letGo(rest, now);
    const got = pressedNow(now, rest);
    if (!got) free = true;
    else if (free) { map[list[at][0]] = got; return next(); }
    bar.style.width = Math.max(0, 100 - (t - since) / WAIT * 100) + "%";
    if (t - since > WAIT && !document.hidden) next();
  };
  skip.addEventListener("click", next);
  stop.addEventListener("click", () => finish(false));
  d.addEventListener("cancel", () => finish(false));
  asking = { finish };
  d.showModal();
  next();
  watch();
}
