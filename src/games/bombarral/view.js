// Bombarral's board. Every frame it runs the grid on from the last state to the host's clock (the same
// simulation the rules use), with this device's own control changes mixed in as soon as they're made,
// so walking answers at once instead of waiting for the host. When the host's state or this device's
// controls change it runs again from the host's state; otherwise it carries on from the last frame.
//
// Controls: one player on a device gets arrows or WASD to walk and space (or Enter) to lay a bomb; two
// share the keyboard (WASD and space, arrows and Enter). On a touch screen a stick on the left walks
// and a button on the right lays the bomb. The way pressed last goes first; one held besides it is
// taken where that is blocked, which is how a corner is taken without timing it.
import { CELL, GW, GH, FUSE_MS, FLAME_MS, OVER_MS, SHADOW_MS, SPIRAL, STONE, SOFT, BREAKING, POWERS, POWER_KEYS, mapOf, fallAt, snap, stepTo, advance } from "./rules.js";
import { tile, bomb, flame, picker, picSvg, headSvg, COLORS } from "./art.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import { frames } from "../noisy.js";
import { SOUNDS } from "./sounds.js";

const { t: tx, tr, msg } = scope("bombarral");

const NS = "http://www.w3.org/2000/svg", MAX_RUN = 4000;
const T = 10, RIM = 4, U = T / CELL;           // drawing units: a cell, the rim round the grid, one unit of the rules
// Key sets: one player alone takes every key; two on one keyboard split them. Ways are the rules' DIRS.
const PAD = {
  wasd: { move: { d: 0, s: 1, a: 2, w: 3 }, lay: [" "] },
  arrows: { move: { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 3 }, lay: ["Enter", "/"] },
};
const ALL = { move: { ...PAD.wasd.move, ...PAD.arrows.move }, lay: [...PAD.wasd.lay, ...PAD.arrows.lay] };

let root, svg, ground, layer, hud, msgEl, touch, ctx, G, raf = 0, drawn = "", hudWas = "";
const ears = frames(SOUNDS);
let sim = null, pending = [], ctl = new Map(), lastId = 0;

const mySeats = () => G ? ctx.mine.filter(i => G.p[i] && !G.robot[i] && !G.players[i].out) : [];

export const view = {
  mount(stage, c) {
    ctx = c; G = null; sim = null; pending = []; ctl = new Map(); drawn = hudWas = ""; ears.reset();
    root = el("div", "bb");
    root.tabIndex = 0;
    hud = el("div", "bb-hud");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("bb-board");
    svg.setAttribute("viewBox", `${-RIM} ${-RIM} ${GW * T + 2 * RIM} ${GH * T + 2 * RIM}`);
    ground = document.createElementNS(NS, "g");
    layer = document.createElementNS(NS, "g");
    svg.append(ground, layer);
    msgEl = el("div", "bb-msg");
    touch = el("div", "bb-touch");
    touch.innerHTML = `<div class="bb-stick"><i></i></div><button class="bb-lay" aria-label="${tx("Lay a bomb")}">${picSvg("pear")}</button>`;
    const wrap = el("div", "bb-wrap");
    wrap.append(svg, msgEl);
    root.append(hud, wrap, touch);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    // Keys let go while the board isn't listening would stay held.
    root.addEventListener("blur", () => { for (const seat of mySeats()) { controls(seat).keys = []; steer(seat); } });
    stick(touch.querySelector(".bb-stick"));
    touch.querySelector(".bb-lay").addEventListener("pointerdown", e => { e.preventDefault(); send(touchSeat(), true); });
  },
  render(g, c) {
    ctx = c;
    G = g;
    // Control changes the host has now are no longer this device's to add; nor are those it folded past,
    // and one that got there too late to count is sent again, or the player would walk on the old way.
    const have = new Set(g.inputs.map(a => a.s + ":" + a.id)), late = new Set();
    pending = pending.filter(a => {
      if (a.at < g.t && a.id > g.p[a.s].id) late.add(a.s);
      return a.at >= g.t && !have.has(a.s + ":" + a.id);
    });
    sim = null;
    const mine = mySeats();
    for (const seat of late) if (mine.includes(seat) && !pending.some(a => a.s === seat)) { controls(seat).sent = ""; queueMicrotask(() => send(seat)); }
    touch.hidden = !mine.length;
    if (mine.length && document.activeElement !== root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Controls -----------------------------------------------------------------------------------

// The controls a seat on this device is holding: keys down (oldest first), ways d and e, and the last sent.
function controls(seat) {
  if (!ctl.has(seat)) ctl.set(seat, { keys: [], d: -1, e: -1, sent: "-1,-1" });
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
    if (k in pad.move) {
      e.preventDefault();
      if (e.repeat) return;
      const c = controls(seat);
      c.keys = c.keys.filter(h => h !== k);
      if (down) c.keys.push(k);
      return steer(seat);
    }
    if (pad.lay.includes(k)) { e.preventDefault(); if (down && !e.repeat) send(seat, true); return; }
  }
}
// The way pressed last, and the last one held across it.
function steer(seat) {
  const c = controls(seat), ways = c.keys.map(k => ALL.move[k]).reverse();
  const d = ways.length ? ways[0] : -1, e = ways.find(w => (w - d) % 2 !== 0);
  Object.assign(c, { d, e: e === undefined ? -1 : e });
  send(seat);
}

// Sends the seat's controls when the way it walks has changed, or it lays a bomb.
function send(seat, lay = false) {
  if (seat === undefined || !G || G.done || !mySeats().includes(seat)) return;
  const c = controls(seat), held = c.d + "," + c.e;
  if (!lay && c.sent === held) return;
  c.sent = held;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now));
  const a = { t: "in", at: Math.max(snap(now), G.t), id: lastId, d: c.d, e: c.e, b: lay };
  pending.push({ ...a, s: seat });
  sim = null;
  ctx.act(a, seat);
}

// Walks the way a stick leans (0, 0: stands still); well off the straight, the other way counts too.
function aim(seat, x, y) {
  if (seat === undefined) return;
  const c = controls(seat), h = x > 0 ? 0 : 2, v = y > 0 ? 1 : 3, ax = Math.abs(x), ay = Math.abs(y);
  // The way it's going holds until the stick is clearly nearer the other one.
  const bias = c.d < 0 ? 1 : c.d % 2 ? .8 : 1.25, across = ax * bias < ay, minor = across ? ax / ay : ay / ax;
  Object.assign(c, !x && !y ? { d: -1, e: -1 } : { d: across ? v : h, e: minor > .35 ? (across ? h : v) : -1 });
  send(seat);
}

// The touch stick: drag from its middle to walk that way.
function stick(box) {
  const knob = box.firstElementChild;
  let id = null;
  const set = (x, y) => aim(touchSeat(), x, y);
  const move = ev => {
    if (ev.pointerId !== id) return;
    const r = box.getBoundingClientRect(), x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2, n = Math.hypot(x, y);
    const k = Math.min(1, n / (r.width / 2));
    knob.style.transform = n ? `translate(${x / n * k * r.width / 3}px, ${y / n * k * r.width / 3}px)` : "";
    if (n < r.width * .12) return set(0, 0);
    set(x, y);
  };
  const end = ev => { if (ev.pointerId !== id) return; id = null; knob.style.transform = ""; set(0, 0); };
  box.addEventListener("pointerdown", ev => { ev.preventDefault(); id = ev.pointerId; box.setPointerCapture(id); move(ev); });
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}

// ---- Drawing ------------------------------------------------------------------------------------

const f1 = v => Math.round(v * 10) / 10, f2 = v => Math.round(v * 100) / 100;
const colorOf = i => G.players[i].color || "#2f7de1";
const at = c => [c % GW * T, Math.floor(c / GW) * T];

// The floor, the blocks and the power-ups lying about: drawn again only when one of them changes.
function drawGround(s) {
  const was = s.map + s.cells.join("") + s.items.map(i => i.c + i.k).join();
  if (was === drawn) return;
  drawn = was;
  const m = mapOf(s.map), W = GW * T, H = GH * T;
  let out = `<rect x="${-RIM}" y="${-RIM}" width="${W + 2 * RIM}" height="${H + 2 * RIM}" rx="2" fill="${m.stone}"/><rect width="${W}" height="${H}" fill="${m.floor}"/>`;
  s.cells.forEach((v, c) => {
    const [x, y] = at(c);
    if (v === STONE) out += tile("stone", x, y, T, m);
    else {
      if ((c % GW + Math.floor(c / GW)) % 2) out += `<rect x="${x}" y="${y}" width="${T}" height="${T}" fill="${m.floor2}"/>`;
      if (v === SOFT) out += tile(m.crate, x, y, T, m);
    }
  });
  for (const it of s.items) out += tile(it.k, ...at(it.c));
  ground.innerHTML = out;
}

// Runs the grid on to the host's clock and draws it.
function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const to = Math.min(snap(ctx.now()), G.t + MAX_RUN);
  if (!sim || to < sim.t) sim = advance(G, Math.max(G.t, to), pending);
  else stepTo(sim, to);
  ears.hear(ctx, sim);
  draw(sim);
  raf = requestAnimationFrame(frame);
}

function draw(s) {
  const t = s.t, m = mapOf(s.map);
  drawGround(s);
  let out = "";
  // Blocks breaking shrink away in the flames.
  for (const b of s.breaking) if (s.cells[b.c] === BREAKING) {
    const [x, y] = at(b.c), k = f2(Math.max(0, (b.until - t) / FLAME_MS));
    out += `<g transform="translate(${x + 5} ${y + 5}) scale(${k}) translate(-5 -5)">${tile(m.crate, 0, 0, T, m)}</g>`;
  }
  // Bombs swell and shrink, faster near the end.
  for (const b of s.bombs) {
    const age = 1 - Math.max(0, b.at - t) / FUSE_MS;
    out += bomb(f1(b.x * U), f1(b.y * U), f2(1 + .09 * Math.sin(age * age * 40 + age * 14)));
  }
  // Arms first, so the middle of a burst lies over them; they flare up and die down.
  for (const f of [...s.flames].sort((a, b) => b.d - a.d)) {
    const left = (f.until - t) / FLAME_MS, thin = f2(Math.max(.1, Math.min(1, (1 - left) * 8 + .3, left * 3)));
    out += flame(f, ...at(f.c), thin);
  }
  // Those further down stand in front.
  for (const [p, i] of s.p.map((p, i) => [p, i]).sort((a, b) => a[0].y - b[0].y)) {
    const x = f1(p.x * U), y = f1(p.y * U + 4);
    if (p.alive) {
      const walking = p.d >= 0 && t >= s.goAt, stride = walking ? (t % 320 < 160 ? 1 : -1) : 0;
      out += `<g transform="translate(${x} ${y})">${picker(colorOf(i), p.face, stride)}</g>`;
    } else if (t - p.deadAt < 700) {
      const k = (t - p.deadAt) / 700;
      out += `<g transform="translate(${x} ${f1(y - k * 6)}) scale(${f2(1 - k * .5)})" opacity="${f2(1 - k)}">${picker(colorOf(i), 1)}</g>`;
    }
  }
  // Sudden death: each block's shadow grows where it will land, and it drops in at the last moment.
  if (!s.overAt) for (let k = s.fallen; k < SPIRAL.length && fallAt(s, k) - t < SHADOW_MS; k++) {
    const [x, y] = at(SPIRAL[k]), left = (fallAt(s, k) - t) / SHADOW_MS, w = f1(T * (1 - left));
    out += `<rect x="${f1(x + (T - w) / 2)}" y="${f1(y + (T - w) / 2)}" width="${w}" height="${w}" rx="1" fill="${COLORS.shadow}"/>`;
    if (left < .25) out += tile("stone", x, f1(y - left * 100), T, m);
  }
  layer.innerHTML = out;
  drawHud(s);
}

function drawHud(s) {
  const mine = mySeats(), t = s.t;
  const who = s.p.map((p, i) => `<span class="bb-who${p.alive ? "" : " out"}${mine.includes(i) ? " me" : ""}">${headSvg(colorOf(i))}<b>${s.wins[i]}</b></span>`).join("");
  const pows = mine.map(i => `<span class="bb-pows">${POWER_KEYS.map(k => {
    const v = s.p[i][POWERS[k].stat];
    return `<span class="bb-pow${v ? "" : " none"}" title="${tr(POWERS[k].name)}">${picSvg(k)}${v}</span>`;
  }).join("")}</span>`).join("");
  const left = Math.max(0, Math.ceil((s.suddenAt - Math.max(t, s.goAt)) / 1000));
  const html = `${who}${pows}<span class="bb-time${left <= 10 ? " late" : ""}">${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}</span>`;
  if (html !== hudWas) hud.innerHTML = hudWas = html;
  // A word across the middle: the round starting, time running out, who took it.
  const msg = s.done ? "" : t < s.goAt ? tx("Round {n}", { n: s.round })
    : s.overAt ? (t < s.overAt - OVER_MS + 500 ? "" : s.won < 0 ? tx("Nobody takes it") : mine.length === 1 && s.won === mine[0] ? tx("You take the round") : tx("{name} takes the round", { name: G.players[s.won].name }))
    : t >= s.suddenAt && t < s.suddenAt + 1500 ? tx("Time's up!") : "";
  if (msgEl.textContent !== msg) msgEl.textContent = msg;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  controls: [
    { on: "move", name: msg("Walk"), do: (seat, v) => aim(seat, v.x, v.y) },
    { on: ["a", "x", "r2"], show: ["a"], name: msg("Lay a bomb"), do: (seat, on) => on && send(seat, true) },
  ],
  rumble: { blast: [.5, .3, 160], dead: [1, .6, 350], power: [0, .4, 80] },
};
