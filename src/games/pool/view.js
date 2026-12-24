// Pool's table. Each new state's last shot is replayed with the same physics the rules ran, so every
// device sees the balls roll the same way and stop where the host's state says.
//
// Aiming and striking are two things, so neither disturbs the other. Drag anywhere on the table and the
// cue swings round the white with your finger (a tap points it there); the wheel, the mouse's wheel and
// the arrow keys turn it by a hair. Then pull the cue back, in the power bar or by the cue itself, and
// let go. The small white ball opens a big one to choose where the tip hits it, and with ball in hand
// you drag the white. Where a shot must name its pocket, a tap on the pocket does. The table lies along a wide stage and stands up, head end nearest, on a tall one.
import { start, step, firstBall, toCushion, geometry, DT } from "./physics.js";
import { tableOf, canPlace, onBalls, targetOf, mustCall, sideOf, membersOf, tray, clock, STRIKE_MS, RATE } from "./rules.js";
import { table, paint, shine, ball, stick, UPRIGHT } from "./art.js";
import { power, wheel, tip, onDrag, svgEl, clamp, LEAST } from "./controls.js";
import { SOUNDS, loudness } from "./sounds.js";
import { ready, play } from "../../sound.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t, tr } = scope("pool");

const SEND_MS = 60;           // between two looks at my aim for the others
const WIND_MS = 450;          // the cue drawn back, for a shot nobody saw being aimed
const FOLLOW_MS = 260;        // the cue going through and away
const FALL_MS = 220;          // a ball dropping into a pocket
const WAIT_MS = 3000;         // for the host to answer a shot before I may try again
const LOW_MS = 5000;          // the clock turns red
const KNOCKS = 6;             // sounds a frame at most, the loudest ones
const PULL = .28;             // of the table's length: a full pull on the cue itself
const GUIDE = 34;             // cm: the longest line for where a ball goes next
const TILTED = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];   // upright, on a table standing up

let root, svg, layer, shadows, ballsEl, guideEl, cueEl, traysEl, powerBar, spinBtn, spinDot, spinPad, padEl, msgEl, timer = 0, raf = 0;
let ctx, G, T, variant, tall, nodes = new Map(), anim = null;
let hinted = null;             // {a, n}: a shot the review suggests, for the table after shot n
let lastAim = null;           // {n}: the shot last lined up in front of everyone here
// What I'm lining up, and what another shooter is (remote).
let aim, pull, side, spin, called, cueAt, auto, remote, waiting, drag, sent = 0, sending = 0;

const me = () => G && !G.done && ctx.mine.includes(G.turn) && !G.players[G.turn].computer;
const myShot = () => me() && !anim && !waiting;
const white = () => cueAt || G.balls.find(b => b.id === 0);
const calling = () => me() && mustCall(G);
const nth = g => g.last ? g.last.n : 0;
const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
const unit = (x, y) => { const d = Math.hypot(x, y); return d > 1e-6 ? { dx: x / d, dy: y / d } : null; };

export const view = {
  mount(stage, c) {
    ctx = c; G = null; anim = null; hinted = null; variant = null; nodes = new Map(); drag = null;
    if (!c.quiet) ready();
    root = el("div", "pl");
    svg = svgEl(null, "svg", "pl-table");
    svg.tabIndex = 0;
    layer = svgEl(svg, "g");
    traysEl = el("div", "pl-trays");
    msgEl = el("div", "pl-msg ui-scale");
    powerBar = power(t("Power: pull the cue down and let go"), {
      start: () => myShot(), pull: v => { pull = v; aimed(); }, release: ok => ok ? strike() : relax(),
    });
    const fine = wheel(t("Fine aim"), { start: () => myShot(), turn, end() {} });
    spinBtn = el("button", "pl-spin");
    spinBtn.title = t("Where the cue hits the white");
    padEl = el("div", "pl-pad");
    const sideEl = el("div", "pl-sidebar");
    sideEl.append(spinBtn, fine.el);
    root.append(traysEl, powerBar.el, svg, sideEl, msgEl, padEl);
    stage.append(root);

    spinBtn.addEventListener("click", () => { if (myShot()) { padEl.classList.toggle("open"); draw(); } });
    padEl.addEventListener("click", e => { if (e.target === padEl) padEl.classList.remove("open"); });
    onDrag(svg, layerFrame, { start: down, move, end: up });
    svg.addEventListener("wheel", e => { if (!myShot()) return; e.preventDefault(); turn(clamp(e.deltaY, -40, 40) * .01); }, { passive: false });
    svg.addEventListener("keydown", key);
    new ResizeObserver(orient).observe(root);
    clearInterval(timer);
    const mine = root;
    timer = setInterval(() => mine.isConnected && mine === root ? tickClock() : mine === root && clearInterval(timer), 250);
  },

  render(g, c) {
    ctx = c;
    const prev = G, fresh = !prev || variant !== g.variant;
    G = g;
    if (fresh) build();
    if (fresh || nth(prev) !== nth(g)) {
      reset();
      const { last } = g;
      if (!fresh && last && last.shot && nth(prev) === last.n - 1) replay(prev, last);
      else { anim = null; settle(g.balls); }
    }
    root.classList.toggle("watch", !g.players.some((p, i) => ctx.mine.includes(i) && !p.computer));
    orient();
    trays();
    draw();
  },
  busy: () => !!anim,
  hint(a, g) { hinted = a && a.t === "shot" ? { a, n: nth(g) } : null; draw(); },
  live(seat, data) {
    if (!G || seat !== G.turn || ctx.mine.includes(seat) || !data || ![data.dx, data.dy, data.power, data.side, data.spin].every(Number.isFinite)) return;
    const a = unit(data.dx, data.dy), at = data.at;
    if (!a) return;
    remote = { ...a, power: clamp(data.power, 0, 1), side: clamp(data.side, -1, 1), spin: clamp(data.spin, -1, 1), at: at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : null, call: data.call };
    draw();
  },
};
const layerFrame = { getScreenCTM: () => layer.getScreenCTM() };

// ---- The table and its balls ------------------------------------------------------------------------

function build() {
  variant = G.variant; T = tableOf(G); nodes = new Map(); tall = undefined;
  layer.innerHTML = table(T, variant);
  shadows = svgEl(layer, "g");
  ballsEl = svgEl(layer, "g");
  guideEl = svgEl(layer, "g", "pl-guide");
  cueEl = svgEl(layer, "g", "pl-stick");
  cueEl.innerHTML = stick(T.L * .56, T.R * 1.05);
  spinPad = tip(t("Where the cue hits the white"), variant, { set(x, y) { if (myShot()) { side = x; spin = y; aimed(); } }, end() {} });
  padEl.replaceChildren(spinPad.el);
  spinDot = tip("", variant);
  spinBtn.replaceChildren(spinDot.el);
  lastAim = null;
  padEl.classList.remove("open");
}

// Forgets the last shot's aim; the next one starts pointed at the nearest ball to go for.
function reset() {
  aim = null; pull = 0; side = 0; spin = 0; called = null; auto = true; remote = null; waiting = null; drag = null;
  cueAt = G.inHand ? placeFor(G) : null;
  padEl.classList.remove("open");
}

const upright = () => tall ? TILTED : UPRIGHT;
function node(id) {
  let n = nodes.get(id);
  if (!n) {
    n = { shadow: svgEl(shadows, "circle", "pl-shadow"), el: svgEl(ballsEl, "g"), m: upright() };
    n.shadow.setAttribute("r", T.R);
    n.paint = svgEl(n.el, "g"); n.shine = svgEl(n.el, "g");
    n.shine.innerHTML = shine(T.R);
    nodes.set(id, n);
    dress(n, id);
  }
  return n;
}
function dress(n, id) {
  n.paint.innerHTML = paint(variant, id, T.R, n.m);
  n.shine.setAttribute("transform", tall ? "rotate(90)" : "");
}
function put(n, x, y, k = 1) {
  n.x = x; n.y = y;
  n.el.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})${k < 1 ? ` scale(${k.toFixed(2)})` : ""}`);
  // The light comes from the top left of the screen, whichever way the table lies.
  const s = T.R * .28;
  n.shadow.setAttribute("cx", (tall ? x - s : x + s * .7).toFixed(2));
  n.shadow.setAttribute("cy", (tall ? y + s * .7 : y + s).toFixed(2));
  n.shadow.setAttribute("opacity", k < 1 ? 0 : 1);
}
const drop = id => { const n = nodes.get(id); if (n) { n.el.remove(); n.shadow.remove(); nodes.delete(id); } };

// Every ball where `balls` says, and no others.
function settle(balls) {
  for (const id of [...nodes.keys()]) if (!balls.some(b => b.id === id)) drop(id);
  for (const b of balls) put(node(b.id), b.x, b.y);
}

// Turns a ball by its spin over `ms` (Rodrigues' formula, on each of its three axes).
function roll(m, b, ms) {
  const k = ms / T.R, wx = b.X * k, wy = b.Y * k, wz = b.Z * k, a = Math.hypot(wx, wy, wz);
  if (a < 1e-5) return m;
  const x = wx / a, y = wy / a, z = wz / a, c = Math.cos(a), s = Math.sin(a);
  return m.map(([p, q, r]) => {
    const d = (x * p + y * q + z * r) * (1 - c);
    return [p * c + (y * r - z * q) * s + x * d, q * c + (z * p - x * r) * s + y * d, r * c + (x * q - y * p) * s + z * d];
  });
}

// Lying on a wide stage, standing with the head end down on a tall one.
function orient() {
  if (!G || !root || !root.clientWidth) return;
  const stands = root.clientWidth < root.clientHeight, r = T.rail + 1;
  if (stands === tall) return;
  tall = stands;
  layer.setAttribute("transform", tall ? `matrix(0 -1 1 0 0 ${T.L})` : "");
  const [w, h] = tall ? [T.W, T.L] : [T.L, T.W];
  svg.setAttribute("viewBox", `${-r} ${-r} ${w + 2 * r} ${h + 2 * r}`);
  root.style.setProperty("--ratio", (w + 2 * r) / (h + 2 * r));
  root.classList.toggle("tall", tall);
  for (const [id, n] of nodes) { n.m = upright(); dress(n, id); put(n, n.x, n.y); }
}

// ---- Playing a shot ---------------------------------------------------------------------------------

function replay(prev, last) {
  settle(last.before);
  // Nobody saw a computer (or a player just arrived) line it up: show the cue being drawn back.
  const seen = lastAim && lastAim.n === last.n - 1;
  anim = { sim: start(T, last.before, last.shot, []), prev, shot: last.shot, call: last.call, from: last.before.find(b => b.id === 0),
    t0: performance.now() + (seen ? 0 : WIND_MS), struck: false, heard: 0, fell: 0, falling: [] };
  if (!raf) raf = requestAnimationFrame(frame);
}

function frame() {
  raf = 0;
  if (!anim || !root.isConnected) return;
  const now = performance.now(), { sim } = anim, since = now - anim.t0 - STRIKE_MS, want = since * RATE;
  swing(now - anim.t0);
  if (since >= 0) {
    if (!anim.struck) { anim.struck = true; sound("cue", anim.shot.power); }
    const turned = new Map(sim.balls.map(b => [b.id, node(b.id).m]));
    while (sim.moving && sim.steps * DT < want) {
      step(sim);
      for (const b of sim.balls) if (b.X || b.Y || b.Z) turned.set(b.id, roll(turned.get(b.id), b, DT));
    }
    const lead = sim.moving ? want - sim.steps * DT : 0;
    for (const b of sim.balls) {
      const n = node(b.id), m = turned.get(b.id), x = b.x + b.vx * lead, y = b.y + b.vy * lead;
      if (m !== n.m) { n.m = m; n.paint.innerHTML = paint(variant, b.id, T.R, m); }
      if (x !== n.x || y !== n.y) put(n, x, y);
    }
    fall(now);
    knocks();
  }
  if (!sim.moving && !anim.falling.length && since > FOLLOW_MS) {
    anim = null;
    settle(G.balls);
    trays(); draw();
    ctx.redraw();
    return;
  }
  raf = requestAnimationFrame(frame);
}

// Potted balls slip to the middle of the pocket and down.
function fall(now) {
  const { sim, falling } = anim;
  for (; anim.fell < sim.potted.length; anim.fell++) {
    const { id, pocket } = sim.potted[anim.fell], n = node(id);
    falling.push({ id, n, x: n.x, y: n.y, to: geometry(T).pockets[pocket], t0: now });
    trays();
  }
  anim.falling = falling.filter(f => {
    const k = (now - f.t0) / FALL_MS;
    if (k >= 1) { drop(f.id); return false; }
    const e = k * (2 - k);
    put(f.n, f.x + (f.to.x - f.x) * e, f.y + (f.to.y - f.y) * e, 1 - .45 * k);
    f.n.el.setAttribute("opacity", (1 - k * k).toFixed(2));
    return true;
  });
}

function sound(name, k) { if (!ctx.quiet) play(SOUNDS[name], k); }
function knocks() {
  const { hits } = anim.sim, news = hits.slice(anim.heard);
  anim.heard = hits.length;
  news.sort((a, b) => b.v - a.v).slice(0, KNOCKS).forEach(h => { const k = loudness(h.v); if (k > .04) sound(h.type, k); });
}

// The cue `ms` into the shot: drawn back (when nobody saw that), thrust, then through and away.
function swing(ms) {
  const { shot, from } = anim, back = shot.power;
  if (ms < 0) return cue(from, shot, back * Math.min(1, 1.15 * (1 + ms / WIND_MS)), 1);
  const k = Math.min(1, ms / STRIKE_MS);
  if (k < 1) return cue(from, shot, back * (1 - k * k), 1);
  const f = (ms - STRIKE_MS) / FOLLOW_MS;
  if (f < 1) cue(from, shot, -.06 * Math.sqrt(f) * shot.power, 1 - f);
  else cueEl.style.display = "none";
}
function cue(w, a, back, opacity) {
  const deg = Math.atan2(a.dy, a.dx) * 180 / Math.PI;
  cueEl.style.display = "";
  cueEl.setAttribute("opacity", opacity.toFixed(2));
  cueEl.setAttribute("transform", `translate(${w.x.toFixed(2)} ${w.y.toFixed(2)}) rotate(${deg.toFixed(3)}) translate(${(-T.R * 1.35 - back * T.L * .16).toFixed(2)} 0)`);
}

// ---- Lining up --------------------------------------------------------------------------------------

// Where the white starts when it is in hand: where it lies, else the first free place in its zone.
function placeFor(g) {
  const c = g.balls.find(b => b.id === 0);
  if (c && canPlace(g, c.x, c.y)) return { x: c.x, y: c.y };
  const { L, W, R } = tableOf(g);
  for (let dx = 0; dx < L; dx += R) for (const x of [L / 5 - dx, L / 5 + dx]) for (const y of [W / 2, W / 2 + 10, W / 2 - 10])
    if (canPlace(g, x, y)) return { x, y };
  return { x: L / 5, y: W / 2 };
}

// At the nearest ball on that the white can see, else the nearest one.
function firstAim() {
  const w = white(), on = onBalls(G, G.turn), others = G.balls.filter(b => b.id !== 0);
  if (!w) return { dx: 1, dy: 0 };
  const list = others.filter(b => on.includes(b.id)).map(b => ({ b, d: Math.hypot(b.x - w.x, b.y - w.y) })).sort((a, b) => a.d - b.d);
  const a = ({ b }) => unit(b.x - w.x, b.y - w.y), seen = list.find(o => { const u = a(o), h = u && firstBall(T, others, w.x, w.y, u.dx, u.dy); return h && h.id === o.b.id; });
  return list.length && a(seen || list[0]) || { dx: 1, dy: 0 };
}

function turn(deg) {
  if (!aim) return;
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  aim = unit(aim.dx * c - aim.dy * s, aim.dx * s + aim.dy * c);
  auto = false;
  aimed();
}
function aimed() { tell(); draw(); }

const TAP = 1.6, NEAR = 3.2, CALL = 5;     // in balls: a finger that hasn't moved, one on the white or the cue, and on a pocket
function down(p) {
  if (!myShot()) return false;
  svg.focus({ preventScroll: true });
  const w = white(), x = p.x - w.x, y = p.y - w.y, d = Math.hypot(x, y);
  const along = -(x * aim.dx + y * aim.dy), off = Math.abs(x * aim.dy - y * aim.dx);
  if (G.inHand && d < T.R * NEAR) drag = { how: "place", x: w.x - p.x, y: w.y - p.y };
  // A finger on the cue might mean to pull it or to swing it: its first movement tells.
  else drag = { how: along > 0 && along < T.L * .6 && off < T.R * 2 ? "cue?" : "turn", last: p, moved: false };
  draw();
}
function move(p, from) {
  if (!drag || !myShot()) return;
  if (drag.how === "place") return place(p.x + drag.x, p.y + drag.y);
  const w = white(), mx = p.x - from.x, my = p.y - from.y;
  if (!drag.moved) {
    if (Math.hypot(mx, my) < T.R * TAP / 2) return;
    drag.moved = true; drag.last = from;
    if (drag.how === "cue?") drag.how = -(mx * aim.dx + my * aim.dy) > Math.abs(mx * aim.dy - my * aim.dx) ? "pull" : "turn";
  }
  if (drag.how === "pull") { pull = clamp(-(mx * aim.dx + my * aim.dy) / (T.L * PULL), 0, 1); return aimed(); }
  const a = unit(drag.last.x - w.x, drag.last.y - w.y), b = unit(p.x - w.x, p.y - w.y);
  drag.last = p;
  if (a && b) turn(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy) * 180 / Math.PI);
}
function up(p) {
  const was = drag;
  drag = null;
  if (!was || !myShot()) return;
  if (was.how === "pull") return p ? strike() : relax();
  const k = p && !was.moved && calling() ? pocketAt(p) : -1;
  if (k >= 0) called = k;
  else if (p && was.how !== "place" && !was.moved) {
    const w = white(), a = unit(p.x - w.x, p.y - w.y);
    if (a) { aim = a; auto = false; }
  }
  aimed();
}

const pocketAt = p => geometry(T).pockets.findIndex(o => Math.hypot(o.x - p.x, o.y - p.y) < T.R * CALL);

// The white to (x, y), or as far toward it as it may go.
function place(x, y) {
  const to = { x: clamp(x, T.R, T.L - T.R), y: clamp(y, T.R, T.W - T.R) }, w = cueAt;
  if (G.inHand === "kitchen") to.x = Math.min(to.x, T.L / 4);
  for (let k = 1; k > 0; k -= .05) {
    const p = { x: w.x + (to.x - w.x) * k, y: w.y + (to.y - w.y) * k };
    if (canPlace(G, p.x, p.y)) { cueAt = p; break; }
  }
  if (auto) aim = firstAim();
  aimed();
}

const KEYS = { ArrowLeft: e => turn(e.shiftKey ? -.05 : -.5), ArrowRight: e => turn(e.shiftKey ? .05 : .5),
  ArrowUp: () => { pull = clamp(pull + .05, 0, 1); aimed(); }, ArrowDown: () => { pull = clamp(pull - .05, 0, 1); aimed(); },
  c: () => { if (calling()) { called = ((called ?? -1) + 1) % 6; aimed(); } },
  Enter: () => strike(), Escape: () => relax() };
function key(e) {
  if (!KEYS[e.key] || !myShot()) return;
  e.preventDefault(); e.stopPropagation();
  KEYS[e.key](e);
}

function relax() { pull = 0; aimed(); }
function strike() {
  if (!myShot() || pull < LEAST || calling() && called === null) return relax();
  const a = { t: "shot", dx: round(aim.dx, 6), dy: round(aim.dy, 6), power: round(pull, 3), spin, side };
  if (G.inHand) a.at = { x: round(cueAt.x, 3), y: round(cueAt.y, 3) };
  if (calling()) a.call = called;
  // Rounding may push the white a hair into a ball: then the exact place will do.
  if (a.at && !canPlace(G, a.at.x, a.at.y)) a.at = { ...cueAt };
  const w = waiting = {};
  setTimeout(() => { if (waiting === w) { waiting = null; relax(); } }, WAIT_MS);
  padEl.classList.remove("open");
  draw();
  ctx.act(a);
}

// My aim to the others, now or as soon as it's time again.
function tell() {
  if (sending) return;
  sending = setTimeout(() => {
    sending = 0; sent = performance.now();
    if (!aim || !myShot()) return;
    ctx.live({ dx: round(aim.dx, 5), dy: round(aim.dy, 5), power: round(pull, 2), side, spin, ...(calling() && { call: called }), at: cueAt && { x: round(cueAt.x, 1), y: round(cueAt.y, 1) } });
  }, Math.max(0, sent + SEND_MS - performance.now()));
}

// ---- Drawing what's lined up ------------------------------------------------------------------------

function draw() {
  if (!G || !layer) return;
  const mine = me() && !anim;
  root.classList.toggle("off", !mine || !!waiting);
  root.classList.toggle("aiming", mine && !waiting);
  msgEl.textContent = anim ? "" : message();
  if (mine && !aim) aim = firstAim();
  const idea = !mine && !anim && hinted && hinted.n === nth(G) ? hinted.a : null;
  const a = mine ? { ...aim, power: pull, side, spin, call: called } : anim ? null : idea || remote, w = !anim && (!mine && a && a.at || white());
  powerBar.set(a ? a.power : 0);
  spinDot.set(a ? a.side : 0, a ? a.spin : 0);
  spinPad.set(side, spin);
  if (anim) { guideEl.innerHTML = rings(anim.call, false); return; }
  if (G.inHand && w) put(node(0), w.x, w.y);
  if (!a || !w || G.done) { guideEl.innerHTML = ""; cueEl.style.display = "none"; return; }
  lastAim = { n: nth(G) };
  guideEl.innerHTML = (G.inHand ? `<circle cx="${w.x}" cy="${w.y}" r="${T.R * 1.7}" class="pl-hand"/>` : "") + (mustCall(G) ? rings(a.call, mine) : "") + guide(w, a, !!idea);
  cue(w, a, a.power, 1);
}

// Where the white goes until it first touches something. On a ball: a ghost of the white there, which
// way that ball leaves (the fuller the hit, the longer; `far`: all the way) and which way a stunned white does.
// The aim assist setting stops short of that: no lines past the first touch, or none at all. A shot the
// review suggests (`far`) is always drawn whole.
function guide(w, a, far) {
  const assist = far ? "full" : G.aim || "full";
  if (assist === "off") return "";
  const R = T.R, others = G.balls.filter(b => b.id !== 0), hit = firstBall(T, others, w.x, w.y, a.dx, a.dy);
  const len = hit ? hit.t : toCushion(T, w.x, w.y, a.dx, a.dy), gx = w.x + a.dx * len, gy = w.y + a.dy * len;
  const line = (x, y, ux, uy, from, to) => to > from ? `<path d="M${f(x + ux * from)} ${f(y + uy * from)}L${f(x + ux * to)} ${f(y + uy * to)}"/>` : "";
  let s = line(w.x, w.y, a.dx, a.dy, R, len - R) + `<circle cx="${f(gx)}" cy="${f(gy)}" r="${f(R * .94)}"/>`;
  if (!hit) return s;
  const b = others.find(o => o.id === hit.id), nx = (b.x - gx) / (2 * R), ny = (b.y - gy) / (2 * R), full = nx * a.dx + ny * a.dy;
  // The wrong ball: a cross, and no help.
  if (!onBalls(G, G.turn).includes(hit.id)) { const c = R * .55; return s + `<path class="bad" d="M${f(gx - c)} ${f(gy - c)}l${2 * c} ${2 * c}m0 ${-2 * c}l${-2 * c} ${2 * c}"/>`; }
  if (assist === "first") return s;
  s += line(b.x, b.y, nx, ny, R, far ? toCushion(T, b.x, b.y, nx, ny) : R + GUIDE * full);
  const u = unit(a.dx - nx * full, a.dy - ny * full);
  return u ? s + line(gx, gy, u.dx, u.dy, R, R + GUIDE * Math.hypot(a.dx - nx * full, a.dy - ny * full)) : s;
}
const f = v => v.toFixed(2);
// A ring round the pocket called; while `asking` for one, a faint ring round each of them.
const rings = (call, asking) => geometry(T).pockets.map((p, k) => k === call || asking && call == null
  ? `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(T.R * 2.3)}" class="pl-call${k === call ? " on" : ""}"/>` : "").join("");

// ---- Round the table --------------------------------------------------------------------------------

// Each side's balls by its name; a team's has its players too, whoever shoots next first. While a shot plays, as it was before, less what has dropped so far.
function trays() {
  const g = anim ? { ...anim.prev, balls: anim.prev.balls.filter(b => !anim.sim.potted.some(p => p.id === b.id)) } : G;
  const at = sideOf(G, G.turn), sides = [0, 1].map(k => {
    if (!G.sides) return { p: G.players[k], name: who(G.players[k].name) };
    const list = membersOf(G, k), next = Math.max(0, list.indexOf(k === at ? G.turn : G.up[k])), queue = [...list.slice(next), ...list.slice(0, next)];
    return { p: G.players[queue[0]] || {}, name: t("Team {n}", { n: k + 1 }), queue };
  });
  traysEl.classList.toggle("teams", !!G.sides);
  traysEl.innerHTML = sides.map((_, i) => `<div class="pl-tray${!G.done && i === at && !anim ? " on" : ""}"><b></b><span>${tray(g, i).map(b =>
    `<svg viewBox="-12 -12 24 24" class="${b.done ? "done" : ""}">${ball(variant, b.id, 11)}</svg>${b.n > 1 ? `<i>×${b.n}</i>` : ""}`).join("")}</span>${G.sides ? "<em></em>" : ""}<u><i></i></u></div>`).join("");
  sides.forEach(({ p, name, queue }, i) => {
    const e = traysEl.children[i];
    e.style.setProperty("--who", p.color || "var(--accent)");
    e.firstChild.textContent = name;
    if (queue) e.querySelector("em").replaceChildren(...queue.map(j => el("span", null, who(G.players[j].name))));
  });
  tickClock();
}
function tickClock() {
  if (!G) return;
  [...traysEl.children].forEach((e, i) => {
    const ms = anim || i !== sideOf(G, G.turn) ? null : clock(G, G.turn, ctx.now()), bar = e.lastChild;
    bar.classList.toggle("low", ms !== null && ms < LOW_MS);
    bar.firstChild.style.width = ms === null ? "0" : `${(ms / G.limit * 100).toFixed(1)}%`;
  });
}

const HAND = { table: () => t("ball in hand"), D: () => t("ball in hand in the D"), kitchen: () => t("ball in hand behind the line") };
function message() {
  const last = G.last && tr(G.last.text) || "";
  if (G.done) return last;
  const target = targetOf(G), name = G.players[G.turn].name;
  const shot = ctx.you(G.turn) ? t("Your shot: {target}", { target }) : t("{name}'s shot: {target}", { name, target });
  const call = calling() && called === null ? " " + t("Tap the pocket you're calling.") : "";
  return `${last} ${shot}${G.inHand ? " · " + HAND[G.inHand]() : ""}.${call}`.trim();
}
