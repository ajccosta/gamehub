// Parque das Nações' board. The car you drive runs on this device alone (physics.js), so it answers at
// once whoever hosts; when it stands in a bay the view counts it itself (rules.js parked) and brings the
// next, and the host's word follows. Where everyone's car is goes over the live channel, only to be
// drawn in the small car parks; computers' cars are worked out from their plans.
//
// Controls: arrows or WASD, space to brake; on a touch screen a bar to steer with and two pedals.
import { CARS } from "./cars.js";
import { SIZES } from "./lots.js";
import { parked, lotAt, deck, carOf, LIFT_MS, NEXT_MS } from "./rules.js";
import { drive, spawn, obstacles, inBay, fits, corners } from "./physics.js";
import { poseOf } from "./ai.js";
import { fitLook, paintLot, paintStanding, trace, carSvg } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { ready, play } from "../../sound.js";
import { Track } from "../../smooth.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: tx, tr, msg } = scope("parque");

const SEND_MS = 75, UNHEARD_MS = 2500;         // how often our car's place is sent; how long the host may take over a parked one
const STILL = .35, STILL_S = .05;              // it stands when slower than this, for this long
const COME = 5, SHOW_MS = 550;                 // metres a car rolls in from; how long the mark of a parked one lasts
// What each key does; one entry a key.
const KEYS = { ArrowUp: "gas", w: "gas", ArrowDown: "back", s: "back", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right", " ": "stop" };
const PEDAL = up => `<svg viewBox="0 0 10 10" aria-hidden="true"><polygon points="${up ? "5,1 9,8 1,8" : "5,9 9,2 1,2"}" fill="#fff"/></svg>`;

let root, hud, main, side, msgEl, tipEl, touch, ctx, G, raf = 0, last = 0, was = {}, boards = new Map(), minis = "", watched = null, odd = false;
let me = null;                                 // our own play: {key, p, s, block, sent, heard, note, still, inside, fx, ...}
let held = new Set(), wheel = 0, pedals = { gas: 0, back: 0 };
let others = new Map();                        // seat -> where its car is, from the live channel

const mySeat = () => { const i = ctx.mine.find(i => G.p[i] && !G.robot[i] && !G.players[i].out); return i === undefined ? -1 : i; };
const step = p => p.f * 1000 + p.i;
const colorOf = i => G.players[i].color || "#2f7de1";
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const sound = (id, ...args) => { if (!ctx.quiet) play(SOUNDS[id], ...args); };

export const view = {
  latest: true,
  mount(stage, c) {
    ctx = c; G = null; was = {}; boards = new Map(); minis = ""; watched = null; last = 0; others.clear(); release();
    if (!c.quiet) ready();
    root = el("div", "pq");
    root.tabIndex = 0;
    root.innerHTML = `<div class="pq-hud"></div><div class="pq-mid"><div class="pq-main"><canvas></canvas><div class="pq-msg"></div><div class="pq-tip"></div></div><div class="pq-side"></div></div>
      <div class="pq-touch"><div class="pq-wheel" aria-label="${tx("Steer")}"><i></i></div><div class="pq-pedals"><button class="pq-back" aria-label="${tx("Brake and back up")}">${PEDAL(false)}</button><button class="pq-gas" aria-label="${tx("Accelerate")}">${PEDAL(true)}</button></div></div>`;
    [hud, main, side, msgEl, tipEl, touch] = ["hud", "main", "side", "msg", "tip", "touch"].map(k => root.querySelector(".pq-" + k));
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    root.addEventListener("blur", release);    // keys let go elsewhere would stay held
    side.addEventListener("click", e => { const b = e.target.closest("[data-seat]"); if (b && G && mySeat() < 0) watched = +b.dataset.seat; });
    steering(touch.querySelector(".pq-wheel"));
    for (const k of ["gas", "back"]) pedal(touch.querySelector(".pq-" + k), k);
  },
  render(g, c) {
    ctx = c; G = g;
    const seat = mySeat();
    if (seat < 0) me = null;
    else {
      const k = g.seed + "/" + seat;
      if (!me || me.key !== k) { me = { key: k, seat, fx: [], note: null }; take(g.p[seat]); }
      else if (step(g.p[seat]) >= step(me.p)) { me.sent = 0; if (step(g.p[seat]) > step(me.p)) take(g.p[seat]); else me.p = clone(g.p[seat]); }
    }
    touch.hidden = seat < 0 || g.done;
    if (seat >= 0 && document.activeElement !== root && !root.contains(document.activeElement) && !typing()) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
  live(seat, d, when) {
    if (!G || !G.p[seat] || !d || ![d.f, d.i, d.x, d.y, d.a].every(Number.isFinite)) return;
    const now = ctx.now(), at = Number.isFinite(when) ? when : now, k = d.f * 1000 + d.i;
    let o = others.get(seat);
    if (!o || o.k !== k || o.seed !== G.seed) others.set(seat, o = { k, seed: G.seed, pos: new Track(d.x, d.y), turn: new Track(d.a, 0) });
    o.stalled = !!d.s;
    o.pos.add(at, d.x, d.y, now); o.turn.add(at, d.a, 0, now);
  },
};
const clone = v => JSON.parse(JSON.stringify(v));
const typing = () => { const a = document.activeElement; return a && a.matches("input, textarea, select"); };

// ---- Controls -----------------------------------------------------------------------------------

function release() { held.clear(); }
function key(e) {
  const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!k || !me || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (e.type === "keydown") held.add(k); else held.delete(k);
}
// The wheel follows the thumb from wherever it lands, so there's no middle to look for.
function steering(bar) {
  const knob = bar.firstElementChild;
  let id = null, x0 = 0;
  const set = v => { wheel = v; knob.style.transform = `translateX(${v * (bar.clientWidth / 2 - 46)}px)`; };
  const end = e => { if (e.pointerId === id) { id = null; set(0); } };
  bar.addEventListener("pointerdown", e => { e.preventDefault(); id = e.pointerId; bar.setPointerCapture(id); x0 = e.clientX; });
  bar.addEventListener("pointermove", e => {
    if (e.pointerId !== id) return;
    const reach = Math.min(64, bar.clientWidth * .32), v = Math.max(-1, Math.min(1, (e.clientX - x0) / reach));
    if (Math.abs(v) === 1) x0 = e.clientX - v * reach;   // turning back answers at once
    set(v);
  });
  for (const k of ["pointerup", "pointercancel", "lostpointercapture"]) bar.addEventListener(k, end);
  wheel = 0;
}
function pedal(b, k) {
  const set = on => { pedals[k] = on ? 1 : 0; b.classList.toggle("on", on); };
  b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(n, () => set(false));
  b.addEventListener("contextmenu", e => e.preventDefault());
  set(false);
}
function controls(v) {
  const on = k => held.has(k) ? 1 : 0, c = { steer: Math.max(-1, Math.min(1, on("right") - on("left") + wheel)), gas: Math.max(on("gas"), pedals.gas), brake: Math.max(on("back"), pedals.back) };
  // Space only stops the car: once it stands, it stays.
  if (on("stop")) Object.assign(c, v > .2 ? { gas: 0, brake: 1 } : v < -.2 ? { gas: 1, brake: 0 } : { gas: 0, brake: 0 });
  return c;
}

// ---- Our own car --------------------------------------------------------------------------------

// Goes on from a player as the rules have them: a new car at the entry.
function take(p) {
  me.p = clone(p);
  me.block = null; me.still = 0; me.inside = -1; me.bumps = 0; me.sent = 0;
  me.s = spawn(lotAt(G, p.f));
}
function driveOn(now, dt) {
  const { p, s } = me;
  if (me.sent && performance.now() - me.sent > UNHEARD_MS) return take(G.p[me.seat]);   // the host never took it
  if (now < p.from || now > G.end || G.done) return;
  const lot = lotAt(G, p.f), { type } = carOf(G, p), car = CARS[type];
  if (!me.block) me.block = obstacles(lot, p.bays);
  const n = drive(lot, me.block, car, s, controls(s.v), Math.min(dt, .1, (now - p.from) / 1000));
  if (n) { me.bumps += n; sound("bump"); }
  me.inside = lot.bays.findIndex((bay, b) => !p.bays[b] && fits(car, bay) && inBay(car, s, bay));
  me.still = me.inside >= 0 && !s.stall && Math.abs(s.v) < STILL ? me.still + dt : 0;
  if (me.still < STILL_S) return;
  const a = { t: "park", f: p.f, i: p.i, b: me.inside, x: round(s.x), y: round(s.y), a: round(s.a), at: Math.min(G.end, Math.floor(now)), bumps: me.bumps };
  const cars = deck(G, p.f), next = clone(p);
  parked(G, next, a);
  me.fx.push({ f: p.f, b: a.b, at: now });
  sound("park");
  if (next.away > p.away) { me.note = { text: tx("No room: {car}", { car: cars.slice(p.i + 1, p.i + 1 + next.away - p.away).map(c => tr(CARS[c.type].name)).join(", ") }), until: next.from - NEXT_MS - (next.f > p.f ? LIFT_MS : 0) }; sound("away"); }
  if (next.f > p.f) sound("floor");
  take(next);
  me.sent = performance.now();
  ctx.act(a, me.seat);
}
const round = v => Math.round(v * 1000) / 1000;
function tell(now) {
  if (!me || now < me.p.from || now > G.end || now - (me.told || 0) < SEND_MS && now >= me.told) return;
  const { p, s } = me, d = { f: p.f, i: p.i, x: Math.round(s.x * 100) / 100, y: Math.round(s.y * 100) / 100, a: Math.round(s.a * 100) / 100, ...(s.stall && { s: 1 }) }, is = JSON.stringify(d);
  if (is === me.said && now - me.told < 600) return;
  me.told = now; me.said = is;
  ctx.live(d, me.seat);
}

// ---- Drawing ------------------------------------------------------------------------------------

function frame(at) {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), dt = last ? (at - last) / 1000 : 0;
  last = at; odd = !odd;
  if (me) { driveOn(now, dt); tell(now); }
  draw(now);
  raf = requestAnimationFrame(frame);
}

// A player as we know them (ourselves first hand) and where their car is; null when it isn't there yet.
const playerOf = i => me && me.seat === i ? me.p : G.p[i];
function carNow(i, p, now) {
  const lot = lotAt(G, p.f), { type, paint } = carOf(G, p), e = lot.entry;
  if (now > G.end && !(me && me.seat === i)) now = G.end;
  if (now < p.from) {                          // it rolls in from outside
    const k = Math.max(now < G.start ? 1 : 0, 1 - (p.from - now) / NEXT_MS);
    return k <= 0 ? null : { type, paint, x: e.x - Math.cos(e.a) * COME * (1 - k), y: e.y - Math.sin(e.a) * COME * (1 - k), a: e.a, alpha: k };
  }
  let pose = e;
  if (me && me.seat === i) pose = { ...me.s, stalled: me.s.stall > 0 };
  else if (G.robot[i]) { if (p.plan) pose = poseOf(lot, type, p.plan, G.level[i], now); }
  else { const o = others.get(i); if (o && o.seed === G.seed && o.k === step(p)) { const q = o.pos.at(now); pose = { x: q.x, y: q.y, a: o.turn.at(now).x, stalled: o.stalled }; } }
  return { type, paint, x: pose.x, y: pose.y, a: pose.a, stalled: pose.stalled };
}

// One car park on a canvas, with what never changes painted once and kept.
class Board {
  constructor(canvas) { this.canvas = canvas; this.g = canvas.getContext("2d"); this.key = ""; }
  size(lot, letters) {
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr), key = [lot.id, W, H, letters && Object.values(letters)].join();
    if (!W || !H) return false;
    if (key === this.key) return true;
    this.key = key; c.width = W; c.height = H;
    this.v = fitLook(lot.w, lot.h, W, H);
    this.still = document.createElement("canvas"); this.still.width = W; this.still.height = H;
    paintLot(this.still.getContext("2d"), this.v, lot, letters);
    return true;
  }
  draw(i, now, big) {
    const p = playerOf(i), lot = lotAt(G, p.f), { g } = this;
    if (!this.size(lot, big && Object.fromEntries(Object.keys(SIZES).map(k => [k, tr(SIZES[k].letter)])))) return;
    const { v, canvas } = this, car = now >= G.end && !p.bays.length && !me ? null : carNow(i, p, now), ground = (o, s, grow) => corners(o, s, grow).map(q => v.at(...q));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    // A new floor comes up into place.
    const up = p.f && now < p.from ? Math.min(1, Math.max(0, 1 - (p.from - now - LIFT_MS + 500) / 500)) : 1;
    g.globalAlpha = .15 + .85 * up; g.translate(0, (1 - up) * (1 - up) * canvas.height * .12);
    g.drawImage(this.still, 0, 0);
    if (big && car && now >= p.from && now < G.end) this.lights(p, lot, car, ground);
    const cars = p.bays.map((c, b) => {
      if (!c) return null;
      const f = me && me.seat === i && me.fx.find(f => f.f === p.f && f.b === b), k = f ? (now - f.at) / SHOW_MS : 1;
      return { ...c, z: k < 1 ? .45 * Math.sin(Math.PI * Math.min(1, k * 1.8)) * (k < .56) : 0 };
    }).filter(Boolean);
    if (car) {
      const shake = car.stalled ? Math.sin(now / 22) * .05 : 0;
      if (big) { g.strokeStyle = colorOf(i); g.lineWidth = Math.max(2, .16 * v.scale); g.lineJoin = "round"; trace(g, ground(CARS[car.type], car, .32)); g.stroke(); }
      cars.push({ ...car, x: car.x + shake });
    }
    paintStanding(g, v, lot, cars);
    if (car && car.stalled) this.stars(car, now);
    if (me && me.seat === i) {
      me.fx = me.fx.filter(f => now - f.at < SHOW_MS && f.f === p.f);
      for (const f of me.fx) { const k = (now - f.at) / SHOW_MS, bay = lot.bays[f.b]; g.globalAlpha = 1 - k; g.strokeStyle = "#fff"; g.lineWidth = .3 * v.scale * (1 - k); trace(g, ground(bay, bay, k * 1.2)); g.stroke(); g.globalAlpha = 1; }
    }
  }
  // The free bays this car fits: those of its own size bright, larger ones faint, the one it's in white.
  lights(p, lot, car, ground) {
    const { g } = this, c = CARS[car.type];
    lot.bays.forEach((bay, b) => {
      if (p.bays[b] || !fits(c, bay)) return;
      const inside = me && me.p === p && me.inside === b, snug = bay.size === c.bay;
      trace(g, ground(bay, bay, -.12));
      g.fillStyle = inside ? "rgba(255,255,255,.75)" : snug ? "rgba(95,214,120,.55)" : "rgba(255,214,90,.2)"; g.fill();
    });
  }
  // Three sparks over a car that has hit something.
  stars(car, now) {
    const { g, v } = this;
    g.fillStyle = "#ffd84a";
    for (let k = 0; k < 3; k++) {
      const a = now / 260 + k * Math.PI * 2 / 3, [x, y] = v.at(car.x + Math.cos(a) * 1.1, car.y + Math.sin(a) * 1.1, 2.5), r = .42 * v.scale;
      trace(g, Array.from({ length: 8 }, (_, i) => { const q = i * Math.PI / 4, d = i % 2 ? r * .4 : r; return [x + Math.cos(q) * d, y + Math.sin(q) * d]; })); g.fill();
    }
  }
}
const boardOf = canvas => { if (!boards.has(canvas)) boards.set(canvas, new Board(canvas)); return boards.get(canvas); };
const put = (box, k, html) => { if (was[k] !== html) { box.innerHTML = was[k] = html; return true; } };

function draw(now) {
  const own = me ? me.seat : -1, shown = own >= 0 ? own : watched !== null && G.p[watched] ? watched : ctx.viewing ?? 0, p = playerOf(shown);
  boardOf(main.firstElementChild).draw(shown, now, true);
  const rest = G.p.map((_, i) => i).filter(i => i !== shown);
  put(side, "side", rest.map(i => `<button type="button" tabindex="-1" class="pq-mini" data-seat="${i}"><canvas></canvas><span><i style="background:${esc(colorOf(i))}"></i><em>${esc(who(G.players[i].name))}</em><b></b></span></button>`).join(""));
  rest.forEach((i, k) => {
    const b = side.children[k], n = b.querySelector("b"), text = String(playerOf(i).n);
    if (n.textContent !== text) n.textContent = text;
    b.classList.toggle("out", !!G.players[i].out);
    if ((k % 2 === 0) === odd) boardOf(b.firstElementChild).draw(i, now, false);   // every other frame is plenty
  });
  const left = Math.max(0, Math.min(G.secs, Math.ceil((G.end - now) / 1000))), cars = deck(G, p.f);
  put(hud, "hud", `<span class="pq-time${left <= 10 ? " late" : ""}">${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}</span><span class="pq-n"><b>${p.n}</b> ${tx("{n|car|cars}", { n: p.n })}</span><span>${tx("Floor {n}", { n: p.f + 1 })}</span>`
    + `<span class="pq-next">${cars.length > p.i + 1 ? `<em>${tx("Next")}</em>` : ""}${cars.slice(p.i + 1, p.i + 3).map(c => carSvg(c.type, c.paint)).join("")}</span>`);
  const wait = Math.ceil((G.start - now) / 1000), over = now >= G.end;
  const msg = G.done ? "" : over ? tx("Time's up!") : wait > 0 ? String(Math.min(3, wait)) : now < G.start + 700 ? tx("Go!")
    : me && me.note && now < me.note.until ? me.note.text : p.f && now < p.from ? tx("Floor {n}", { n: p.f + 1 }) : "";
  if (was.msg !== msg) {
    if (was.msg !== undefined) { if (over && !G.done) sound("end"); else if (wait > 0) sound("tick"); else if (now < G.start + 700) sound("go"); }
    msgEl.textContent = was.msg = msg;
  }
  const tip = me && !G.done && !p.n && p.f === 0 && !over ? tx("Stop inside a green bay to park") : "";
  if (was.tip !== tip) tipEl.textContent = was.tip = tip;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

const hold = (k, down) => { if (down) held.add(k); else held.delete(k); };
view.pad = {
  seats: () => me ? ctx.mine.filter(i => i === mySeat()) : [],
  controls: [
    { on: "move", name: msg("Steer"), do: (seat, v) => { wheel = v.x; } },
    { on: "r2", amount: true, name: msg("Accelerate"), do: (seat, v) => { pedals.gas = v; } },
    { on: "l2", amount: true, name: msg("Brake and back up"), do: (seat, v) => { pedals.back = v; } },
    { on: "a", more: true, name: msg("Accelerate"), do: (seat, on) => hold("gas", on) },
    { on: "b", more: true, name: msg("Brake and back up"), do: (seat, on) => hold("back", on) },
    { on: "x", name: msg("Only brake"), do: (seat, on) => hold("stop", on) },
  ],
  sounds: SOUNDS,
  rumble: { bump: [.8, .4, 200], park: [.1, .4, 90] },
};
