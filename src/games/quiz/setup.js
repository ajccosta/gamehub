// The quiz's lobby panel: a picture tile for each quiz type, on or off, and the few other choices as rows of buttons.
// Everyone sees it; only the host's has the buttons. Tapping a subject turns all of it on or off.
import { BASICS, typeKey, picked } from "./settings.js";
import { TYPES, SUBJECTS } from "./types.js";
import { typeIcon, COLOURS } from "./art.js";
import { button } from "./boards.js";
import { el } from "../../utils.js";
import { scope, num } from "../../i18n.js";

const { t, tr } = scope("quiz");
let ui, ctx, st;
const SHORT = { questions: n => num(n), secs: n => t("{n} s", { n }) };   // the row's label says the rest

const isOn = x => !!st[typeKey(x.id)];
const flip = (list, on) => list.filter(x => isOn(x) !== on).forEach(x => ctx.set(typeKey(x.id), on ? 1 : 0));
const press = (host, cls, act) => host ? button("", cls, act) : el("div", cls);

export const setup = {
  mount(box, c) {
    ctx = c;
    ui = { rows: [], tiles: [], heads: [], count: el("p", "qzs-count") };
    const root = el("div", "qzs");
    for (const d of BASICS) {
      const row = el("div", "qzs-row"), set = el("div", "qzs-choices"), all = d.options(2).map(([v]) => [v, press(c.host, "qzs-choice", () => ctx.set(d.key, v))]);
      set.append(...all.map(x => x[1]));
      set.setAttribute("role", "group"); set.setAttribute("aria-label", tr(d.label));
      row.append(el("span", "qzs-label", tr(d.label)), set);
      ui.rows.push({ d, all });
      root.append(row);
    }
    root.append(ui.count);
    for (const s of SUBJECTS) {
      const of = TYPES.filter(x => x.subject === s.id && x.items.length), tiles = el("div", "qzs-tiles");
      if (!of.length) continue;
      const head = press(c.host, "qzs-subject", () => flip(of, !of.every(isOn)));
      head.append(el("b", null, tr(s.name)), el("span"));
      ui.heads.push({ of, head });
      for (const x of of) {
        const b = press(c.host, "qzs-tile", () => flip([x], !isOn(x))), pic = el("span", "qzs-pic");
        pic.innerHTML = typeIcon(x.id);
        b.append(pic, el("span", null, tr(x.name)));
        ui.tiles.push({ x, b });
        tiles.append(b);
      }
      const part = el("section", "qzs-part");
      part.style.setProperty("--qz", COLOURS[s.id]);
      part.append(head, tiles);
      root.append(part);
    }
    box.replaceChildren(root);
  },
  render(settings, c) {
    ctx = c; st = settings;
    for (const { d, all } of ui.rows) {
      const options = d.options(2);
      all.forEach(([v, b], i) => { const on = String(v) === String(st[d.key]); b.textContent = SHORT[d.key] ? SHORT[d.key](v) : options[i][1]; b.classList.toggle("on", on); if (c.host) b.setAttribute("aria-pressed", on); });
    }
    for (const { x, b } of ui.tiles) { b.classList.toggle("on", isOn(x)); if (c.host) b.setAttribute("aria-pressed", isOn(x)); }
    for (const { of, head } of ui.heads) head.lastChild.textContent = t("{n} of {all}", { n: of.filter(isOn).length, all: of.length });
    ui.count.textContent = picked(st).length ? t("Tap the quizzes you want questions from.") : t("None picked: the questions come from all of them.");
  },
};
