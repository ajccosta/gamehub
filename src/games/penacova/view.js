// Penacova's court. Every frame it runs the match on from the last state to the host's clock (the same
// simulation the rules use), with this device's own control changes mixed in as soon as they're made, so
// moving and swinging answer at once. The other player's come straight from their device too (ctx.live),
// usually before the host's state has them; they are still news of a moment ago, so what they move glides
// to its new place (src/smooth.js) instead of jumping.
//
// Controls are tables: PAD for the keyboard (one player alone takes every key, two share it), BUTTONS for
// touch screens. The key hints under the court are drawn from PAD as well.
import { W, RUN, KEYS, STATS, CHARACTERS, ROUNDS, charOf, bounds, side, fly, snap, stepTo, advance, lacks } from "./rules.js";
import { courtOf } from "./courts.js";
import { court, net, shuttle, shuttleSvg, figure, figureSvg, faceSvg } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { frames } from "../noisy.js";
import { el } from "../../utils.js";
import { Fade } from "../../smooth.js";
import { scope, who } from "../../i18n.js";

const { t: tx, tr, msg } = scope("penacova");

const NS = "http://www.w3.org/2000/svg", MAX_RUN = 4000;
const GLIDE = 160, FAR = 170;        // ms a thing takes to glide to its corrected place; further than FAR it just goes
const RECENT = 3;                    // control changes in a live message, should an earlier one be lost
const RESEND = 1000;                 // ms between asking again for changes the host has gone past without
const BOX = { x: -12, y: -318, w: W + 24, h: 350 };   // what always fits on the stage

const SOFT = KEYS.swing | KEYS.soft;
const PAD = [
  { a: KEYS.left, d: KEYS.right, w: KEYS.jump, s: KEYS.swing, " ": KEYS.swing, e: SOFT },
  { ArrowLeft: KEYS.left, ArrowRight: KEYS.right, ArrowUp: KEYS.jump, ArrowDown: KEYS.swing, Enter: SOFT },
];
const ALL = Object.assign({}, ...PAD);
// What the controls are called, and the keys shown for each, for one player and for each of two.
const HINTS = [
  { name: msg("move"), keys: [["A", "D", "←", "→"], ["A", "D"], ["←", "→"]] },
  { name: msg("jump"), keys: [["W", "↑"], ["W"], ["↑"]] },
  { name: msg("swing"), keys: [["␣", "S", "↓"], ["S", "␣"], ["↓"]] },
  { name: msg("soft shot"), keys: [["E", "⏎"], ["E"], ["⏎"]] },
];
const arrow = turn => `<svg viewBox="-12 -12 24 24" aria-hidden="true"><path transform="rotate(${turn})" d="M-4 -7L5 0L-4 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const BUTTONS = [
  { id: "soft", bits: SOFT, name: msg("soft shot"), text: true },
  { id: "jump", bits: KEYS.jump, name: msg("jump"), art: arrow(-90) },
  { id: "swing", bits: KEYS.swing, name: msg("swing"), art: shuttleSvg() },
];

let root, wrap, svg, back, layer, hud, msgEl, pickEl, keysEl, touch, ctx, G, raf = 0, courtId = null;
// sim: the match as last run, to run again from G when `stale`; pending: control changes G lacks, this
// device's and the other's; trail: where the shuttle was drawn lately.
let sim = null, stale = false, pending = [], glides = [], asked = 0, ctl = new Map(), lastId = 0, trail = [], stride = [0, 0];
const ears = frames(SOUNDS);

const mySeats = () => G ? ctx.mine.filter(i => G.p[i] && !G.robot[i] && !G.players[i].out) : [];
const setHtml = (e, html) => { if (e.dataset.html !== html) { e.dataset.html = html; e.innerHTML = html; } };
// What a seat is called: in a cup, the opponents go by their character's name.
const nameOf = (g, i) => g.cup && i !== g.cup.me ? charOf(g.c[i]).name : who(g.players[i].name);
const colorOf = i => G.players[i].color || ["#2f7de1", "#d9483b"][i];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function reset() { sim = null; stale = false; pending = []; glides = [0, 1, 2].map(() => new Fade(GLIDE)); trail = []; ears.reset(); ctl = new Map(); }

export const view = {
  latest: true,
  // The other player's latest control changes, [at, id, k] each, straight from their device.
  live(seat, data) {
    if (!G || G.phase === "pick" || !G.p[seat] || G.robot[seat] || !Array.isArray(data)) return;
    for (const c of data.slice(-RECENT)) {
      if (!Array.isArray(c)) continue;
      const [at, id, k] = c, a = { s: seat, id, at, k };
      if (!Number.isInteger(id) || !Number.isFinite(at) || !Number.isInteger(k) || Math.abs(at - ctx.now()) > MAX_RUN) continue;
      if (!lacks(G, a) || pending.some(b => b.s === seat && b.id === id)) continue;
      pending.push(a);
      stale = true;
    }
  },
  mount(stage, c) {
    ctx = c; G = null; courtId = null;
    reset();
    root = el("div", "pv");
    root.tabIndex = 0;
    wrap = el("div", "pv-wrap");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("pv-court");
    svg.setAttribute("viewBox", `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
    back = document.createElementNS(NS, "g");
    layer = document.createElementNS(NS, "g");
    svg.append(back, layer);
    hud = el("div", "pv-hud");
    msgEl = el("div", "pv-msg");
    pickEl = el("div", "pv-pick");
    wrap.append(svg, hud, msgEl, pickEl);
    keysEl = el("div", "pv-keys pad-swap");
    touch = el("div", "pv-touch");
    touch.innerHTML = `<div class="pv-run" role="group" aria-label="${tx("move")}"><i>${arrow(180)}</i><i>${arrow(0)}</i></div>
      <div class="pv-btns">${BUTTONS.map(b => `<button class="pv-${b.id}" data-b="${b.id}" aria-label="${tr(b.name)}">${b.text ? tr(b.name) : b.art}</button>`).join("")}</div>`;
    root.append(wrap, keysEl, touch);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    root.addEventListener("focusout", e => { if (!root.contains(e.relatedTarget)) letGo(); });
    pickEl.addEventListener("click", picked);
    slider(touch.querySelector(".pv-run"));
    for (const b of BUTTONS) hold(touch.querySelector(`[data-b=${b.id}]`), b.bits);
  },
  render(g, c) {
    ctx = c;
    if (G && g.seed !== G.seed) reset();   // another game
    if (G && G.phase === "pick" && g.phase !== "pick") { sim = null; trail = []; }
    G = g;
    if (g.court !== courtId) { courtId = g.court; back.innerHTML = court(courtOf(g.court)); wrap.style.background = courtOf(g.court).sky; }
    const mine = mySeats();
    // Control changes the host has now are no longer this device's to add. Another player's that the host
    // went past without are theirs to send again, as this device does with its own.
    pending = pending.filter(a => lacks(g, a) && (a.at >= g.t || mine.includes(a.s)));
    const missed = pending.filter(a => a.at < g.t), now = ctx.now();
    if (missed.length && Math.abs(now - asked) > RESEND) { asked = now; for (const { s, ...a } of missed) ctx.act({ t: "in", ...a }, s); }
    stale = true;
    touch.hidden = keysEl.hidden = !mine.length;
    drawPick(mine);
    drawKeys(mine);
    if (mine.length && document.activeElement !== root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Choosing a character -----------------------------------------------------------------------

const SHOWN = Object.keys(STATS), WORST = .8, BEST = 1.28;
function drawPick(mine) {
  const g = G;
  pickEl.hidden = g.phase !== "pick";
  if (pickEl.hidden) return;
  setHtml(pickEl, g.players.map((p, i) => {
    const c = charOf(g.c[i]), own = mine.includes(i) && !g.ok[i];
    if (g.cup && i !== g.cup.me) return `<section class="pv-card pv-cup"><h3>${tx("Cup")}</h3><ol>${ROUNDS.map(r => `<li>${tr(r)}</li>`).join("")}</ol></section>`;
    const stats = `<dl>${SHOWN.map(k => `<dt>${tr(STATS[k])}</dt><dd><i style="width:${Math.round((c[k] - WORST) / (BEST - WORST) * 100)}%"></i></dd>`).join("")}</dl>`;
    const state = g.ok[i] ? tx("Ready") : tx("Choosing…");
    return `<section class="pv-card${own ? " own" : ""}" style="--c:${colorOf(i)}"><h3>${esc(who(p.name))}</h3>
      <div class="pv-who">${figureSvg(c.id, colorOf(i))}<div><b>${c.name}</b><p>${tr(c.about)}</p></div></div>${stats}
      ${own ? `<div class="pv-faces">${CHARACTERS.map((o, n) => `<button data-c="${n}" data-seat="${i}" class="${n === g.c[i] ? "on" : ""}" aria-label="${o.name}" aria-pressed="${n === g.c[i]}">${faceSvg(o.id)}</button>`).join("")}</div>
      <button class="pv-go" data-go data-seat="${i}">${tx("Play as {name}", { name: c.name })}</button>` : `<p class="pv-state">${state}</p>`}</section>`;
  }).join(""));
}
function picked(e) {
  const b = e.target.closest("[data-seat]");
  if (!b) return;
  ctx.act("go" in b.dataset ? { t: "ready" } : { t: "pick", c: +b.dataset.c }, +b.dataset.seat);
  root.focus({ preventScroll: true });
}

// ---- Controls -----------------------------------------------------------------------------------

// What a seat on this device is holding: keys and touch buttons, and what was last sent.
function controls(seat) {
  if (!ctl.has(seat)) ctl.set(seat, { keys: new Map(), touch: new Map(), sent: null });
  return ctl.get(seat);
}
const padOf = (seat, mine) => mine.length < 2 ? ALL : PAD[mine.indexOf(seat)];

function key(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, down = e.type === "keydown", mine = mySeats();
  if (!G || G.done) return;
  for (const seat of mine) {
    const bits = padOf(seat, mine)[k];
    if (!bits) continue;
    if (e.target.closest("button") && (k === "Enter" || k === " ")) return;   // that presses the button
    e.preventDefault();
    if (G.phase === "pick") { if (down && !e.repeat) choose(seat, bits); return; }
    if (down) controls(seat).keys.set(k, bits); else controls(seat).keys.delete(k);
    change(seat);
    return;
  }
}
function choose(seat, bits) {
  if (G.ok[seat]) return;
  if (bits & KEYS.swing) { ctx.act({ t: "ready" }, seat); return; }
  const by = bits === KEYS.right ? 1 : bits === KEYS.left ? -1 : 0, n = CHARACTERS.length;
  if (by) ctx.act({ t: "pick", c: (G.c[seat] + by + n) % n }, seat);
}
function letGo() {
  for (const [seat, c] of ctl) { c.keys.clear(); if (mySeats().includes(seat)) change(seat); }
}

// Sends the seat's controls when what the rules see of them differs. Of left and right, the last one
// pressed counts.
function change(seat) {
  if (seat === undefined || !G || G.done || G.phase === "pick") return;
  const c = controls(seat);
  let k = 0;
  for (const bits of [...c.keys.values(), ...c.touch.values()]) {
    if (bits === KEYS.left) k &= ~KEYS.right;
    if (bits === KEYS.right) k &= ~KEYS.left;
    k |= bits;
  }
  if (c.sent === k || (c.sent === null && !k)) return;
  c.sent = k;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now), G.last[seat] + 1);
  const a = { t: "in", at: snap(now), id: lastId, k };
  pending.push({ s: seat, id: a.id, at: a.at, k });
  stale = true;
  c.recent = [...(c.recent || []), [a.at, a.id, k]].slice(-RECENT);
  if (ctx.live) ctx.live(c.recent, seat);
  ctx.act(a, seat);
}
function touched(name, bits, seat = mySeats()[0]) {
  if (seat === undefined) return;
  const c = controls(seat);
  if (bits) c.touch.set(name, bits); else c.touch.delete(name);
  change(seat);
}

// The two run buttons are one pad: a thumb slides from one to the other without lifting.
function slider(box) {
  let id = null;
  const [l, r] = box.children;
  const set = way => { l.classList.toggle("on", way < 0); r.classList.toggle("on", way > 0); touched("run", way < 0 ? KEYS.left : way > 0 ? KEYS.right : 0); };
  const move = e => { if (e.pointerId !== id) return; const b = box.getBoundingClientRect(); set(e.clientX < b.left + b.width / 2 ? -1 : 1); };
  const end = e => { if (e.pointerId === id) { id = null; set(0); } };
  box.addEventListener("pointerdown", e => { e.preventDefault(); id = e.pointerId; box.setPointerCapture(id); move(e); });
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}
function hold(btn, bits) {
  const set = on => { btn.classList.toggle("on", on); touched(btn.dataset.b, on ? bits : 0); };
  btn.addEventListener("pointerdown", e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); set(true); });
  for (const n of ["pointerup", "pointercancel"]) btn.addEventListener(n, () => set(false));
}

function drawKeys(mine) {
  const row = n => HINTS.map(h => `<span>${h.keys[n].map(k => `<kbd>${k === "␣" ? tx("space") : k}</kbd>`).join("")} ${tr(h.name)}</span>`).join("");
  setHtml(keysEl, mine.length > 1 ? mine.map((i, n) => `<div style="--c:${colorOf(i)}">${row(n + 1)}</div>`).join("") : `<div>${row(0)}</div>`);
}

// ---- Drawing ------------------------------------------------------------------------------------

const f1 = v => Math.round(v * 10) / 10;

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  raf = requestAnimationFrame(frame);
  if (G.phase === "pick") { layer.innerHTML = net(); setHtml(hud, ""); msgEl.textContent = ""; return; }
  const now = ctx.now(), to = Math.max(G.t, Math.min(snap(now), G.t + MAX_RUN));
  if (sim) stepTo(sim, to);
  if (!sim || stale || to < sim.t) {
    const was = sim && things(sim);
    sim = advance(G, to, pending);
    stale = false;
    if (was) glide(was, things(sim), now);
  }
  draw(sim, now);
}

// The players and the shuttle, whose corrections glide.
const things = s => [...s.p, s.b];
function glide(was, is, now) {
  is.forEach((b, i) => {
    const dx = was[i].x - b.x, dy = was[i].y - b.y;
    if (!dx && !dy) return;
    if (dx * dx + dy * dy > FAR * FAR) { glides[i].clear(); return; }
    glides[i].jump(dx, dy, now);
  });
}

function draw(s, now) {
  // The match moves in steps of 20 ms: draw everything the rest of the way to this moment.
  const more = s.done ? 0 : Math.max(0, Math.min(20, now - s.t)), t = s.t + more, c = courtOf(s.court);
  const who2 = s.p.map((p, i) => {
    const o = glides[i].at(now), [lo, hi] = bounds(i), y = p.y > 0 ? Math.max(0, p.y + p.vy * more / 1000) : 0;
    return { x: Math.max(lo, Math.min(hi, p.x + p.go * RUN * charOf(s.c[i]).speed * more / 1000)) + o.x, y: Math.max(0, y + o.y) };
  });
  const b = { ...s.b }, inHand = s.phase === "ready" || s.phase === "serve";
  if (inHand) { const p = who2[s.server]; b.x = p.x + side(s.server) * 24; b.y = p.y + 50; }
  else {
    if (b.y > 0 || b.vy) for (let k = 0; k < Math.floor(more / 5); k++) fly(b, c, s.wind);
    const o = glides[2].at(now);
    b.x += o.x; b.y = Math.max(0, b.y + o.y);
  }
  const shake = s.fx.filter(e => e.k === "net" || e.k === "cord").reduce((v, e) => v + Math.sin((t - e.at) / 28) * 7 * Math.max(0, 1 - (t - e.at) / 500), 0);
  let out = net(s.wind, shake);
  // Shadows on the floor: the shuttle's tells where it is above.
  out += who2.map(p => `<ellipse cx="${f1(p.x)}" cy="4" rx="${f1(Math.max(9, 21 - p.y * .07))}" ry="3.6" class="pv-shade"/>`).join("");
  if (!inHand) out += `<ellipse cx="${f1(b.x)}" cy="4" rx="${f1(Math.max(4, 9 - b.y * .012))}" ry="2.6" class="pv-shade"/>`;
  who2.forEach((p, i) => { out += `<g transform="translate(${f1(p.x)} ${f1(-p.y)}) scale(${side(i)} 1)">${figure(charOf(s.c[i]).id, pose(s, i, p, t))}</g>`; });
  out += flight(b, inHand, t) + marks(s, t);
  // Too high to see: a pointer at the top, right below it.
  const scale = Math.min(svg.clientWidth / BOX.w, svg.clientHeight / BOX.h) || 1, top = svg.clientHeight / scale - (BOX.y + BOX.h) - 44;
  const angle = inHand ? 90 : Math.atan2(-b.vy, b.vx) * 180 / Math.PI;
  if (b.y > top) out += `<g transform="translate(${f1(b.x)} ${f1(-top)})"><path d="M-9 4L0 -9L9 4z" class="pv-up"/><text y="22" class="pv-high">${Math.round((b.y - top) / 50 * 10) / 10 > .1 ? Math.round((b.y - top) / 5) / 10 + " m" : ""}</text></g>`;
  else out += shuttle(b.x, -b.y, b.y === 0 ? (angle > 90 || angle < -90 ? 180 : 0) : angle, 1.15);
  layer.innerHTML = out;
  drawHud(s, t);
  ears.hear(ctx, s);
}

function pose(s, i, p, t) {
  const c = charOf(s.c[i]), w = s.p[i].sw, go = s.p[i].go;
  stride[i] = go ? t / 62 : 0;
  return { color: colorOf(i), run: go ? Math.sin(stride[i] * c.speed) : null, air: p.y > 3, kind: w && w.kind, ms: w ? (t - w.at) * c.swing : 0, reach: c.reach, holds: i === s.server && (s.phase === "ready" || s.phase === "serve") };
}

// The shuttle's trail, longer and thicker the faster it flies.
function flight(b, inHand, t) {
  if (inHand || (trail.length && (t < trail[trail.length - 1].t || Math.abs(trail[trail.length - 1].x - b.x) > 120))) trail = [];
  if (inHand) return "";
  trail.push({ x: b.x, y: b.y, t });
  while (t - trail[0].t > 130) trail.shift();
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy), k = Math.min(1, Math.max(0, (v - 450) / 900));
  if (k <= 0 || trail.length < 2) return "";
  return `<polyline points="${trail.map(p => f1(p.x) + "," + f1(-p.y)).join(" ")}" class="pv-trail" stroke-width="${f1(2 + 5 * k)}" opacity="${f1(.25 + .5 * k)}"/>`;
}

// A flash where the racket met the shuttle, bigger for a smash.
function marks(s, t) {
  let out = "";
  for (const e of s.fx) {
    const k = (t - e.at) / 220;
    if (k < 0 || k > 1 || (e.k !== "hit" && e.k !== "smash")) continue;
    const r = (e.k === "smash" ? 34 : 18) * (.4 + .6 * k);
    out += `<g transform="translate(${f1(e.x)} ${f1(-e.y)})" opacity="${f1(1 - k)}" class="pv-hit${e.k === "smash" ? " pv-smash" : ""}">${[0, 45, 90, 135].map(a => `<path transform="rotate(${a})" d="M${f1(-r)} 0H${f1(-r * .5)}M${f1(r * .5)} 0H${f1(r)}"/>`).join("")}</g>`;
  }
  return out;
}

function drawHud(s, t) {
  const plate = i => `<div class="pv-plate" style="--c:${colorOf(i)}"><b>${s.score[i]}</b><span>${esc(nameOf(s, i))}${s.cup && i !== s.cup.me ? "" : `<small>${charOf(s.c[i]).name}</small>`}</span>${s.server === i && s.phase !== "next" ? shuttleSvg() : ""}</div>`;
  setHtml(hud, plate(0) + (s.cup ? `<em>${tr(ROUNDS[s.cup.round])}</em>` : "") + plate(1));
  const mine = mySeats(), last = s.score.findIndex(n => n === s.points - 1);
  let text = "";
  if (s.done) text = "";
  else if (s.phase === "ready") text = s.cup ? tr(ROUNDS[s.cup.round]) : tx("Get ready");
  else if (s.phase === "point") text = tx("Point: {name}", { name: nameOf(s, s.server) });
  else if (s.phase === "next") text = tx("Through to the {round}!", { round: tr(ROUNDS[s.cup.round + 1]).toLowerCase() });
  else if (s.phase === "serve") text = s.score[s.server] === s.points - 1 && last >= 0 ? tx("Match point") : mine.includes(s.server) ? tx("Your serve: swing") : "";
  if (msgEl.textContent !== text) msgEl.textContent = text;
  msgEl.classList.toggle("small", s.phase === "serve");
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  when: g => g.phase !== "pick",      // the players are chosen like any buttons
  controls: [
    { on: "move", name: msg("Run"), do: (seat, v) => touched("run", v.x < -.35 ? KEYS.left : v.x > .35 ? KEYS.right : 0, seat) },
    ...[["a", KEYS.jump, msg("Jump")], [["x", "r2"], KEYS.swing, msg("Swing")], ["b", SOFT, msg("Soft shot")]]
      .map(([on, bits, name]) => ({ on, name, show: [].concat(on).slice(0, 1), do: (seat, down) => touched("pad" + bits, down ? bits : 0, seat) })),
  ],
  rumble: { hit: [.1, .4, 60], smash: [.7, .6, 140], point: [.5, .5, 260] },
};
