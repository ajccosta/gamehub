// Pool's table. Each new state's last shot is replayed with the same physics the rules ran, so every
// device sees the balls roll the same way and stop where the host's state says. On your turn you aim
// by pulling back from the white: where you press sets nothing, dragging away from the white points
// the cue through it and how far you pull sets the power; let go to strike (or come back to cancel).
// With ball in hand, drag the white itself to place it. The table lies along a wide stage and stands
// up, head end nearest, on a tall one.
import { start, step, firstBall, toCushion } from "./physics.js";
import { VARIANTS, tableOf, canPlace, onBalls } from "./rules.js";
import { table, ball, stick } from "./art.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("pool");

const NS = "http://www.w3.org/2000/svg";
const SPEED = 2;              // simulation steps (ms) shown per real ms
const PULL = 0.3;             // a pull of this share of the table's length is full power
const SEND_MS = 60;

let root, svg, layer, ballsEl, aimEl, hud, powerEl, spinEl, msgEl, ctx, G, T, variant;
let anim = null, shown = null, aim = null, drag = null, cueAt = null, spin = 0, remote = null, sent = 0, raf = 0;

const svgEl = (parent, tag, cls) => { const n = document.createElementNS(NS, tag); if (cls) n.setAttribute("class", cls); parent.append(n); return n; };
const myTurn = () => G && !G.done && !anim && ctx.mine.includes(G.turn) && !G.players[G.turn].computer;
const cueBall = () => G.balls.find(b => b.id === 0);

export const view = {
  mount(stage, c) {
    ctx = c; G = null; anim = null; shown = null; aim = null; drag = null; cueAt = null; spin = 0; remote = null;
    root = el("div", "pl");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("pl-table");
    layer = svgEl(svg, "g");
    hud = el("div", "pl-hud ui-scale");
    msgEl = el("div", "pl-msg");
    powerEl = el("div", "pl-power");
    powerEl.innerHTML = "<i></i>";
    spinEl = el("button", "pl-spin");
    spinEl.title = t("Spin: tap the top for follow, the bottom for draw");
    hud.append(msgEl, powerEl, spinEl);
    root.append(svg, hud);
    stage.append(root);
    svg.addEventListener("pointerdown", down);
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
    svg.addEventListener("pointercancel", () => { drag = null; draw(); });
    spinEl.addEventListener("click", e => {
      const r = spinEl.getBoundingClientRect(), k = ((r.top + r.bottom) / 2 - e.clientY) / (r.height / 2);
      spin = Math.max(-1, Math.min(1, Math.round(k * 4) / 4));
      draw();
    });
    new ResizeObserver(() => orient()).observe(root);
  },
  render(g, c) {
    ctx = c;
    const fresh = !G || G.variant !== g.variant;
    if (fresh) { variant = g.variant; T = tableOf(g); layer.innerHTML = table(T, variant); ballsEl = svgEl(layer, "g"); aimEl = svgEl(layer, "g", "pl-aim"); }
    const prev = G;
    G = g;
    // A new shot: replay it, unless this is the first look at the table.
    if (g.last && g.last.n !== shown) {
      if (!fresh && prev && prev.shots === g.last.n - 1) { anim = { sim: start(T, g.last.before, g.last.shot), t0: performance.now() }; }
      shown = g.last.n;
      aim = null; remote = null; cueAt = null; spin = 0;
    }
    if (!g.inHand) cueAt = null;
    else if (!cueAt) cueAt = placeFor(g);
    orient();
    if (anim && !raf) raf = requestAnimationFrame(frame);
    draw();
  },
  busy: () => !!anim,
  live(seat, data) {
    if (!G || seat !== G.turn || ctx.mine.includes(seat) || !data) return;
    remote = data.at && Number.isFinite(data.at.x) ? data : { ...data, at: null };
    draw();
  },
};

// Where the white starts when it is in hand: where it lies, else the first free place in its zone.
function placeFor(g) {
  const c = g.balls.find(b => b.id === 0);
  if (c && canPlace(g, c.x, c.y)) return { x: c.x, y: c.y };
  const t = tableOf(g);
  for (let dx = 0; dx < t.L; dx += t.R) for (const x of [t.L / 5 - dx, t.L / 5 + dx]) for (const y of [t.W / 2, t.W / 2 + 10, t.W / 2 - 10])
    if (canPlace(g, x, y)) return { x, y };
  return { x: t.L / 5, y: t.W / 2 };
}

// Table units to the screen: lying on a wide stage, standing with the head end down on a tall one.
function orient() {
  if (!G || !root) return;
  const r = T.rail + 2, wide = root.clientWidth >= root.clientHeight;
  layer.setAttribute("transform", wide ? "" : `matrix(0 -1 1 0 0 ${T.L})`);
  svg.setAttribute("viewBox", wide ? `${-r} ${-r} ${T.L + 2 * r} ${T.W + 2 * r}` : `${-r} ${-r} ${T.W + 2 * r} ${T.L + 2 * r}`);
  root.classList.toggle("tall", !wide);
}

function toTable(e) {
  const ctm = layer.getScreenCTM();
  return ctm && new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
}

const whiteAt = () => cueAt || cueBall();

function down(e) {
  if (!myTurn()) return;
  const p = toTable(e), w = whiteAt();
  if (!p || !w) return;
  e.preventDefault();
  svg.setPointerCapture(e.pointerId);
  const d = Math.hypot(p.x - w.x, p.y - w.y);
  drag = G.inHand && d < T.R * 4 ? { place: true } : { from: d };
  if (!drag.place) setAim(p, 0);
  draw();
}

function move(e) {
  if (!drag) return;
  const p = toTable(e);
  if (!p) return;
  if (drag.place) {
    if (canPlace(G, p.x, p.y)) cueAt = { x: p.x, y: p.y };
  } else {
    const w = whiteAt(), d = Math.hypot(p.x - w.x, p.y - w.y);
    setAim(p, Math.max(0, Math.min(1, (d - drag.from) / (T.L * PULL))));
  }
  tell();
  draw();
}

function up() {
  if (!drag) return;
  const was = drag;
  drag = null;
  if (!was.place && aim && aim.power >= 0.02) {
    const a = { t: "shot", dx: round(aim.dx, 6), dy: round(aim.dy, 6), power: round(aim.power, 4), spin };
    if (G.inHand) a.at = { x: round(cueAt.x, 3), y: round(cueAt.y, 3) };
    aim = null;
    ctx.act(a);
  } else if (aim) aim.power = 0;
  draw();
}

const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;

// Points the cue from p through the white.
function setAim(p, power) {
  const w = whiteAt(), dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  aim = { dx: dx / d, dy: dy / d, power };
}

function tell() {
  const now = performance.now();
  if (now - sent < SEND_MS) return;
  sent = now;
  ctx.live({ ...(aim && { dx: round(aim.dx, 4), dy: round(aim.dy, 4), power: round(aim.power, 3) }), at: cueAt && { x: round(cueAt.x, 1), y: round(cueAt.y, 1) } });
}

function frame() {
  raf = 0;
  if (!anim || !root.isConnected) return;
  const want = (performance.now() - anim.t0) * SPEED;
  while (anim.sim.moving && anim.sim.steps < want) step(anim.sim);
  if (!anim.sim.moving) { anim = null; draw(); ctx.redraw(); return; }
  draw();
  raf = requestAnimationFrame(frame);
}

const put = (x, y, inner) => `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">${inner}</g>`;

function draw() {
  if (!G || !ballsEl) return;
  const R = T.R;
  let balls = anim ? anim.sim.balls : G.balls;
  if (!anim && cueAt) balls = [{ id: 0, ...cueAt }, ...balls.filter(b => b.id !== 0)];
  ballsEl.innerHTML = balls.map(b => put(b.x, b.y, ball(variant, b.id, R))).join("");
  // The aim: mine while I drag, else the shooter's as it arrives on the live channel.
  const mine = myTurn(), a = mine ? aim : remote && remote.dx !== undefined ? remote : null;
  const w = mine ? whiteAt() : remote && remote.at ? remote.at : cueBall();
  let out = "";
  if (!anim && G.inHand && w && (mine || remote)) out += `<circle cx="${w.x}" cy="${w.y}" r="${R * 1.9}" class="pl-hand"/>`;
  if (!anim && a && w && !G.done) out += aimLines(w, a);
  aimEl.innerHTML = out;
  powerEl.firstChild.style.width = `${Math.round((a ? a.power : 0) * 100)}%`;
  spinEl.innerHTML = `<svg viewBox="-12 -12 24 24">${ball(variant, 0, 11)}<circle cy="${-spin * 7}" r="2.2" fill="#d63a2f"/></svg>`;
  spinEl.hidden = !mine;
  powerEl.hidden = !mine && !(remote && remote.dx !== undefined);
  msgEl.textContent = anim ? "" : message();
}

// The guide from the white to the first ball it would touch (and a ghost white there, with the line
// that ball would take), or to the cushion, and the cue behind the white.
function aimLines(w, a) {
  const R = T.R, others = G.balls.filter(b => b.id !== 0), hit = firstBall(T, others, w.x, w.y, a.dx, a.dy);
  const len = hit ? hit.t : toCushion(T, w.x, w.y, a.dx, a.dy), gx = w.x + a.dx * len, gy = w.y + a.dy * len;
  let s = `<line x1="${w.x}" y1="${w.y}" x2="${gx}" y2="${gy}" class="pl-guide"/>`;
  if (hit) {
    const b = others.find(o => o.id === hit.id), nx = (b.x - gx) / (2 * R), ny = (b.y - gy) / (2 * R), along = nx * a.dx + ny * a.dy;
    const good = onBalls(G, G.turn).includes(hit.id);
    s += `<circle cx="${gx}" cy="${gy}" r="${R}" class="pl-ghost ${good ? "" : "bad"}"/>`;
    s += `<line x1="${b.x}" y1="${b.y}" x2="${b.x + nx * along * 40}" y2="${b.y + ny * along * 40}" class="pl-object"/>`;
  }
  const deg = Math.atan2(a.dy, a.dx) * 180 / Math.PI, back = R * 1.5 + a.power * T.L * .12;
  s += `<g transform="translate(${w.x} ${w.y}) rotate(${deg}) translate(${-back} 0)">${stick(T.L * .55, R * .55)}</g>`;
  return s;
}

function message() {
  const V = VARIANTS[G.variant], last = G.last && tr(G.last.text);
  if (G.done) return last || "";
  const target = V.target(G, G.turn), name = G.players[G.turn].name;
  const shot = ctx.you(G.turn) ? t("Your shot: {target}", { target }) : t("{name}'s shot: {target}", { name, target });
  const hand = !G.inHand ? "" : " · " + (G.inHand === "table" ? t("ball in hand") : G.inHand === "D" ? t("ball in hand in the D") : t("ball in hand behind the line"));
  return `${last ? last + " " : ""}${shot}${hand}.`;
}
