// Mortágua's arena. Every frame it runs the arena on from the last state to the host's clock (the same
// simulation the rules use), with this device's own control changes mixed in as soon as they're made,
// so running and shooting answer at once instead of waiting for the host. When the host's state or
// this device's controls change it runs again from the host's state; otherwise it carries on from the
// last frame. The other players' changes come straight from their devices too (ctx.live, src/live.js),
// usually before the host's state has them. They are still news of a moment ago, so running again puts
// bodies somewhere else: they are drawn gliding there (src/smooth.js) instead of jumping. The whole arena fits the stage, with a bar per local player above it.
//
// Controls: one player on a device gets arrows or WASD to run, space or F to shoot and Q / E to change
// weapon; two share the keyboard (WASD, F, Q / E and arrows, Enter or /, , / .). On a touch screen a
// stick on the left runs and buttons on the right shoot and change weapon. The weapon bar's buttons
// pick a weapon too.
import { TILE, mapOf } from "./maps.js";
import { PR, FR, DIRS, WEAPON_KEYS, WEAPONS, RANKS, UPGRADES, snap, gridOf, stepTo, advance, lacks } from "./rules.js";
import { COLORS, ITEMS, SHOTS, itemSvg, wallTile, standing } from "./art.js";
import { el } from "../../utils.js";
import { Fade } from "../../smooth.js";
import { scope } from "../../i18n.js";
import { frames } from "../noisy.js";
import { SOUNDS, heard } from "./sounds.js";

const { t: tx, tr, msg } = scope("mortagua");

const NS = "http://www.w3.org/2000/svg", MAX_RUN = 4000;
const GLIDE = 200, FAR = TILE * 5;   // ms a body takes to glide to its corrected place; further than FAR it just goes
const RECENT = 3;                    // control changes in a live message, should an earlier one be lost
const RESEND = 1000;                 // ms between asking again for changes the host has gone past without
// Key sets: one player alone takes every key; two on one keyboard split them.
const PAD = {
  wasd: { move: { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] }, fire: [" ", "f"], prev: ["q"], next: ["e"] },
  arrows: { move: { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }, fire: ["Enter", "/"], prev: [","], next: ["."] },
};
const ALL = Object.fromEntries(["move", "fire", "prev", "next"].map(k => [k, k === "move" ? { ...PAD.wasd.move, ...PAD.arrows.move } : [...PAD.wasd[k], ...PAD.arrows[k]]]));

let root, svg, floorEl, layer, hud, msgEl, touch, ctx, G, raf = 0, mapId = null;
// sim: the arena as last run, to run again from G when `stale`; pending: control changes G lacks, this
// device's and others'; glides: body key -> Fade.
const ears = frames(SOUNDS, heard);
let sim = null, stale = false, pending = [], glides = new Map(), asked = 0, ctl = new Map(), lastId = 0, banner = { text: "", until: 0 };

const mySeats = () => G ? ctx.mine.filter(i => G.p[i] && !G.robot[i] && !G.players[i].out) : [];

export const view = {
  latest: true,
  // Another player's latest control changes, [at, id, d, f, w] each, straight from their device.
  live(seat, data) {
    if (!G || !G.last || !G.p[seat] || G.robot[seat] || !Array.isArray(data)) return;
    for (const c of data.slice(-RECENT)) {
      if (!Array.isArray(c)) continue;
      const [at, id, d, f, w] = c, a = { s: seat, id, at, d, f: !!f, w: WEAPONS[w] ? w : null };
      if (!Number.isInteger(id) || !Number.isFinite(at) || Math.abs(at - ctx.now()) > MAX_RUN || !(d === -1 || DIRS[d])) continue;
      if (!lacks(G, a) || pending.some(b => b.s === seat && b.id === id)) continue;
      pending.push(a);
      stale = true;
    }
  },
  mount(stage, c) {
    ctx = c; G = null; sim = null; pending = []; glides = new Map(); ctl = new Map(); mapId = null; ears.reset();
    root = el("div", "mt");
    root.tabIndex = 0;
    hud = el("div", "mt-hud");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("mt-arena");
    floorEl = document.createElementNS(NS, "g");
    layer = document.createElementNS(NS, "g");
    svg.append(floorEl, layer);
    msgEl = el("div", "mt-msg");
    touch = el("div", "mt-touch");
    touch.innerHTML = `<div class="mt-stick"><i></i></div><div class="mt-btns"><button class="mt-swap" aria-label="${tx("Next weapon")}">⟳</button><button class="mt-fire" aria-label="${tx("Shoot")}"></button></div>`;
    const wrap = el("div", "mt-wrap");
    wrap.append(svg, msgEl);
    root.append(hud, wrap, touch);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    hud.addEventListener("click", pick);
    stick(touch.querySelector(".mt-stick"));
    hold(touch.querySelector(".mt-fire"), on => change(touchSeat(), { f: on }));
    touch.querySelector(".mt-swap").addEventListener("pointerdown", e => { e.preventDefault(); cycle(touchSeat(), 1); });
  },
  render(g, c) {
    ctx = c;
    if (G && g.seed !== G.seed) { sim = null; pending = []; glides.clear(); }   // another game
    G = g;
    if (g.map !== mapId) { mapId = g.map; drawFloor(); }
    // Control changes the host has now are no longer this device's to add. Another player's that the host
    // went past without are theirs to send again, as this device does with its own.
    const mine = mySeats();
    pending = pending.filter(a => lacks(g, a) && (a.at >= g.t || mine.includes(a.s)));
    const missed = pending.filter(a => a.at < g.t), now = ctx.now();
    if (missed.length && Math.abs(now - asked) > RESEND) { asked = now; for (const { s, ...a } of missed) ctx.act({ t: "in", ...a }, s); }
    stale = true;
    touch.hidden = !mySeats().length;
    if (mySeats().length && document.activeElement !== root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Controls -----------------------------------------------------------------------------------

// The controls a seat on this device is holding: run way (x, y), trigger, weapon.
function controls(seat) {
  if (!ctl.has(seat)) ctl.set(seat, { keys: new Set(), sx: 0, sy: 0, f: false, kf: false, d: -1, w: null, sent: null });
  return ctl.get(seat);
}
const touchSeat = () => mySeats()[0];
function padOf(seat) {
  const mine = mySeats();
  return mine.length < 2 ? ALL : mine.indexOf(seat) === 0 ? PAD.wasd : mine.indexOf(seat) === 1 ? PAD.arrows : null;
}

function key(e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, down = e.type === "keydown";
  for (const seat of mySeats()) {
    const pad = padOf(seat);
    if (!pad) continue;
    const c = controls(seat);
    if (pad.move[k]) {
      e.preventDefault();
      if (down) c.keys.add(k); else c.keys.delete(k);
      let x = 0, y = 0;
      for (const h of c.keys) { x += pad.move[h][0]; y += pad.move[h][1]; }
      change(seat, { kx: x, ky: y });
      return;
    }
    if (pad.fire.includes(k)) { e.preventDefault(); if (!e.repeat) change(seat, { kf: down }); return; }
    if (down && !e.repeat && (pad.prev.includes(k) || pad.next.includes(k))) { e.preventDefault(); cycle(seat, pad.next.includes(k) ? 1 : -1); return; }
  }
}

// The weapon after (or before) the one in hand that the seat has ammo for.
function cycle(seat, by) {
  if (seat === undefined || !sim) return;
  const p = sim.s.p[seat], have = WEAPON_KEYS.filter(k => k in p.ammo && p.ammo[k] !== 0);
  if (!have.length) return;
  const i = have.indexOf(controls(seat).w || p.w);
  change(seat, { w: have[(i + by + have.length) % have.length] });
}
function pick(e) {
  const b = e.target.closest("[data-w]");
  if (b) change(+b.dataset.seat, { w: b.dataset.w });
}

// Folds a change into the seat's controls and, when what the rules see differs, sends it.
function change(seat, part) {
  if (seat === undefined || !G || G.done) return;
  const c = Object.assign(controls(seat), part);
  if ("kx" in part) { c.sx = c.kx; c.sy = c.ky; }
  const d = c.sx || c.sy ? dirOf(c.sx, c.sy) : -1, f = !!(c.f || c.kf), w = c.w;
  const was = c.sent;
  if (was && was.d === d && was.f === f && was.w === w) return;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now), G.last ? G.last[seat] + 1 : 0);
  const a = { t: "in", at: snap(now), id: lastId, d, f, w };
  c.sent = { d, f, w };
  pending.push({ ...a, s: seat });
  stale = true;
  c.recent = [...(c.recent || []), [a.at, a.id, d, f ? 1 : 0, w]].slice(-RECENT);
  if (ctx.live) ctx.live(c.recent, seat);
  ctx.act(a, seat);
}
// Eight ways from a stick or keys, without trigonometry (as rules.js dirOf).
function dirOf(x, y) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ay < ax * 0.4142) return x >= 0 ? 0 : 4;
  if (ax < ay * 0.4142) return y >= 0 ? 2 : 6;
  return x >= 0 ? (y >= 0 ? 1 : 7) : (y >= 0 ? 3 : 5);
}

// The touch stick: drag from its middle to run that way.
function stick(box) {
  const knob = box.firstElementChild;
  let id = null;
  const move = e => {
    if (e.pointerId !== id) return;
    const r = box.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, n = Math.hypot(x, y);
    const k = Math.min(1, n / (r.width / 2));
    knob.style.transform = n ? `translate(${x / n * k * r.width / 3}px, ${y / n * k * r.width / 3}px)` : "";
    change(touchSeat(), n > r.width * .12 ? { sx: x, sy: y } : { sx: 0, sy: 0 });
  };
  const end = e => { if (e.pointerId !== id) return; id = null; knob.style.transform = ""; change(touchSeat(), { sx: 0, sy: 0 }); };
  box.addEventListener("pointerdown", e => { e.preventDefault(); id = e.pointerId; box.setPointerCapture(id); move(e); });
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}
function hold(btn, set) {
  btn.addEventListener("pointerdown", e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); set(true); });
  for (const t of ["pointerup", "pointercancel"]) btn.addEventListener(t, () => set(false));
}

// ---- Drawing ------------------------------------------------------------------------------------

function drawFloor() {
  const grid = gridOf(mapId), rows = mapOf(mapId).rows;
  svg.setAttribute("viewBox", `0 0 ${grid.W} ${grid.H}`);
  let out = `<rect width="${grid.W}" height="${grid.H}" fill="${COLORS.floor}"/>`;
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    if (ch === "#") out += wallTile(x * TILE, y * TILE, TILE);
    else if ((x + y) % 2) out += `<rect x="${x * TILE}" y="${y * TILE}" width="${TILE}" height="${TILE}" fill="${COLORS.floor2}"/>`;
  }));
  floorEl.innerHTML = out;
}

const tile = (k, x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 10})">${ITEMS[k]}</g>`;
const f1 = v => Math.round(v * 10) / 10;

// Runs the arena on to the host's clock and draws it.
function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), to = Math.max(G.t, Math.min(snap(now), G.t + MAX_RUN));
  if (sim) stepTo(sim.s, to);
  if (!sim || stale || to < sim.s.t) {
    const was = sim && bodies(sim.s);
    sim = { s: advance(G, to, pending) };
    stale = false;
    if (was) glide(was, bodies(sim.s), now);
  }
  ears.hear(ctx, sim.s);
  draw(sim.s, now);
  raf = requestAnimationFrame(frame);
}

// Everyone on their feet, by a key that stays theirs from one run of the arena to the next.
const bodies = s => new Map([...s.p.map((p, i) => ["p" + i, p]).filter(([, p]) => p.alive), ...s.foes.map(f => ["f" + f.id, f])]);
// The arena ran again: whoever turned out to be elsewhere glides there from where they were drawn.
function glide(was, is, now) {
  for (const k of glides.keys()) if (!is.has(k)) glides.delete(k);
  for (const [k, b] of is) {
    const a = was.get(k), dx = a ? a.x - b.x : 0, dy = a ? a.y - b.y : 0;
    if (!dx && !dy) continue;
    if (Math.hypot(dx, dy) > FAR) { glides.delete(k); continue; }
    if (!glides.has(k)) glides.set(k, new Fade(GLIDE));
    glides.get(k).jump(dx, dy, now);
  }
}
const STILL = { x: 0, y: 0 };
const offset = (k, now) => glides.has(k) ? glides.get(k).at(now) : STILL;

function draw(s, now) {
  const t = s.t, parts = [], foes = s.foes.map(f => ({ f, o: offset("f" + f.id, now) })), off = s.p.map((_, i) => offset("p" + i, now));
  // Blood where the dead fell, under everything.
  for (const e of s.fx) if (e.k === "die") parts.push([-1, `<circle cx="${f1(e.x)}" cy="${f1(e.y + 3)}" r="5" fill="${COLORS.blood}" opacity="${f1(1 - (t - e.at) / 600)}"/>`]);
  for (const q of s.props) parts.push([q.ty * TILE + TILE, tile(q.k, q.tx * TILE, q.ty * TILE, TILE)]);
  for (const d of s.drops) if (d.until - t > 3000 || (t >> 7) % 2) parts.push([d.y, tile(d.k, d.x - 5, d.y - 5, 10)]);
  for (const { f, o } of foes) parts.push([f.y + o.y, standing(f.k, f1(f.x + o.x), f1(f.y + o.y + FR), { left: f.left })]);
  s.p.forEach((p, i) => {
    if (!p.alive) return;
    const blink = t < p.inv && (t >> 6) % 2 ? ` opacity=".45"` : "", left = DIRS[p.dir][0] < 0;
    const gun = WEAPONS[p.w].kind === "place" ? null : p.w;
    const x = p.x + off[i].x, y = p.y + off[i].y;
    parts.push([y, `<g${blink}>${standing("person", f1(x), f1(y + PR), { color: G.players[i].color || "#2f7de1", left, gun })}</g>`]);
  });
  parts.sort((a, b) => a[0] - b[0]);
  let out = parts.map(p => p[1]).join("");
  for (const b of s.shots) out += `<g transform="translate(${f1(b.x)} ${f1(b.y)})">${SHOTS[b.k]}</g>`;
  for (const e of s.fx) {
    const age = (t - e.at) / 600;
    const o = off[e.seat] || STILL;   // a shot leaves the gun where it's drawn
    if (e.k === "shot" && t - e.at < 80) out += `<line x1="${f1(e.x + o.x)}" y1="${f1(e.y + o.y - 6)}" x2="${f1(e.x2)}" y2="${f1(e.y2 - 6)}" class="mt-tracer${WEAPONS[e.w]?.pierce ? " mt-rail" : ""}"/>`;
    else if (e.k === "boom") out += `<circle cx="${f1(e.x)}" cy="${f1(e.y)}" r="${f1(e.r * (.4 + age))}" fill="${COLORS.fire}" opacity="${f1(1 - age)}"/><circle cx="${f1(e.x)}" cy="${f1(e.y)}" r="${f1(e.r * .5 * (.4 + age))}" fill="${COLORS.flame}" opacity="${f1(1 - age)}"/>`;
    else if (e.k === "hurt") out += `<circle cx="${f1(e.x)}" cy="${f1(e.y - 6)}" r="7" fill="${COLORS.blood}" opacity="${f1(.4 * (1 - age))}"/>`;
  }
  layer.innerHTML = out;
  camera(s, off);
  drawHud(s);
}

// On a small screen the whole arena would leave tiles a few pixels wide, so the view closes in on
// this device's player instead, keeping tiles at least MIN_TILE pixels and sliding along with them.
const MIN_TILE = 22;
// What the upgrade at rank n does, in words.
const upgradeWords = n => Object.keys(RANKS[n - 1]).filter(k => k !== "up").map(k => UPGRADES[k]).filter((w, i, a) => a.indexOf(w) === i).map(tr).join(", ");
function camera(s, off) {
  const grid = gridOf(mapId), w = svg.clientWidth, h = svg.clientHeight;
  const fit = Math.min(w / grid.W, h / grid.H) * TILE, seat = mySeats().find(i => s.p[i].alive), me = s.p[seat];
  let box = `0 0 ${grid.W} ${grid.H}`;
  if (fit && fit < MIN_TILE && me) {
    const vw = Math.min(grid.W, w / MIN_TILE * TILE), vh = Math.min(grid.H, h / MIN_TILE * TILE);
    const at = (c, v, all) => f1(Math.max(0, Math.min(all - v, c - v / 2)));
    box = `${at(me.x + off[seat].x, vw, grid.W)} ${at(me.y + off[seat].y, vh, grid.H)} ${f1(vw)} ${f1(vh)}`;
  } else if (fit < MIN_TILE && !me) box = svg.getAttribute("viewBox");   // hold still while they're down
  if (svg.getAttribute("viewBox") !== box) svg.setAttribute("viewBox", box);
}

function drawHud(s) {
  const mine = mySeats(), t = s.t;
  const bars = (mine.length ? mine : []).map(i => {
    const p = s.p[i], c = G.players[i].color || "#2f7de1";
    const guns = WEAPON_KEYS.filter(k => k in p.ammo).map(k => `<button class="mt-w${k === p.w ? " on" : ""}${p.ammo[k] === 0 ? " empty" : ""}" data-w="${k}" data-seat="${i}" title="${tr(WEAPONS[k].name)}">${itemSvg(k)}<small>${p.ammo[k] < 0 ? "∞" : p.ammo[k]}</small></button>`).join("");
    const life = p.alive ? `<span class="mt-hp"><i style="width:${Math.round(p.hp)}%;background:${c}"></i></span>` : `<span class="mt-down">${tx("back in {n}", { n: Math.max(0, Math.ceil((p.backAt - t) / 1000)) })}</span>`;
    return `<div class="mt-bar">${life}<span class="mt-guns">${guns}</span><b class="mt-pts"><small>${tx("Lv {n}", { n: p.rank })}</small> ${p.score}${p.combo > 1 ? `<em>×${Math.min(p.combo, 10)}</em>` : ""}</b></div>`;
  }).join("");
  const others = s.mode === "versus"
    ? s.p.map((p, i) => `<b style="color:${G.players[i].color || "#888"}">${p.frags}</b>`).join(" · ") + ` <small>${tx("of {n}", { n: s.frags })}</small>`
    : tx("Wave {n} · {kills} down", { n: s.wave.n || 1, kills: s.kills });
  const html = `${bars}<div class="mt-info">${others}</div>`;
  if (hud.dataset.html !== html) { hud.dataset.html = html; hud.innerHTML = html; }
  // A word across the middle: a new wave, a weapon earned, falling.
  for (const e of s.fx) {
    if (e.k === "wave" && t >= e.at && t - e.at < 300) banner = { text: s.mode === "versus" ? "" : tx("Wave {n}", { n: e.n }), until: e.at + 1500 };
    if (e.k === "earn" && mine.includes(e.seat) && t - e.at < 300) banner = { text: e.up ? tx("Level {n}: {weapon}, {upgrades}", { n: e.rank, weapon: tr(WEAPONS[e.w].name), upgrades: upgradeWords(e.rank) }) : tx("Level {n}: {weapon}!", { n: e.rank, weapon: tr(WEAPONS[e.w].name) }), until: e.at + 1500 };
  }
  if (s.wave.n === 0 && s.mode !== "versus") banner = { text: tx("Get ready"), until: s.wave.nextAt };
  const msg = s.done ? "" : t < banner.until ? banner.text : "";
  if (msgEl.textContent !== msg) msgEl.textContent = msg;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  controls: [
    { on: "move", name: msg("Run"), do: (seat, v) => change(seat, { sx: v.x, sy: v.y }) },
    { on: ["a", "r2"], name: msg("Shoot"), do: (seat, on) => change(seat, { f: on }) },
    { on: ["r1", "y"], show: ["r1"], name: msg("Next weapon"), do: (seat, on) => on && cycle(seat, 1) },
    { on: "l1", more: true, name: msg("Previous weapon"), do: (seat, on) => on && cycle(seat, -1) },
  ],
  rumble: { boom: [.9, .6, 260], hurt: [.6, .3, 160], fall: [1, .6, 400], shotgun: [.4, .3, 90], railgun: [.3, .6, 120] },
};
