// Espinho's court. Every frame it runs the match on from the last state to the host's clock (the same
// simulation the rules use), with this device's own control changes mixed in as soon as they're made, so
// the puppet answers at once. The other player's changes come straight from their device too (ctx.live),
// usually before the host's state has them. They are still news of a moment ago, so the match runs again
// from the host's state and every joint, the ball and the bone-breakers glide (src/smooth.js) to where
// they turned out to be.
import { DT, PACE, SLOW, SERVE, J, COURT, TOUCHES, LEVELS, snap, stepTo, advance, lacks, valid } from "./rules.js";
import { COLORS, VIEW, court, button, puppet, at, sign } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { el } from "../../utils.js";
import { Fade } from "../../smooth.js";
import { ready, play } from "../../sound.js";
import { scope } from "../../i18n.js";

const { t: tx, tr, msg } = scope("espinho");
const NS = "http://www.w3.org/2000/svg", MAX_RUN = 4000;
const GLIDE = 200, FAR = 170;   // ms a correction takes to glide; further than FAR it just goes there
const RECENT = 3;               // control changes in a live message, should an earlier one be lost
const RESEND = 1000;            // ms between asking again for changes the host has gone past without

// What a key does (l, r: run, u: jump, k: dive, f: serve). One player alone on a device takes both sets.
const KEYS = [
  { a: "l", d: "r", w: "u", s: "k", " ": "f", r: "f" },
  { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "k", Enter: "f", "/": "f" },
];
const LABEL = { " ": "␣", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Enter: "↵" };
const DOES = [["lr", "run"], ["u", "jump"], ["k", "dive"], ["f", "serve"]];

let root, svg, layer, keysEl, touch, ctx, G, raf = 0, padsFor = null;
// sim: the match as last run, to run again from G when `stale`; pending: control changes G lacks, this
// device's and others'; glides: what is drawn gliding, by its key in places().
let sim = null, stale = false, pending = [], glides = new Map(), asked = 0, ctl = new Map(), lastId = 0, heard = new Map(), hearFrom = 0, spin = 0, drawn = 0;

const mySeats = () => G ? ctx.mine.filter(i => G.p[i] && !G.robot[i] && !G.players[i].out) : [];

export const view = {
  latest: true,
  // The other player's latest control changes, [at, id, d, u, k, f] each, straight from their device.
  live(seat, data) {
    if (!G || !G.p[seat] || G.robot[seat] || !Array.isArray(data)) return;
    for (const c of data.slice(-RECENT)) {
      if (!Array.isArray(c)) continue;
      const [when, id, d, u, k, f] = c, a = { s: seat, id, at: when, d, u: !!u, k: !!k, f: !!f };
      if (!valid(a) || Math.abs(when - ctx.now()) > MAX_RUN || !lacks(G, a) || pending.some(b => b.s === seat && b.id === id)) continue;
      pending.push(a);
      stale = true;
    }
  },
  mount(stage, c) {
    ctx = c; G = null; sim = null; pending = []; glides = new Map(); ctl = new Map(); heard = new Map(); padsFor = null;
    if (!c.quiet) ready();
    root = el("div", "es");
    root.tabIndex = 0;
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("es-court");
    svg.setAttribute("viewBox", `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`);
    const back = document.createElementNS(NS, "g");
    back.innerHTML = court;
    layer = document.createElementNS(NS, "g");
    svg.append(back, layer);
    keysEl = el("div", "es-keys pad-swap");
    touch = el("div", "es-touch");
    root.append(svg, keysEl, touch);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    root.addEventListener("blur", () => { for (const [seat, c] of ctl) if (c.held.size) { c.held.clear(); change(seat); } });
  },
  render(g, c) {
    ctx = c;
    if (G && g.seed !== G.seed) { sim = null; pending = []; glides.clear(); ctl = new Map(); }   // another game
    G = g;
    // Control changes the host has now are no longer this device's to add. Another player's that the host
    // went past without are theirs to send again, as this device does with its own.
    const mine = mySeats();
    pending = pending.filter(a => lacks(g, a) && (a.at >= g.t || mine.includes(a.s)));
    const missed = pending.filter(a => a.at < g.t), now = ctx.now();
    if (missed.length && Math.abs(now - asked) > RESEND) { asked = now; for (const { s, ...a } of missed) ctx.act({ t: "in", ...a }, s); }
    stale = true;
    pads(mine);
    if (mine.length && document.activeElement !== root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Controls -----------------------------------------------------------------------------------

// What a seat on this device is holding, by the letters of KEYS, the latest last.
function controls(seat) {
  if (!ctl.has(seat)) ctl.set(seat, { held: new Set(), sent: "", recent: [] });
  return ctl.get(seat);
}
const keysOf = (mine, seat) => mine.length < 2 ? Object.assign({}, ...KEYS) : KEYS[mine.indexOf(seat)] || {};

function key(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, mine = mySeats();
  for (const seat of mine) {
    const does = keysOf(mine, seat)[k];
    if (!does) continue;
    e.preventDefault();
    if (!e.repeat) hold(seat, does, e.type === "keydown");
    return;
  }
}
function hold(seat, does, on) {
  const { held } = controls(seat);
  held.delete(does);
  if (on) held.add(does);
  change(seat);
}
// Sends what the seat holds, when it differs from what was sent last.
function change(seat) {
  if (!G || G.done) return;
  const c = controls(seat), way = [...c.held].filter(k => k === "l" || k === "r").pop();
  const a = { d: way === "l" ? -1 : way === "r" ? 1 : 0, u: c.held.has("u"), k: c.held.has("k"), f: c.held.has("f") };
  const same = JSON.stringify(a);
  if (c.sent === same) return;
  c.sent = same;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now), G.last[seat] + 1);
  const move = { at: snap(now), id: lastId, ...a };
  pending.push({ ...move, s: seat });
  stale = true;
  c.recent = [...c.recent, [move.at, move.id, a.d, +a.u, +a.k, +a.f]].slice(-RECENT);
  if (ctx.live) ctx.live(c.recent, seat);
  ctx.act({ t: "in", ...move }, seat);
}

// A pad of buttons and a line of keys for each player on this device.
function pads(mine) {
  if (padsFor === String(mine)) return;
  padsFor = String(mine);
  touch.hidden = !mine.length;
  touch.classList.toggle("two", mine.length > 1);
  const name = { u: tx("Jump"), k: tx("Dive"), f: tx("Serve") };
  touch.replaceChildren(...mine.map(seat => {
    const pad = el("div", "es-pad"), move = el("div", "es-move"), acts = el("div", "es-acts"), ways = ["left", "right"].map(k => { const w = el("i"); w.innerHTML = sign(k); return w; });
    move.append(...ways);
    runPad(move, ways, seat);
    for (const [k, picture] of [["f", "serve"], ["k", "dive"], ["u", "jump"]]) {
      const b = el("button", "es-" + k);
      b.innerHTML = sign(picture);
      b.setAttribute("aria-label", name[k]);
      press(b, on => { b.classList.toggle("on", on); hold(seat, k, on); });
      acts.append(b);
    }
    pad.append(move, acts);
    return pad;
  }));
  const words = { run: tx("run"), jump: tx("jump"), dive: tx("dive"), serve: tx("serve") };
  keysEl.innerHTML = mine.map(i => {
    const sets = mine.length < 2 ? KEYS : [KEYS[mine.indexOf(i)]];
    const caps = does => sets.map(set => Object.keys(set).filter(k => does.includes(set[k])).slice(0, does.length).map(k => `<kbd>${LABEL[k] || k.toUpperCase()}</kbd>`).join(" ")).join(" / ");
    return `<span>${mine.length > 1 ? `<b>${esc(G.players[i].name)}</b> ` : ""}${DOES.map(([does, w]) => `${caps(does)} ${words[w]}`).join(" · ")}</span>`;
  }).join("");
}
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function press(node, set) {
  node.addEventListener("pointerdown", e => { e.preventDefault(); node.setPointerCapture(e.pointerId); set(true, e); });
  for (const k of ["pointerup", "pointercancel"]) node.addEventListener(k, e => set(false, e));
}
// One strip for both ways, so a thumb can slide from one to the other.
function runPad(node, ways, seat) {
  let way = "";
  const go = to => {
    if (to === way) return;
    if (way) hold(seat, way, false);
    way = to;
    if (to) hold(seat, to, true);
    ways.forEach((w, i) => w.classList.toggle("on", to === "lr"[i]));
  };
  const read = e => { const r = node.getBoundingClientRect(); go(e.clientX < r.left + r.width / 2 ? "l" : "r"); };
  press(node, (on, e) => on ? read(e) : go(""));
  node.addEventListener("pointermove", e => { if (way) read(e); });
}

// ---- Drawing ------------------------------------------------------------------------------------

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), to = Math.max(G.t, Math.min(snap(now), G.t + MAX_RUN));
  if (sim) stepTo(sim, to);
  if (!sim || stale || to < sim.t) {
    const was = sim && places(sim);
    if (!sim) hearFrom = to;
    sim = advance(G, to, pending);
    stale = false;
    if (was) glide(was, places(sim), now);
  }
  hear(sim);
  draw(sim, now);
  raf = requestAnimationFrame(frame);
}

// Where everything that moves is, by a key that stays its own from one run of the match to the next.
function places(s) {
  const all = new Map([["ball", s.ball]]);
  s.p.forEach((p, i) => p.q.forEach(([x, y], j) => all.set(i + "." + j, { x, y })));
  for (const o of s.traps) all.set("trap" + o.at + o.v, o);
  return new Map([...all].map(([k, { x, y }]) => [k, { x, y }]));
}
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

function hear(s) {
  for (const [k, { make, each }] of Object.entries(SOUNDS)) for (const [id, ...args] of each(s)) {
    const known = heard.has(k + id);
    heard.set(k + id, s.t);
    if (!known && !ctx.quiet && s.t > hearFrom) play(make, ...args);
  }
  for (const [k, t] of heard) if (s.t - t > 5000) heard.delete(k);
}

const kitOf = i => G.players[i].color || ["#d2453a", "#2f7de1"][i];
const text = (x, y, size, fill, words, more = "") => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle"${more}>${words}</text>`;

function draw(s, now) {
  // Between two steps things go on the way they were going.
  const slow = s.ph === "over" ? SLOW : 1;
  const on = Math.max(0, Math.min(DT, now - s.t)) / 1000 * PACE * slow;
  const bodies = s.p.map((p, i) => p.q.map(([x, y, vx, vy], j) => { const o = offset(i + "." + j, now); return [x + vx * on + o.x, y + vy * on + o.y]; }));
  const b = s.ball, bo = offset("ball", now), bx = b.x + b.vx * on + bo.x, by = b.y + b.vy * on + bo.y;
  spin += Math.max(-3, Math.min(3, b.vx / 80)) * Math.min(3, (now - drawn) / 16) * slow;
  drawn = now;
  let out = board(s);
  for (const side of [0, 1]) out += button(side, s.armed && s.t >= s.lockTo);
  for (const e of s.fx) if (e.k === "button" && s.t - e.at < 500) out += `<circle cx="${e.seat ? COURT.right : COURT.left}" cy="${e.y}" r="${20 + (s.t - e.at) / 8}" fill="none" stroke="${COLORS.red}" stroke-width="5" opacity="${(1 - (s.t - e.at) / 500).toFixed(2)}"/>`;
  bodies.forEach((q, i) => {
    const sx = q[J.hip][0], high = Math.max(0, 300 - q[J.hip][1]);
    out += `<ellipse cx="${sx.toFixed(1)}" cy="${COURT.floor + 3}" rx="${Math.max(12, 30 - high / 14).toFixed(1)}" ry="4" fill="${COLORS.dark}" opacity=".18"/>`;
  });
  out += `<ellipse cx="${bx.toFixed(1)}" cy="${COURT.floor + 3}" rx="13" ry="3.5" fill="${COLORS.dark}" opacity=".3"/>`;
  bodies.forEach((q, i) => { out += puppet(q, { kit: kitOf(i), left: !!i, who: i }); });
  out += at("spear", COURT.net, 0);
  if (b.held < 0 && Math.hypot(b.vx, b.vy) > 200) for (const k of [3, 2, 1])
    out += `<circle cx="${(bx - b.vx * k * .022).toFixed(1)}" cy="${(by - b.vy * k * .022).toFixed(1)}" r="${13 - k * 2}" fill="${b.by >= 0 ? kitOf(b.by) : "#fff"}" opacity="${(.36 - k * .08).toFixed(2)}"/>`;
  out += at("ball", bx, by, spin % 360);
  // Out of sight up there: an arrow, smaller the higher it is.
  if (by < COURT.top - 15) { const k = Math.max(.5, 1 - (COURT.top - by) / 700); out += `<path transform="translate(${bx.toFixed(1)} ${COURT.top + 4}) scale(${k.toFixed(2)})" d="M0 0 18 28H-18z" fill="${COLORS.yellow}" stroke="${COLORS.dark}" stroke-width="3"/>`; }
  for (const o of s.traps) { const g = offset("trap" + o.at + o.v, now); out += at("trap", o.x + g.x, o.y + g.y, (s.t - o.at) / 4 % 360); }
  for (const e of s.fx) {
    const age = (s.t - e.at) / 600;
    if (age >= 1) continue;
    const ring = (r, fill, a) => `<circle cx="${e.x}" cy="${e.y}" r="${r.toFixed(1)}" fill="${fill}" opacity="${(a * (1 - age)).toFixed(2)}"/>`;
    if (e.k === "boom") out += ring(20 + 90 * age, COLORS.yellow, .8) + ring(12 + 50 * age, COLORS.red, .8);
    else if (e.k === "hit" && age < .4) out += ring(16 + 40 * age, "#fff", .7);
    else if (e.k === "point" && e.why === "floor") out += ring(14 + 26 * age, COLORS.sand2, .9);
  }
  layer.innerHTML = out + words(s);
}

// The scoreboard: a lamp, the touches used and the score for each side, the serve's countdown between.
const MID = (COURT.left + COURT.right) / 2;
function board(s) {
  let out = `<rect x="${MID - 190}" y="${COURT.top + 10}" width="380" height="92" rx="10" fill="${COLORS.dark}"/>`;
  s.p.forEach((_, i) => {
    const m = i ? 1 : -1, over = s.ph === "over", lost = over && s.won !== i;
    const red = s.n[i] >= TOUCHES && !over ? (s.t >> 7) % 3 > 0 || s.n[i] > TOUCHES : lost && s.why !== "floor";
    const lamp = over && s.won === i ? COLORS.green : red ? COLORS.red : COLORS.off;
    out += `<circle cx="${MID + m * 158}" cy="${COURT.top + 44}" r="17" fill="${lamp}" stroke="#000" stroke-opacity=".4" stroke-width="3"/>` +
      text(MID + m * 92, COURT.top + 66, 58, COLORS.text, s.score[i]) +
      [0, 1, 2].map(k => `<circle cx="${MID + m * (74 + k * 18)}" cy="${COURT.top + 86}" r="5.5" fill="${k < s.n[i] ? s.n[i] >= TOUCHES ? COLORS.red : COLORS.yellow : COLORS.off}"/>`).join("") +
      text(MID + m * 300, COURT.top + 42, 26, COLORS.dark, esc(name(G.players[i])));
  });
  const left = Math.floor((SERVE.clock - (s.t - s.phAt)) / 1000), foe = s.robot[0] !== s.robot[1] && LEVELS.find(l => l.id === s.level[s.robot[0] ? 0 : 1]);
  if (s.ph === "serve" && left <= 3) out += text(MID, COURT.top + 70, 58, COLORS.red, Math.max(0, left));
  else out += text(MID, COURT.top + 60, 38, COLORS.steel2, "–") + (foe ? text(MID, COURT.top + 92, 17, COLORS.steel2, tr(foe.name)) : "");
  return out;
}
const name = p => { const n = p.computer ? tx("Computer") : p.name; return n.length > 14 ? n.slice(0, 13) + "…" : n; };

// A word over the court: whose serve it is, why a point was given.
const WHY = { touches: () => tx("Four touches!"), clock: () => tx("Too slow to serve!"), floor: () => "" };
function words(s) {
  const say = (w, size, y) => text(MID, y, size, COLORS.dark, w, ` stroke="#fff" stroke-width="8" stroke-linejoin="round" paint-order="stroke"`);
  if (s.ph === "over") return (s.why === "floor" ? "" : say(WHY[s.why](), 40, 20)) + say(tx("Point to {name}", { name: esc(name(G.players[s.won])) }), 48, 75);
  const mine = mySeats();
  if (s.ph === "serve" && mine.includes(s.server)) return say(mine.length > 1 ? tx("{name} serves", { name: esc(name(G.players[s.server])) }) : tx("Your serve"), 44, 40) + (s.score[0] + s.score[1] ? "" : say(tx("First to {n}", { n: s.target }), 30, -10));
  return "";
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

const does = (on, name, what) => ({ on, name, do: (seat, down) => hold(seat, what, down) });
view.pad = {
  seats: () => mySeats(),
  controls: [
    { on: "move", show: ["move"], name: msg("Run"), do: (seat, v) => {
      const { held } = controls(seat), way = v.x < -.35 ? "l" : v.x > .35 ? "r" : "";
      for (const k of "lr") if (held.has(k) !== (k === way)) hold(seat, k, k === way);
    } },
    does("a", msg("Jump"), "u"),
    does("b", msg("Dive"), "k"),
    does(["x", "r2"], msg("Serve"), "f"),
  ],
  rumble: { hit: [.2, .4, 70], serve: [.2, .4, 70], thud: [.6, .3, 160], point: [.5, .5, 260], boom: [1, .6, 300] },
};
