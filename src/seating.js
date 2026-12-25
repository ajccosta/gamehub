// The lobby's "who sits where" for pass-and-play: the table from above with this device on it, and each
// player on their chair. Drag someone round the table, or tap them and then a place; with the keyboard,
// the arrows walk them round. The spots are table.js's, remembered by facing.js.
import { facingOn, placeAt, spotsOf } from "./facing.js";
import { CHAIR, PLACES, TABLE, at, clockwise, deviceOn, edgeMarks, freeSpot, isFree, keysOf, nameTags, placeNear, sideAt, spotOf, stepToward } from "./table.js";
import { el } from "./utils.js";
import { language, t, who } from "./i18n.js";

const ARROWS = { ArrowDown: 0, ArrowLeft: 90, ArrowUp: 180, ArrowRight: 270 };

// Someone on a chair, from above, looking up the page: chair, arms on the table, shoulders, head.
const PERSON = `<rect x="4.5" y="13" width="15" height="7.5" rx="3" fill="#8a6239"/>
  <path d="M5.2 12.5 7.6 4.6M18.8 12.5 16.4 4.6" stroke="var(--c)" stroke-width="3.4" stroke-linecap="round"/>
  <rect x="2.6" y="9.2" width="18.8" height="8" rx="4" fill="var(--c)"/><circle cx="12" cy="12.4" r="4.7" fill="#3a2c26"/>`;
const mark = (m, p, color) => {
  const a = at(p - m.deg - 5, TABLE + 1), b = at(p - m.deg + 5, TABLE + 1);
  return `<g transform="rotate(${m.deg} 50 50)" fill="${color}"><path d="M${m.x} ${m.y}h${m.w}L${a.x} ${a.y} ${b.x} ${b.y}z" opacity=".38"/><rect x="${m.x}" y="${m.y - 1.1}" width="${m.w}" height="2.2" rx="1"/></g>`;
};
function tableArt(device, spots, players) {
  const { w, h } = device, x = 50 - w / 2, y = 50 - h / 2;
  return `<circle cx="50" cy="50" r="${TABLE}" fill="#b98550"/><circle cx="50" cy="50" r="${TABLE - 1.6}" fill="#d3a56c"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.4" fill="#1d2233"/><rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="1.2" fill="#e9edf5"/>
    ${facingOn() ? edgeMarks(spots, device).map((m, i) => mark(m, spots[i], players[i].color)).join("") : ""}`;
}
function thisDevice() {
  const s = globalThis.screen || {}, type = s.orientation && s.orientation.type, turned = globalThis.orientation;
  return deviceOn(s.width, s.height, type ? type.startsWith("landscape") : Number.isFinite(turned) ? turned % 180 !== 0 : null);
}

let ui = null;      // the drawing in the lobby: {box, scene, art, hint, order, people, last, redraw}
let picked = null;  // key of the player tapped, waiting for a place
let drag = null;    // {key, x, y, moved, spot} while a finger is on somebody
let dragged = false; // the click that ends a drag isn't a tap

// `players`: [{name, color}] on this device. `changed()` redraws the lobby after a move. `reorder(order)`
// gives the players' indices in a new seat order; null where the seats can't move.
export function renderSeating(box, players, changed, reorder) {
  if (!ui || ui.box !== box) ui = build(box);
  ui.redraw = () => renderSeating(box, players, changed, reorder);
  if (drag) return; // it's drawn again when the finger lifts
  const names = players.map(p => p.name), keys = keysOf(names), spots = spotsOf(names), device = thisDevice();
  if (!keys.includes(picked)) picked = null;
  const drawn = JSON.stringify([players.map(p => [p.name, p.color]), spots, device, picked, facingOn(), language(), !!reorder]);
  if (ui.last === drawn) return;
  ui.last = drawn;

  const held = document.activeElement, focused = ui.focus || (held && ui.scene.contains(held) ? held.dataset.key : null);
  ui.focus = null; // whoever has just been moved, so the arrows carry on from there
  const move = (i, deg) => { picked = null; ui.focus = keys[i]; placeAt(names, i, deg); changed(); };
  const others = i => spots.filter((_, j) => j !== i), now = keys.indexOf(picked);

  ui.people = players.map((p, i) => person(p, keys[i], {
    pick() { picked = picked === keys[i] ? null : keys[i]; changed(); },
    walk(target) { const to = stepToward(spots[i], target, others(i)); if (to !== spots[i]) move(i, to); },
    drop: deg => move(i, deg),
    // The person under the finger, and the edge they'd be faced from, follow it.
    show(deg) { const s = [...spots]; s[i] = freeSpot(deg, others(i)); lay(device, s, players); return s[i]; },
    changed,
  }));
  ui.places = now < 0 ? [] : PLACES.filter(p => isFree(p.deg, others(now), 21) && isFree(p.deg, [spots[now]], 10)).map(p => {
    const b = el("button", "seating-place"), { x, y } = at(p.deg, CHAIR);
    b.type = "button";
    b.setAttribute("aria-label", t(p.label));
    Object.assign(b.style, { left: x + "%", top: y + "%" });
    b.addEventListener("click", e => { e.stopPropagation(); move(now, p.deg); });
    return b;
  });
  ui.scene.replaceChildren(ui.art, ...ui.places, ...ui.people);
  ui.scene.classList.toggle("target", now >= 0);
  ui.scene.onclick = e => {
    if (now < 0 || dragged || e.target.closest(".seating-person")) return;
    const p = pointIn(ui.scene, e);
    if (p) move(now, freeSpot(p.spot, others(now)));
  };
  lay(device, spots, players);
  const hint = now >= 0 ? t("Where does {name} sit? Tap a place round the table.", { name: names[now] })
    : t("The table from above, with this device on it. Drag everyone to where they sit, or tap them and then a place.");
  if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
  const order = clockwise(spots);
  ui.order.hidden = !reorder || players.length < 3 || order.every((k, i) => k === i);
  ui.order.textContent = t("Put the players in clockwise order");
  ui.order.onclick = () => reorder(order);
  if (focused) ui.people[keys.indexOf(focused)]?.focus({ preventScroll: true });
}

function build(box) {
  const scene = el("div", "seating-scene"), hint = el("p", "note"), order = el("button", "ghost small");
  const art = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  art.setAttribute("viewBox", "0 0 100 100");
  art.setAttribute("aria-hidden", "true");
  hint.setAttribute("aria-live", "polite");
  order.type = "button";
  box.replaceChildren(scene, hint, order); // the hint under the table: it changes length
  return { box, scene, art, hint, order, people: [], places: [] };
}
// The device on the table turns with the real one.
addEventListener("resize", () => { if (ui && !ui.box.hidden) ui.redraw(); });

// Puts everyone, their names and the marks on the device where `spots` says.
function lay(device, spots, players) {
  const tags = nameTags(spots);
  ui.art.innerHTML = tableArt(device, spots, players);
  ui.people.forEach((b, i) => {
    const { x, y } = at(spots[i], CHAIR);
    Object.assign(b.style, { left: x + "%", top: y + "%" });
    b.style.setProperty("--turn", spots[i] + "deg");
    b.style.setProperty("--room", tags[i].w);
    b.style.setProperty("--out", tags[i].x - x);
    b.classList.toggle("above", tags[i].above);
    const name = players[i].name, side = sideAt(spots[i]);
    b.setAttribute("aria-label", t(placeNear(spots[i]).sits, { name }) + (facingOn() ? ". " + t(side.faces) : ""));
  });
}

// Where a pointer is in the drawing, as a spot; null right in the middle, which is nowhere.
function pointIn(scene, e) {
  const r = scene.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100;
  return Math.hypot(x - 50, y - 50) < 5 ? null : { spot: spotOf(x, y) };
}

function person(p, key, on) {
  const b = el("button", "seating-person" + (picked === key ? " picked" : "")), pic = el("span", "seating-pic");
  b.type = "button";
  b.dataset.key = key;
  b.title = who(p.name);
  b.style.setProperty("--c", p.color);
  b.setAttribute("aria-pressed", picked === key);
  pic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PERSON}</svg>`;
  b.append(pic, el("span", "nm", who(p.name)));

  b.addEventListener("pointerdown", e => {
    if (drag || e.button) return;
    dragged = false;
    drag = { key, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, spot: null };
    b.setPointerCapture(e.pointerId);
  });
  b.addEventListener("pointermove", e => {
    if (!drag || drag.id !== e.pointerId || !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true;
    b.classList.add("dragging");
    const p = pointIn(ui.scene, e);
    if (p) drag.spot = on.show(p.spot);
  });
  const end = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (d.moved) {
      dragged = true; setTimeout(() => { dragged = false; });
      ui.last = null;
      if (e.type === "pointerup" && d.spot != null) { on.drop(d.spot); return; }
    }
    ui.redraw(); // whatever changed meanwhile, or back where they were
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(type, end);
  b.addEventListener("click", () => { if (!dragged) on.pick(); });
  b.addEventListener("keydown", e => {
    if (e.key in ARROWS) { e.preventDefault(); on.walk(ARROWS[e.key]); }
    else if (e.key === "Escape" && picked) { picked = null; on.changed(); }
  });
  return b;
}
