// Portals' chamber. Every frame it runs the chamber on from the last state to the host's clock (the
// same simulation the rules use), with this device's own deeds mixed in as soon as they're made, so
// walking and shooting answer at once instead of waiting for the host. When the host's state or this
// device's deeds change it runs again from the host's state; what that moves (the other player, mostly)
// slides to its new place.
//
// Controls: keys to walk, jump, carry and start again; the mouse aims, left and right button open the
// two portals. On a touch screen buttons do all that, and a finger on the chamber aims with the portal
// picked, which opens when it lifts.
import { W, H } from "./chambers.js";
import { chamberOf, world, raycast, activeIds, snap, stepTo, advance, GATE_KINDS } from "./physics.js";
import {
  COLORS, PLAYERS, MOMENTS, chamberBgSvg, tagsOf, wireSvg, buttonSvg, receiverSvg, gateSvg, doorSvg, cubeSvg, portalSvg, playerSvg, pic,
} from "./art.js";
import { SOUNDS } from "./sounds.js";
import { markCleared } from "./progress.js";
import { ready, play } from "../../sound.js";
import { Fade } from "../../smooth.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t: tx, msg, tr } = scope("portals");

const NS = "http://www.w3.org/2000/svg";
const EDGE = 8;              // of the steel round the chamber, left out of the picture
const MAX_RUN = 4000;        // ms the chamber runs on without news from the host
const RESEND_MS = 150;       // before saying again which way this player walks
const NEAR = 40;             // a correction longer than this is no slide: they went through a portal
const FRESH = 400;           // a moment older than this is not worth a sound any more

// What can be done, one entry each, with a button and its picture (its keys are in KEYS). `walk`
// lasts while held; `deed` is sent as it is; `slot` is the portal a finger (or a plain click) opens.
const CONTROLS = [
  { id: "left", walk: -1, label: () => tx("Walk left") },
  { id: "right", walk: 1, label: () => tx("Walk right") },
  { id: "jump", deed: "jump", label: () => tx("Jump") },
  { id: "portal0", slot: 0, label: () => tx("First portal"), cap: () => pic("mouse0") },
  { id: "portal1", slot: 1, label: () => tx("Second portal"), cap: () => pic("mouse1") },
  { id: "cube", deed: "grab", label: () => tx("Pick up or put down a cube"), cap: () => "E" },
  { id: "reset", deed: "reset", label: () => tx("Start the chamber again"), cap: () => "R" },
];
// The same by key (KeyboardEvent.code).
const KEYS = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "jump", KeyW: "jump", Space: "jump",
  KeyE: "cube", KeyF: "cube", KeyR: "reset",
};

let root, svg, ground, layer, hintEl, padEl, buttons, ctx, G, raf = 0;
let sim = null, pending = [], lastId = 0, saidAt = 0, drawn = null, padSeat = -1;
let held = new Map();        // what holds a walk: a key or a button -> -1 or 1, the last one counts
let aim = null;              // {at: [x, y], touch, id, shift}, in the chamber's units
let picked = 0;              // the portal a finger or a plain click opens
let slides = new Map();      // "b0", "c1" -> Fade
let heard = null;            // moments already sounded: [{name, at}], null before the first frame

const mySeat = () => {
  const i = ctx && G ? ctx.mine[0] : undefined;
  return i !== undefined && G.bodies[i] && !G.players[i].out ? i : -1;
};
const walking = () => [...held.values()].pop() || 0;

export const view = {
  mount(stage, c) {
    ctx = c; G = null; sim = null; pending = []; drawn = null; held = new Map(); aim = null; dir = { x: 1, y: 0 }; picked = 0; padSeat = -1; saidAt = 0;
    slides = new Map(); heard = null;
    if (!c.quiet) ready();
    root = el("div", "pt");
    root.tabIndex = 0;
    hintEl = el("div", "pt-hint");
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "pt-svg");
    svg.setAttribute("viewBox", `${EDGE} ${EDGE} ${W - 2 * EDGE} ${H - 2 * EDGE}`);
    ground = document.createElementNS(NS, "g");
    layer = document.createElementNS(NS, "g");
    svg.append(ground, layer);
    padEl = el("div", "pt-pad");
    buttons = CONTROLS.map(button);
    padEl.append(...buttons);
    root.append(hintEl, svg, padEl);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    // Keys let go while the chamber isn't listening would stay held.
    root.addEventListener("focusout", e => { if (!root.contains(e.relatedTarget)) { held.clear(); steer(); } });
    aiming();
  },

  render(g, c) {
    ctx = c;
    G = g;
    // What the host has now is no longer this device's to add; nor is what it folded past.
    const have = new Set(g.inputs.map(a => a.s + ":" + a.id));
    pending = pending.filter(a => a.at >= g.t && !have.has(a.s + ":" + a.id));
    sim = null;
    const seat = mySeat(), plays = seat >= 0 && !g.done;
    if (seat >= 0 && !c.quiet) markCleared(g.cleared);
    padEl.hidden = !plays;
    root.classList.toggle("bare", !plays);
    svg.classList.toggle("aims", plays);
    if (plays && seat !== padSeat) dress(seat);
    if (plays && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Controls -----------------------------------------------------------------------------------

function button(c) {
  const b = el("button", "pt-btn pt-" + c.id);
  b.type = "button";
  b.tabIndex = -1;
  b.title = c.label();
  b.setAttribute("aria-label", b.title);
  const name = "button " + c.id;
  b.addEventListener("pointerdown", e => {
    e.preventDefault();
    b.classList.add("held");
    if (c.walk) { b.setPointerCapture(e.pointerId); held.set(name, c.walk); steer(); }
    else use(c);
  });
  const up = () => { b.classList.remove("held"); if (held.delete(name)) steer(); };
  for (const type of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) b.addEventListener(type, up);
  b.addEventListener("contextmenu", e => e.preventDefault());
  return b;
}
// The pictures on the buttons, the portals in this player's colours.
function dress(seat) {
  padSeat = seat;
  CONTROLS.forEach((c, i) => { buttons[i].innerHTML = pic(c.id, seat, G.players.length > 1) + (c.cap ? `<span class="pt-key pad-swap">${c.cap()}</span>` : ""); });
  pick(picked);
}
function pick(slot) {
  picked = slot;
  CONTROLS.forEach((c, i) => {
    if (c.slot === undefined) return;
    buttons[i].classList.toggle("on", c.slot === slot);
    buttons[i].setAttribute("aria-pressed", c.slot === slot);
  });
}
function use(c) {
  if (c.slot !== undefined) pick(c.slot);
  else send(c.deed);
}

function key(e) {
  if (e.key === "Shift" && aim) aim.shift = e.type === "keydown";
  const c = CONTROLS.find(x => x.id === KEYS[e.code]);
  if (!c || mySeat() < 0 || (e.type === "keydown" && (e.ctrlKey || e.metaKey || e.altKey))) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!c.walk) { if (e.type === "keydown") use(c); return; }
  held.delete(e.code);
  if (e.type === "keydown") held.set(e.code, c.walk);
  steer();
}

// Tells the host which way this player walks now, unless it's the way they already go.
let told = 0;
function steer() {
  const m = walking();
  if (m === told) return;
  told = m;
  saidAt = ctx.now();
  send("move", { m });
}

function send(deed, more = {}) {
  const seat = mySeat();
  if (seat < 0 || G.done) return;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now));
  const a = { t: "in", do: deed, at: Math.max(snap(now), G.t), id: lastId, ...more };
  pending.push({ ...a, s: seat });
  sim = null;
  ctx.act(a, seat);
}

function toChamber(e) {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [p.x, p.y];
}
// Which portals a click could open here: the left button's and the right one's, or the only one.
const slotsOf = a => a.pad ? [0, 1] : a.touch ? [picked] : a.shift ? [1] : [picked, 1];

function aiming() {
  const point = e => { const at = toChamber(e); aim = at && { at, touch: e.pointerType === "touch", id: e.pointerId, shift: e.shiftKey }; return at; };
  const shoot = slot => { if (aim) send("portal", { slot, x: aim.at[0], y: aim.at[1] }); };
  svg.addEventListener("contextmenu", e => e.preventDefault());
  svg.addEventListener("pointerdown", e => {
    if (aim && aim.touch && aim.id !== e.pointerId) return;   // one finger aims
    if (!point(e)) return;
    if (aim.touch) svg.setPointerCapture(e.pointerId);
    else if (e.button === 0 || e.button === 2) shoot(e.button === 2 || e.shiftKey ? 1 : picked);
  });
  svg.addEventListener("pointermove", e => { if (!aim || !aim.touch || aim.id === e.pointerId) point(e); });
  svg.addEventListener("pointerup", e => {
    if (!aim || !aim.touch || aim.id !== e.pointerId) return;
    point(e);
    shoot(picked);
    aim = null;
  });
  for (const type of ["pointercancel", "pointerleave"]) svg.addEventListener(type, e => { if (aim && aim.id === e.pointerId) aim = null; });
}

// ---- Running it ---------------------------------------------------------------------------------

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), to = Math.min(snap(now), G.t + MAX_RUN);
  run(to);
  if (aim && aim.pad) follow();
  listen(sim);
  // A new chamber starts everyone standing still, and a word that came too late never counted: say
  // again which way this player walks.
  const seat = mySeat();
  if (seat >= 0 && !sim.done && ctx.now() - saidAt > RESEND_MS && sim.bodies[seat].input !== walking()) {
    told = NaN;
    steer();
    run(to);
  }
  draw(sim);
  if (!G.done) raf = requestAnimationFrame(frame);
}

const things = s => [...s.bodies.map((b, i) => ["b" + i, b]), ...s.cubes.map((c, i) => ["c" + i, c])];
// The number of a chamber alone won't do: when someone leaves, the rest move to another set.
const samePlace = (a, b) => a.chambers[a.chamber] === b.chambers[b.chamber];
let last = null;             // the chamber as it was last drawn
function run(to) {
  if (sim && to >= sim.t) { stepTo(sim, to); last = sim; return; }
  sim = advance(G, Math.max(G.t, to), pending);
  // Where each thing would have been drawn now, had nothing changed.
  if (last && samePlace(last, sim) && last.startedAt === sim.startedAt && !last.done && sim.t >= last.t && sim.t - last.t < 200) {
    const was = new Map(things(stepTo(last, sim.t)));
    if (samePlace(last, sim)) for (const [k, b] of things(sim)) {
      const a = was.get(k), dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (d < .01 || d > NEAR) continue;
      if (!slides.has(k)) slides.set(k, new Fade(160));
      slides.get(k).jump(dx, dy, sim.t);
    }
  } else slides.clear();
  last = sim;
}

// Sounds the moments that are new. A correction can shift one by a few steps: it's still the same.
function listen(s) {
  const quiet = !heard || ctx.quiet;
  heard = (heard || []).filter(h => h.at > s.t - 3000);
  for (const e of s.fx) {
    const name = [e.kind, e.seat, e.slot, e.id].join();
    if (heard.some(h => h.name === name && Math.abs(h.at - e.at) < 120)) continue;
    heard.push({ name, at: e.at });
    if (!quiet && s.t - e.at < FRESH && SOUNDS[e.kind]) play(SOUNDS[e.kind], e);
  }
}

// ---- Drawing ------------------------------------------------------------------------------------

const f1 = v => Math.round(v * 10) / 10;
const line = (x1, y1, x2, y2, color, width, more = "") =>
  `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${more}/>`;

// The way to where the mouse or finger points, in the colours of the portals a click can open there.
function aimSvg(ch, b, seat) {
  const hit = raycast(ch, b.x, b.y - 2, ...aim.at);
  if (!hit) return "";
  const slots = [...new Set(slotsOf(aim))], colors = hit.panel ? slots.map(k => PLAYERS[seat % PLAYERS.length].portals[k]) : [COLORS.grate];
  const dash = 3, n = colors.length;
  return colors.map((c, i) => line(b.x, b.y - 2, hit.x, hit.y, c, 1, ` stroke-dasharray="${dash} ${dash * (n === 1 ? 1 : 2 * n - 1)}" stroke-dashoffset="${-i * dash * 2}"`)
    + (n === 1 ? `<circle cx="${f1(hit.x)}" cy="${f1(hit.y)}" r="2.4" fill="${c}"/>`
      : `<path d="M${f1(hit.x)} ${f1(hit.y - 2.6)}A2.6 2.6 0 0 ${i} ${f1(hit.x)} ${f1(hit.y + 2.6)}z" fill="${c}"/>`)).join("");
}

function draw(g) {
  const ch = chamberOf({ ...g, chamber: Math.min(g.chamber, g.chambers.length - 1) });
  if (drawn !== ch.id) {
    drawn = ch.id;
    ground.innerHTML = chamberBgSvg(ch);
  }
  // As the last step left it: what the buttons that are on open, and what the beams then reach.
  const now = world(ch, g.on), { active, beams, open } = activeIds(now, g), seat = mySeat(), marked = g.players.length > 1, tags = tagsOf(ch);
  const left = b => b.kind === "timer" && b.id in g.pressed ? Math.max(0, 1 - (g.t - g.pressed[b.id]) / b.ms) : 0;
  const place = (k, b) => { const o = slides.has(k) ? slides.get(k).at(g.t) : { x: 0, y: 0 }; return { ...b, x: f1(b.x + o.x), y: f1(b.y + o.y) }; };
  const bodies = g.bodies.map((b, i) => place("b" + i, b)), cubes = g.cubes.map((c, i) => place("c" + i, c));
  let out = ch.wires.map(w => wireSvg(w, active.has(w.id))).join("") + doorSvg(ch.exit, open, tags, active)
    + ch.gates.map((gate, i) => gateSvg(gate, GATE_KINDS[gate.kind].there(now.gateOn[i]), tags, active)).join("")
    + ch.buttons.map(b => buttonSvg(b, active.has(b.id), { tag: tags.get(b.id), left: left(b) })).join("")
    + ch.receivers.map(r => receiverSvg(r, active.has(r.id), { tag: tags.get(r.id) })).join("");
  for (const b of beams) out += line(...b, COLORS.laserGlow, 3.2, ` opacity="0.55"`) + line(...b, COLORS.laser, 1.3);
  g.portals.forEach((pair, s) => pair.forEach((p, k) => { if (p) out += portalSvg(p, s, k, marked); }));
  if (seat >= 0 && !g.done && aim) out += aimSvg(now, bodies[seat], seat);
  for (const c of cubes) out += cubeSvg(c.x, c.y);
  bodies.forEach((b, i) => {
    if (g.players[i].out) return;
    if (b.hold >= 0) out += line(b.x, b.y - 2, cubes[b.hold].x, cubes[b.hold].y, COLORS.wireOn, 1.2, ` opacity="0.6"`);
    const stride = !b.grounded ? .6 : Math.abs(b.vx) > .02 ? Math.sin(g.t / 45) : 0;
    out += playerSvg(b, g.players[i].color, i, { stride: f1(stride), marked, me: i === seat });
  });
  for (const e of g.fx) {
    const m = MOMENTS[e.kind], k = m && (g.t - e.at) / m.ms;
    if (m && k >= 0 && k < 1) out += m.draw(e, k);
  }
  layer.innerHTML = out;
  const hint = g.done ? "" : tr(ch.hint);
  if (hintEl.textContent !== hint) hintEl.textContent = hint;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

let dir = { x: 1, y: 0 };    // where a stick points, kept when it's let go
// The aim goes along with the player, unlike a mouse's.
function follow() {
  const b = sim && sim.bodies[mySeat()];
  if (b) aim = { pad: true, at: [b.x + dir.x * (W + H), b.y - 2 + dir.y * (W + H)] };
}
const deed = d => (_, on) => { if (on) send(d); };
const open = slot => (_, on) => {
  if (!on) return;
  if (!aim) follow();
  if (aim) send("portal", { slot, x: aim.at[0], y: aim.at[1] });
};
view.pad = {
  seats: () => mySeat() < 0 ? [] : [mySeat()],
  controls: [
    { on: "move", name: msg("Walk"), do(_, v) { if (Math.abs(v.x) > .3) held.set("pad", Math.sign(v.x)); else held.delete("pad"); steer(); } },
    { on: "aim", name: msg("Aim"), do(_, v) { const l = Math.hypot(v.x, v.y); if (l > .3) { dir = { x: v.x / l, y: v.y / l }; follow(); } } },
    { on: ["l2", "l1"], name: msg("First portal"), do: open(0) },
    { on: ["r2", "r1"], name: msg("Second portal"), do: open(1) },
    { on: "a", name: msg("Jump"), do: deed("jump") },
    { on: "x", name: msg("Pick up or put down a cube"), do: deed("grab") },
    { on: "y", name: msg("Start the chamber again"), more: true, do: deed("reset") },
  ],
  sounds: SOUNDS,
  rumble: { open: [.1, .4, 60], fizzle: [0, .3, 80], bounce: [.4, .3, 100], pad: [.7, .4, 160], drop: [.4, .1, 70], transit: [.4, .5, 120], clear: [.6, .8, 350], won: [.8, .8, 500] },
};
