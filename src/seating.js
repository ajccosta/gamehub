// The lobby's "who sits where" picker for pass-and-play: a drawing of this device's screen with an
// edge zone per side (facing.js SIDES). Drag a player to their edge, or tap them and then tap it.
import { SIDES, sideOf, setSide } from "./facing.js";
import { el } from "./utils.js";
import { t, who } from "./i18n.js";

let picked = null; // name of the player tapped, waiting for an edge

// `players`: [{name, color}] on this device. `changed()` redraws the lobby after a move.
export function seatingPicker(players, changed) {
  if (picked && !players.some(p => p.name === picked)) picked = null;
  const box = el("div", "seating");
  const screen = el("div", "seating-screen", picked ? t("Where does {name} sit? Tap their edge.", { name: picked }) : t("Drag each player to the edge they sit at, or tap a player, then an edge."));
  box.append(screen);
  const move = (name, side) => { picked = null; setSide(name, side); changed(); };

  for (const side of SIDES) {
    const zone = el("div", "seating-zone");
    zone.dataset.side = side.id;
    zone.style.gridArea = side.id;
    zone.classList.toggle("target", !!picked);
    zone.setAttribute("role", "group");
    zone.setAttribute("aria-label", t(side.label));
    zone.addEventListener("click", e => { if (picked && !e.target.closest(".seat-chip")) move(picked, side.id); });
    if (picked) {
      zone.tabIndex = 0;
      zone.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); move(picked, side.id); } });
    }
    const here = players.filter(p => sideOf(p.name).id === side.id);
    if (!here.length) zone.append(el("span", "seating-empty", side.icon));
    for (const p of here) zone.append(chip(p, move, changed));
    box.append(zone);
  }
  return box;
}

// A player you can tap (select, then tap an edge) or drag straight onto an edge.
function chip(p, move, changed) {
  const c = el("button", "seat-chip" + (picked === p.name ? " picked" : ""));
  c.type = "button";
  c.style.setProperty("--c", p.color);
  c.append(el("span", "swatch"), el("span", "nm", who(p.name)));
  c.firstChild.style.background = p.color;
  c.setAttribute("aria-label", t(sideOf(p.name).sits, { name: p.name }));
  c.setAttribute("aria-pressed", picked === p.name);

  let drag = null;
  c.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, y: e.clientY, ghost: null, over: null };
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener("pointermove", e => {
    if (!drag) return;
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.ghost) { drag.ghost = c.cloneNode(true); drag.ghost.classList.add("ghost-chip"); document.body.append(drag.ghost); c.classList.add("dragging"); }
    drag.ghost.style.left = e.clientX + "px";
    drag.ghost.style.top = e.clientY + "px";
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone !== drag.over) { drag.over?.classList.remove("over"); zone?.classList.add("over"); drag.over = zone; }
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.ghost) return; // a tap: the click handler below deals with it
    d.ghost.remove(); c.classList.remove("dragging"); d.over?.classList.remove("over");
    c.dataset.dragged = "1";
    const zone = e.type === "pointerup" && zoneAt(e.clientX, e.clientY);
    if (zone) move(p.name, zone.dataset.side);
  };
  c.addEventListener("pointerup", end);
  c.addEventListener("pointercancel", end);
  c.addEventListener("click", () => {
    if (c.dataset.dragged) { delete c.dataset.dragged; return; }
    picked = picked === p.name ? null : p.name;
    changed();
  });
  return c;
}

function zoneAt(x, y) {
  const hit = document.elementsFromPoint(x, y).find(n => n.classList && n.classList.contains("seating-zone"));
  return hit || null;
}
