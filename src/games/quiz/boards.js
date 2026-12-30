// How each kind of question (kinds.js) is answered on the screen: one entry per kind, giving the nodes of its board.
//   c = { q, open: this player may answer now, given: what they answered, over: the right answer is out, draft: what is
//         being put together (kept while the question lasts), send(v), redraw(), by(i): who picked option i, pins }
//   key(c, k): a key of the keyboard, true when it did something
//   said(q, v): an answer in a few words, for the standings, when the board doesn't show who said what
import { KINDS, DIGITS, distance } from "./kinds.js";
import { LAND } from "./bank/land.js";
import { picture, pictureKey } from "./art.js";
import { el } from "../../utils.js";
import { scope, num, who } from "../../i18n.js";

const { t, tr } = scope("quiz");

export const button = (text, cls, onclick) => { const b = el("button", cls, text); b.type = "button"; b.onclick = onclick; return b; };
export const figure = (q, n) => q.year ? String(n) : num(n);
const dots = list => { const box = el("span", "qz-by"); for (const p of list) { const d = el("i"); d.style.setProperty("--c", p.color); d.title = who(p.name); box.append(d); } return box; };

// One option: a button while it can be pressed, else a plain box. `n` is its place, for those who can't see a picture.
function option(c, i, onclick, { on, badge, state } = {}) {
  const o = c.q.options[i], art = picture(o), cls = ["qz-option", pictureKey(o) && "art", on && "on", state].filter(Boolean).join(" ");
  const b = onclick && c.open ? button("", cls, onclick) : el("div", cls);
  if (art) { const s = el("span", "qz-pic"); s.innerHTML = art; b.append(s); }
  const words = el("span", "qz-words");
  if (o.text !== undefined) words.append(el("b", null, tr(o.text)));
  else if (c.open) b.setAttribute("aria-label", t("Option {n}", { n: i + 1 }));
  if (c.over && Array.isArray(c.q.after)) words.append(el("small", null, tr(c.q.after[i])));
  if (words.childNodes.length) b.append(words);
  if (badge) b.prepend(el("span", "qz-badge", badge));
  if (on && c.open) b.setAttribute("aria-pressed", "true");
  if (c.over) b.append(dots(c.by(i)));
  return b;
}
const grid = (c, nodes, cols = c.q.cols || 1) => { const box = el("div", "qz-options cols" + cols); box.append(...nodes); return box; };
const sendButton = (c, ready, v) => { const b = button(t("Answer##send it"), "primary qz-send", () => c.send(v())); b.disabled = !ready; return b; };
const share = (q, v) => t("{n}% right", { n: Math.round(KINDS[q.kind].share(q, v) * 100) });

function keypad(c) {
  const { q, draft } = c, typed = draft.typed || "";
  if (c.over) return [el("div", "qz-number right", figure(q, q.right))];
  const show = el("div", "qz-number", c.given !== undefined ? figure(q, c.given) : c.open ? typed ? figure(q, +typed) : "" : "?");
  if (!c.open) return [show];
  const keys = el("div", "qz-keys"), press = k => BOARDS[q.kind].key(c, k);
  for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9"]) keys.append(button(k, "qz-key", () => press(k)));
  const back = button("⌫", "qz-key", () => press("Backspace")), ok = button("OK", "primary qz-key", () => press("Enter"));
  back.setAttribute("aria-label", t("Delete the last digit"));
  ok.disabled = !typed;
  keys.append(back, button("0", "qz-key", () => press("0")), ok);
  return [show, keys];
}
function type(c, k) {
  const typed = c.draft.typed || "";
  if (k === "Enter") { if (!typed) return false; c.send(+typed); return true; }
  if (k === "Backspace") c.draft.typed = typed.slice(0, -1);
  else if (/^\d$/.test(k)) { if (typed.length < DIGITS) c.draft.typed = String(+(typed + k)); }
  else return false;
  c.redraw();
  return true;
}

// The map is a plain grid of degrees, from 84° north to 58° south. A first tap also brings the place closer.
const NORTH = 84, W = 360, H = 142, NEAR = 3;
const at = ([lat, lon]) => [lon + 180, NORTH - lat];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function map(c) {
  const { draft } = c, open = c.open, box = el("div", "qz-map"), pin = c.given || draft.pin;
  const zoom = draft.near && open ? NEAR : 1, w = W / zoom, h = H / zoom;
  const [x0, y0] = zoom > 1 ? (([x, y]) => [clamp(x - w / 2, 0, W - w), clamp(y - h / 2, 0, H - h)])(draft.near) : [0, 0];
  const mark = (v, colour, cls = "") => { const [x, y] = at(v), k = 1 / zoom; return `<g class="${cls}" transform="translate(${x} ${y}) scale(${k})"><path d="M0 0c-4-5-5.500-7-5.500-10a5.500 5.500 0 0 1 11 0c0 3-1.500 5-5.500 10z" fill="${colour}" stroke="#fff" stroke-width=".8"/></g>`; };
  const shown = c.over ? c.pins.map(p => mark(p.v, p.color)).join("") + `<circle cx="${at(c.q.right)[0]}" cy="${at(c.q.right)[1]}" r="3.500" fill="#2f9e62" stroke="#fff" stroke-width="1.200"/>` : pin ? mark(pin, "#e0392f") : "";
  box.innerHTML = `<svg viewBox="${x0} ${y0} ${w} ${h}" role="img"><rect width="${W}" height="${H}" fill="#a9d3e6"/><path d="${LAND}" transform="scale(.1)" fill="#f3ecdc" stroke="#c9bfa6" stroke-width="${4 / zoom}" fill-rule="evenodd"/>${shown}</svg>`;
  const svg = box.firstChild;
  svg.setAttribute("aria-label", t("Map of the world"));
  if (!open) return [box];
  svg.classList.add("open");
  svg.addEventListener("click", e => {
    const r = svg.getBoundingClientRect(), s = Math.min(r.width / w, r.height / h), x = x0 + (e.clientX - r.left - (r.width - w * s) / 2) / s, y = y0 + (e.clientY - r.top - (r.height - h * s) / 2) / s;
    if (x < 0 || y < 0 || x > W || y > H) return;
    draft.pin = [Math.round((NORTH - y) * 100) / 100, Math.round((x - 180) * 100) / 100];
    draft.near ||= [x, y];
    c.redraw();
  });
  // With arrows too: for the keyboard, and for a controller, whose highlight goes between buttons.
  const pad = el("div", "qz-arrows"), names = { ArrowLeft: ["←", t("Move the pin left")], ArrowUp: ["↑", t("Move the pin up")], ArrowDown: ["↓", t("Move the pin down")], ArrowRight: ["→", t("Move the pin right")] };
  for (const [k, [sign, name]] of Object.entries(names)) { const b = button(sign, "qz-key", () => BOARDS.map.key(c, k)); b.setAttribute("aria-label", name); pad.append(b); }
  const whole = button(t("Whole map"), "", () => { draft.near = null; c.redraw(); });
  whole.disabled = !draft.near;
  const row = el("div", "qz-row");
  row.append(whole, sendButton(c, !!pin, () => draft.pin));
  return [box, pad, row];
}
const STEP = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] };
function movePin(c, k) {
  const { draft } = c, d = STEP[k];
  if (k === "Enter" && draft.pin) { c.send(draft.pin); return true; }
  if (!d) return false;
  const by = draft.near ? 2 : 8, [lat, lon] = draft.pin || [20, 0];
  draft.pin = [clamp(lat + d[0] * by, NORTH - H, NORTH), clamp(lon + d[1] * by, -180, 180)];
  if (draft.near) draft.near = at(draft.pin);
  c.redraw();
  return true;
}

export const BOARDS = {
  choice: {
    draw: c => [grid(c, c.q.options.map((_, i) => option(c, i, () => c.send(i), { on: c.given === i, state: c.over && (i === c.q.right ? "right" : c.given === i ? "wrong" : "off") })))],
  },
  many: {
    draw(c) {
      const on = c.given || c.draft.on || [];
      const flip = i => { c.draft.on = on.includes(i) ? on.filter(x => x !== i) : [...on, i]; c.redraw(); };
      return [grid(c, c.q.options.map((_, i) => option(c, i, () => flip(i), { on: on.includes(i), state: c.over && (c.q.right.includes(i) ? "right" : on.includes(i) ? "wrong" : "off") }))),
        c.open && sendButton(c, on.length > 0, () => on)];
    },
  },
  order: {
    // Tapped one after the other; tapping one again takes it and those after it out.
    draw(c) {
      const { q } = c, on = c.given || c.draft.on || [];
      if (c.over) return [grid(c, q.right.map((i, k) => option(c, i, null, { badge: String(k + 1), state: !c.given || c.given[k] === i ? "right" : "wrong" })))];
      const tap = i => { c.draft.on = on.includes(i) ? on.slice(0, on.indexOf(i)) : [...on, i]; c.redraw(); };
      return [grid(c, q.options.map((_, i) => option(c, i, () => tap(i), { on: on.includes(i), badge: on.includes(i) ? String(on.indexOf(i) + 1) : " " }))),
        c.open && sendButton(c, on.length === q.options.length, () => on)];
    },
    said: share,
  },
  exact: { draw: keypad, key: type, said: figure },
  number: { draw: keypad, key: type, said: figure },
  map: { draw: map, key: movePin, said: (q, v) => t("{n} km away", { n: Math.round(distance(v, q.right)) }) },
};
