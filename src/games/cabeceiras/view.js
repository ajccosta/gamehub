// Cabeceiras' pitch. Every frame it runs the match on from the last state to the host's clock (the same
// simulation the rules use), with this device's own control changes mixed in as soon as they're made and
// the other player's as they come straight from their device (ctx.live, src/live.js). When the host's state
// or the controls change it runs again from the host's state; what turns out to be elsewhere glides there
// (src/smooth.js). On a screen narrower than the pitch the picture closes in and follows the ball and this
// device's player. Before a match a panel lets everyone choose a head and, in the championship, shop.
//
// Controls: KEYS below; one player on a device may use either set, two share the keyboard. On a touch
// screen a pad on the left runs and buttons on the right jump and kick.
import { W, HIGH, GROUND, FEEL, THINGS, LENGTHS, snap, stepTo, advance, lacks, faces, stat, ballR, goalH, sizeOf, solidsAt, pitchOf, windAt, rounds, isLadder } from "./rules.js";
import { HEADS, headOf } from "./heads.js";
import { powerOf } from "./powers.js";
import { featOf } from "./feats.js";
import { UPGRADES, MAX_UP, priceOf } from "./upgrades.js";
import { BALL, BOMB, GOAT, TONES, bubble, powerSvg, headIcon, shopSvg, player, pitchSvg, goalSvg, solidSvg, sockSvg } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { frames } from "../noisy.js";
import { el } from "../../utils.js";
import { Fade } from "../../smooth.js";
import { who } from "../../i18n.js";
import { t as tx, tr, msg } from "./words.js";

const NS = "http://www.w3.org/2000/svg", MAX_RUN = 4000;
const GLIDE = 180, FAR = 260;        // ms a body takes to glide to its corrected place; further than FAR it just goes
const RECENT = 3;                    // control changes in a live message, should an earlier one be lost
const RESEND = 1000;                 // ms between asking again for changes the host has gone past without
const NEAR = 540;                    // the least of the pitch's width the picture closes in to
const TRAIL = 7;
const BREATH = 1200;                 // ms after a match before a key says ready, as kick is still being hammered then

// What a control does, by the keys that do it; `show` is how they are written on screen.
const KEYS = [
  { left: ["a"], right: ["d"], jump: ["w"], kick: [" ", "s"], show: { run: ["A", "D"], jump: ["W"], kick: [() => tx("Space")] } },
  { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["ArrowUp"], kick: ["Enter", "p", "ArrowDown"], show: { run: ["←", "→"], jump: ["↑"], kick: ["P", () => tx("Enter")] } },
];
const BOTH = { ...Object.fromEntries(["left", "right", "jump", "kick"].map(k => [k, [...KEYS[0][k], ...KEYS[1][k]]])), show: { run: ["←", "→"], jump: ["↑"], kick: [() => tx("Space")] } };

let root, svg, backEl, goalsEl, layer, hud, msgEl, noteEl, panel, keysEl, touch, ctx, G, raf = 0;
// sim: the match as last run, to run again from G when `stale`; pending: control changes G lacks, this
// device's and the other's; glides: body key -> Fade.
const ears = frames(SOUNDS);
let sim = null, stale = false, pending = [], glides = new Map(), asked = 0, ctl = new Map(), lastId = 0, cam = null, trail = [], shopAt = 0;

const mySeats = () => G ? ctx.mine.filter(i => G.p[i] && !G.robot[i] && !G.players[i].out) : [];
const colorOf = i => G.players[i].color || ["#e8473f", "#2f7de1"][i];
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const f1 = v => Math.round(v * 10) / 10;
// Puts html into an element only when it changed.
function put(e, html) { if (e.cbHtml !== html) { e.cbHtml = html; e.innerHTML = html; } }

export const view = {
  latest: true,
  // The other player's latest control changes, [at, id, m, j, k] each, straight from their device.
  live(seat, data) {
    if (!G || G.phase !== "play" || !G.p[seat] || G.robot[seat] || !Array.isArray(data)) return;
    for (const c of data.slice(-RECENT)) {
      if (!Array.isArray(c)) continue;
      const [at, id, m, j, k] = c, a = { s: seat, id, at, m, j: !!j, k: !!k };
      if (!Number.isInteger(id) || !Number.isFinite(at) || Math.abs(at - ctx.now()) > MAX_RUN || ![-1, 0, 1].includes(m)) continue;
      if (!lacks(G, a) || pending.some(b => b.s === seat && b.id === id)) continue;
      pending.push(a);
      stale = true;
    }
  },
  mount(stage, c) {
    ctx = c; G = null; sim = null; pending = []; glides = new Map(); ctl = new Map(); cam = null; trail = []; shopAt = -BREATH;
    ears.reset();
    root = el("div", "cb");
    root.tabIndex = 0;
    hud = el("div", "cb-hud");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("cb-pitch");
    [backEl, goalsEl, layer] = [0, 1, 2].map(() => svg.appendChild(document.createElementNS(NS, "g")));
    msgEl = el("div", "cb-msg"); noteEl = el("div", "cb-note"); panel = el("div", "cb-panel"); keysEl = el("div", "cb-keys pad-swap");
    const wrap = el("div", "cb-wrap");
    wrap.append(svg, msgEl, noteEl, panel);
    touch = [el("div", "cb-pad"), el("div", "cb-btns")];
    touch[0].innerHTML = `<i>◀</i><i>▶</i>`;
    touch[1].innerHTML = `<button class="cb-jump">${tx("Jump##button")}</button><button class="cb-kick">${tx("Kick##button")}</button>`;
    root.append(hud, wrap, keysEl, ...touch);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    root.addEventListener("focusout", e => { if (!root.contains(e.relatedTarget)) for (const [seat, c] of ctl) { c.keys.clear(); change(seat, {}); } });
    panel.addEventListener("click", choose);
    pad(touch[0]);
    hold(touch[1].querySelector(".cb-jump"), on => change(mySeats()[0], { tj: on }));
    hold(touch[1].querySelector(".cb-kick"), on => change(mySeats()[0], { tk: on }));
  },
  render(g, c) {
    ctx = c;
    if (G && (g.seed !== G.seed || g.phase !== G.phase)) { sim = null; pending = []; glides.clear(); trail = []; if (g.phase === "pick" && g.seed === G.seed) shopAt = performance.now(); for (const c of ctl.values()) c.sent = null; }
    G = g;
    // Control changes the host has now are no longer this device's to add. The other player's that the host
    // went past without are theirs to send again, as this device does with its own.
    const mine = mySeats(), now = ctx.now();
    pending = pending.filter(a => lacks(g, a) && (a.at >= g.t || mine.includes(a.s)));
    const missed = pending.filter(a => a.at < g.t);
    if (missed.length && Math.abs(now - asked) > RESEND) { asked = now; for (const { s, ...a } of missed) ctx.act({ t: "in", ...a }, s); }
    stale = true;
    for (const i of mine) change(i, {});     // what was held while choosing counts from the start
    for (const e of touch) e.hidden = !mine.length || g.phase !== "play";
    const near = document.activeElement;
    if (mine.length && near !== root && !root.contains(near)) root.focus({ preventScroll: true });
    drawPanel();
    drawKeys(mine);
    if (!raf) raf = requestAnimationFrame(frame);
  },
};

// ---- Controls -----------------------------------------------------------------------------------

// What a seat on this device is holding: keys, and on a touch screen the pad's way and the two buttons.
function controls(seat) {
  if (!ctl.has(seat)) ctl.set(seat, { keys: new Set(), tm: 0, tj: false, tk: false, sent: null });
  return ctl.get(seat);
}
function keysOf(seat) {
  const mine = mySeats();
  return mine.length < 2 ? BOTH : KEYS[mine.indexOf(seat)];
}
const doing = (set, k) => ["left", "right", "jump", "kick"].find(d => set[d].includes(k));

function key(e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, down = e.type === "keydown";
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  for (const seat of mySeats()) {
    const set = keysOf(seat), what = set && doing(set, k);
    if (!what) continue;
    // A focused button of the panel keeps its own Enter and space.
    if (G.phase === "pick" && e.target.closest("button") && (k === "Enter" || k === " ")) return;
    e.preventDefault();
    const c = controls(seat);
    if (down) c.keys.add(k); else c.keys.delete(k);
    if (G.phase === "pick" && down && !e.repeat) {
      if (what === "kick") { if (performance.now() - shopAt > BREATH) ctx.act({ t: "ready" }, seat); }
      else if (what !== "jump" && G.round === 0) ctx.act({ t: "head", n: (G.who[seat] + (what === "left" ? HEADS.length - 1 : 1)) % HEADS.length }, seat);
    }
    change(seat, {});
    return;
  }
}

// Folds a change into the seat's controls and, when what the rules see differs, sends it.
function change(seat, part) {
  if (seat === undefined || !G) return;
  const c = Object.assign(controls(seat), part);
  if (G.phase !== "play" || !mySeats().includes(seat)) return;
  const set = keysOf(seat), held = d => !!set && set[d].some(k => c.keys.has(k));
  const m = c.tm || (held("right") ? 1 : 0) - (held("left") ? 1 : 0), j = c.tj || held("jump"), k = c.tk || held("kick");
  const was = c.sent || { m: 0, j: false, k: false };
  if (was.m === m && was.j === j && was.k === k) return;
  const now = ctx.now();
  lastId = Math.max(lastId + 1, Math.floor(now), G.last[seat] + 1);
  const a = { t: "in", at: snap(now), id: lastId, m, j, k };
  c.sent = { m, j, k };
  pending.push({ ...a, s: seat });
  stale = true;
  c.recent = [...(c.recent || []), [a.at, a.id, m, j ? 1 : 0, k ? 1 : 0]].slice(-RECENT);
  if (ctx.live) ctx.live(c.recent, seat);
  ctx.act(a, seat);
}

// The pad: the side the thumb is on is the way to run, and it can slide across.
function pad(box) {
  let id = null;
  const set = m => { box.children[0].classList.toggle("on", m < 0); box.children[1].classList.toggle("on", m > 0); change(mySeats()[0], { tm: m }); };
  const move = e => { if (e.pointerId !== id) return; const r = box.getBoundingClientRect(); set(e.clientX < r.left + r.width / 2 ? -1 : 1); };
  const end = e => { if (e.pointerId === id) { id = null; set(0); } };
  box.addEventListener("pointerdown", e => { e.preventDefault(); id = e.pointerId; box.setPointerCapture(id); move(e); });
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}
function hold(btn, set) {
  const on = v => { btn.classList.toggle("on", v); set(v); };
  btn.addEventListener("pointerdown", e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); on(true); });
  for (const t of ["pointerup", "pointercancel"]) btn.addEventListener(t, () => on(false));
}

// Which keys do what, for everyone playing on this device.
function drawKeys(mine) {
  const kbd = list => list.map(k => `<kbd>${typeof k === "function" ? k() : k}</kbd>`).join(" ");
  put(keysEl, mine.map(i => {
    const set = keysOf(i);
    if (!set) return "";
    const what = G.phase === "pick" ? [[set.show.run, tx("choose##head")], [set.show.kick, tx("ready##key")]] : [[set.show.run, tx("run##key")], [set.show.jump, tx("jump##key")], [set.show.kick, tx("kick##key")]];
    return `<span>${mine.length > 1 ? `<b style="color:${colorOf(i)}">${esc(who(G.players[i].name))}</b> ` : ""}${what.map(([k, w]) => `${kbd(k)} ${w}`).join(" · ")}</span>`;
  }).join(""));
}

// ---- Before a match ---------------------------------------------------------------------------------

function choose(e) {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const { do: t, seat, n, id } = b.dataset;
  ctx.act({ t, ...(n !== undefined ? { n: +n } : {}), ...(id ? { id } : {}) }, +seat);
}
function drawPanel() {
  panel.hidden = G.phase !== "pick";
  if (panel.hidden) return;
  const cup = G.mode === "cup", mine = mySeats();
  const place = isLadder(G) || cup || G.place ? tr(pitchOf(G).name) : tx("Surprise");
  const title = cup ? tx("Match {n} of {all}: {pitch}", { n: G.round + 1, all: rounds(G), pitch: place }) : place;
  const one = i => {
    const h = headOf(G.who[i]), can = mine.includes(i) && !G.ready[i], name = esc(who(G.players[i].name));
    const have = k => stat({ ...G, eff: [] }, i, k), bar = v => Math.round(Math.max(5, Math.min(100, (v - .75) / .75 * 100)));
    const heads = can && G.round === 0 ? `<div class="cb-heads">${HEADS.map((x, n) => `<button data-do="head" data-seat="${i}" data-n="${n}" class="${n === G.who[i] ? "on" : ""}" title="${tr(x.name)}" aria-label="${tr(x.name)}">${headIcon(x)}</button>`).join("")}</div>` : "";
    const stats = UPGRADES.map(u => {
      const n = G.ups[i][u.id], cost = priceOf(n);
      const buy = !cup || !can ? "" : n >= MAX_UP ? `<small>${tx("full##upgrade")}</small>` : `<button class="cb-buy" data-do="buy" data-seat="${i}" data-id="${u.id}" ${G.cash[i] < cost ? "disabled" : ""}>+ ${cost} €</button>`;
      return `<div class="cb-stat">${shopSvg(u.id)}<span>${tr(u.name)}</span><i><b style="width:${bar(have(u.id))}%;background:${colorOf(i)}"></b></i>${buy}</div>`;
    }).join("");
    const foot = can ? `<button class="cb-go" data-do="ready" data-seat="${i}">${tx("Play##button")}</button>` : `<small>${G.ready[i] ? tx("Ready") : tx("Choosing…")}</small>`;
    return `<section class="${can ? "can" : ""}" style="--c:${colorOf(i)}"><header>${headIcon(h, "cb-big")}<div><b>${name}</b><span>${tr(h.name)}${cup && !isLadder(G) ? ` · ${tx("{n} {n|win|wins}", { n: G.wins[i] })}` : ""}</span>${cup && !G.robot[i] ? `<span class="cb-cash">${G.cash[i]} €</span>` : ""}</div></header>${heads}${stats}<footer>${foot}</footer></section>`;
  };
  const last = G.before ? `<small>${tx("Last match: {a}–{b}", { a: G.before[0], b: G.before[1] })}</small>` : "";
  put(panel, `<h3>${title}${last}</h3><div class="cb-sides">${one(0)}${one(1)}</div>`);
}

// ---- Drawing ------------------------------------------------------------------------------------

// Runs the match on to the host's clock and draws it.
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
  // This device may see the end of a match before the host has said so: hold the last picture till then.
  if (sim.s.phase === G.phase) draw(sim.s, now);
  raf = requestAnimationFrame(frame);
}

const bodies = s => new Map([["ball", s.b], ...s.p.map((p, i) => ["p" + i, p]), ...s.things.map(o => ["t" + o.id, o])]);
// The match ran again: what turned out to be elsewhere glides there from where it was drawn.
function glide(was, is, now) {
  for (const k of glides.keys()) if (!is.has(k)) glides.delete(k);
  for (const [k, b] of is) {
    const a = was.get(k), dx = a ? a.x - b.x : 0, dy = a ? a.y - b.y : 0;
    if (Math.abs(dx) + Math.abs(dy) < .01) continue;
    if (Math.hypot(dx, dy) > FAR) { glides.delete(k); continue; }
    if (!glides.has(k)) glides.set(k, new Fade(GLIDE));
    glides.get(k).jump(dx, dy, now);
  }
}
const STILL = { x: 0, y: 0 };

function draw(s, now) {
  const t = s.t, live = s.phase === "play" && t >= s.ko, pitch = pitchOf(s);
  // The match goes in steps of 20 ms and the screen in its own: the rest of the way in a straight line.
  const on = live ? Math.max(0, Math.min(20, now - t)) / 1000 : 0;
  const at = (k, o, floor) => { const g = glides.has(k) ? glides.get(k).at(now) : STILL; return { x: o.x + o.vx * on + g.x, y: Math.min(floor, o.y + o.vy * on + g.y) }; };
  put(backEl, backOf(pitch));
  put(goalsEl, [0, 1].map(i => goalSvg(i, goalH(s, i), colorOf(i))).join(""));
  const r = ballR(s), ball = at("ball", s.b, GROUND - r), who = s.p.map((p, i) => at("p" + i, p, GROUND - FEEL.stand * sizeOf(s, i)));
  let out = "";
  if (pitch.wind) out += `<g transform="translate(${W / 2} ${GROUND})">${sockSvg(windAt(s))}</g>`;
  for (const seg of solidsAt(pitch, t + on * 1000)) out += solidSvg(seg, pitch.look.solid);
  for (const b of s.bubbles) { const left = b.until - t; if (left > 3000 || (t >> 7) % 2) out += `<g transform="translate(${f1(b.x)} ${f1(b.y + Math.sin((now + b.id * 700) / 500) * 3)}) scale(2)">${bubble(b.k)}</g>`; }
  // Shadows, under everyone.
  const shadow = (x, y, w) => `<ellipse cx="${f1(x)}" cy="${GROUND + 5}" rx="${f1(w * Math.max(.4, 1 - (GROUND - y) / 700))}" ry="4" fill="#000" opacity=".2"/>`;
  out += shadow(ball.x, ball.y, r) + who.map((o, i) => shadow(o.x, o.y, 20 * sizeOf(s, i))).join("");
  for (const o of s.things) { const q = at("t" + o.id, o, GROUND - THINGS[o.k].r); out += `<g transform="translate(${f1(q.x)} ${f1(q.y)}) scale(${o.k === "goat" ? `${o.vx < 0 ? -1 : 1} 1` : o.at && (t >> 6) % 2 ? 1.25 : 1.1})">${o.k === "goat" ? GOAT : BOMB}</g>`; }
  s.p.forEach((p, i) => {
    const o = who[i], has = k => s.eff.some(e => e.s === i && powerOf(e.k)[k]), run = p.on && Math.abs(p.vx) > 30;
    out += `<g transform="translate(${f1(o.x)} ${f1(o.y)}) scale(${f1(faces(i) * sizeOf(s, i) * 100) / 100} ${f1(sizeOf(s, i) * 100) / 100})">${player(headOf(s.who[i]), colorOf(i), { u: p.u, sway: run ? Math.sin(o.x / 9) * 16 : 0, plaster: has("plaster"), ice: has("ice"), dizzy: t < p.stun ? now / 200 : -1 })}</g>`;
  });
  const me = mySeats();
  if (me.length === 1) { const o = who[me[0]], y = o.y - 34 * sizeOf(s, me[0]) - 4; out += `<path d="M${f1(o.x - 6)} ${f1(y - 8)}h12l-6 8z" fill="${colorOf(me[0])}" stroke="#fff" stroke-width="1.5"/>`; }
  // The ball, with a trail when it flies.
  if (Math.abs(s.b.vx) + Math.abs(s.b.vy) > 420 && live) trail.push([ball.x, ball.y]); else trail.shift();
  if (trail.length > TRAIL) trail.shift();
  out += trail.map(([x, y], k) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * (.3 + .6 * k / TRAIL))}" fill="#fff" opacity="${f1(.08 + .3 * k / TRAIL)}"/>`).join("");
  out += `<g transform="translate(${f1(ball.x)} ${f1(ball.y)}) rotate(${Math.round(ball.x * 57 / 14)}) scale(${r / 10})">${BALL}</g>`;
  for (const e of s.fx) out += (FX[e.k] || (() => ""))(e, (t - e.at) / 900);
  layer.innerHTML = out;
  camera(ball, who, now);
  drawHud(s);
  ears.hear(ctx, s);
}
let backs = {};
const backOf = p => backs[p.id] = backs[p.id] || pitchSvg(p);

// What a mark of the rules looks like, k from 0 to 1 over its life.
const ring = (e, r, c, o, w = 3) => o <= 0 ? "" : `<circle cx="${f1(e.x)}" cy="${f1(e.y)}" r="${f1(r)}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${f1(o)}"/>`;
const FX = {
  jump: (e, k) => k > .35 ? "" : `<ellipse cx="${f1(e.x)}" cy="${f1(e.y)}" rx="${f1(10 + 60 * k)}" ry="${f1(3 + 10 * k)}" fill="none" stroke="#fff" stroke-width="2" opacity="${f1(1 - k * 2.8)}"/>`,
  kick: (e, k) => k > .25 ? "" : ring(e, 10 + 70 * k * e.v, "#fff", 1 - k * 4),
  bar: (e, k) => k > .25 ? "" : ring(e, 8 + 60 * k, "#ffd24a", 1 - k * 4),
  shove: (e, k) => k > .3 ? "" : ring(e, 8 + 50 * k, "#f08a24", 1 - k * 3.3, 4),
  power: (e, k) => k > .6 ? "" : ring(e, 24 + 80 * k, TONES[powerOf(e.id).tone][1], 1 - k * 1.6, 4),
  boom: (e, k) => k > .8 ? "" : `<circle cx="${f1(e.x)}" cy="${f1(e.y)}" r="${f1(e.r * Math.min(1, .4 + 2 * k))}" fill="#f08a24" opacity="${f1(1 - k * 1.25)}"/><circle cx="${f1(e.x)}" cy="${f1(e.y)}" r="${f1(e.r * .55 * Math.min(1, .4 + 2 * k))}" fill="#ffd24a" opacity="${f1(1 - k * 1.25)}"/>`,
};

// The whole height of the pitch always fits. On a narrow screen only part of its width does: it follows
// the ball and this device's player, and opens up when they are far apart.
function camera(ball, who, now) {
  const w = svg.clientWidth, h = svg.clientHeight;
  if (!w || !h) return;
  const wide = HIGH * w / h, mine = mySeats();
  let to = { x: W / 2, w: W };
  if (wide < W && w < 700) {
    const xs = [ball, ...(mine.length ? mine : [0, 1]).map(i => who[i])].map(o => o.x), a = Math.min(...xs), b = Math.max(...xs);
    const vw = Math.min(W, Math.max(NEAR, wide, b - a + 160));
    to = { x: Math.max(vw / 2, Math.min(W - vw / 2, (a + b) / 2)), w: vw };
  }
  const k = cam ? 1 - Math.exp(-Math.min(200, Math.max(0, now - cam.at)) / 180) : 1;
  cam = { at: now, x: cam ? cam.x + (to.x - cam.x) * k : to.x, w: cam ? cam.w + (to.w - cam.w) * k : to.w };
  const box = `${f1(cam.x - cam.w / 2)} 0 ${f1(cam.w)} ${HIGH}`;
  if (svg.getAttribute("viewBox") !== box) svg.setAttribute("viewBox", box);
}

function drawHud(s) {
  const len = LENGTHS[s.len], left = Math.ceil(Math.max(0, (len.ms || 0) - s.played) / 1000);
  const clock = s.golden ? `<small>${tx("Golden goal")}</small>` : len.ms ? `<b class="${left <= 10 ? "low" : ""}">${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}</b>` : `<small>${tx("First to {n}", { n: len.goals })}</small>`;
  const effects = seat => s.eff.filter(e => e.s === seat).map(e => `<span class="cb-eff" title="${tr(powerOf(e.k).name)}">${powerSvg(e.k)}<i style="width:${Math.ceil(Math.max(0, (e.until - s.t) / powerOf(e.k).ms) * 20) * 5}%"></i></span>`).join("");
  const side = i => `<div class="cb-side cb-s${i}" style="--c:${colorOf(i)}">${headIcon(headOf(s.who[i]))}<span class="cb-name">${esc(who(G.players[i].name))}</span><b class="cb-score">${s.score[i]}</b></div>`;
  put(hud, `${side(0)}<div class="cb-clock">${clock}${s.mode === "cup" ? `<small>${s.round + 1}/${rounds(s)}</small>` : ""}</div>${side(1)}<div class="cb-effs"><span>${effects(0)}</span><span>${effects(-1)}</span><span>${effects(1)}</span></div>`);
  // The word across the middle, and a line under it about the last power-up or feat.
  const last = k => s.fx.filter(e => e.k === k && e.at <= s.t).pop();
  const goal = last("goal"), wait = s.ko - s.t;
  const word = s.phase !== "play" ? "" : s.overAt && last("end") ? tx("Full time") : goal && s.goalAt ? goal.own ? tx("Own goal!") : tx("Goal!")
    : wait > 0 ? String(Math.ceil(wait / 900)) : last("golden") ? tx("Next goal wins!") : "";
  if (msgEl.textContent !== word) msgEl.textContent = word;
  const e = s.fx.filter(e => (e.k === "power" || e.k === "feat") && e.at <= s.t).pop();
  put(noteEl, !e || s.phase !== "play" ? "" : e.k === "feat" ? `<span class="cb-feat">★ ${esc(who(G.players[e.s].name))}: ${tr(featOf(e.id).name)}</span>` : `<span>${powerSvg(e.id)} ${powerOf(e.id).who === "ball" ? "" : `<b style="color:${colorOf(e.s)}">${esc(who(G.players[e.s].name))}</b> `}${tr(powerOf(e.id).name)}</span>`);
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  when: g => g.phase === "play",      // the upgrades are chosen like any buttons
  controls: [
    { on: "move", name: msg("Run"), do: (seat, v) => change(seat, { tm: v.x < -.35 ? -1 : v.x > .35 ? 1 : 0 }) },
    { on: "a", name: msg("Jump##button"), do: (seat, on) => change(seat, { tj: on }) },
    { on: ["x", "r2"], show: ["x"], name: msg("Hold to kick"), do: (seat, on) => change(seat, { tk: on }) },
  ],
  rumble: { kick: [.3, .5, 90], bar: [.4, .6, 140], shove: [.5, .3, 120], goal: [.9, .7, 450], boom: [1, .6, 300] },
};
