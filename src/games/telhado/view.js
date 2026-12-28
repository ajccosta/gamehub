// Telhado's screen. Every frame it runs the fight on from the last state to the host's clock, with the same
// simulation as the rules (../../shared.js Timeline): this device's presses count at once, another
// player's when they are heard. One that arrives late changes what was already drawn; whoever that moves
// is seen gliding to the right place (../../smooth.js), and a shot heard of late leaves the muzzle all the same.
import { H, W, WEAPONS, ROOFS, TWISTS, byId } from "./tables.js";
import { DT, UP, armOf, boxesOf, physicsOf, windOf } from "./physics.js";
import { net } from "./rules.js";
import { COLORS, EFFECTS, LOOKS, SHOTS, SOLE, SPINS, jumpIcon, legs, person, sky, weaponIcon } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { el } from "../../utils.js";
import { play, ready } from "../../sound.js";
import { Fade } from "../../smooth.js";
import { Timeline } from "../../shared.js";
import { scope, who } from "../../i18n.js";

const { t: tx, tr, msg } = scope("telhado");
const NS = "http://www.w3.org/2000/svg";

// The two buttons: `field` is what a press sends (rules.js), `keys` its key for the first and the second
// player on a device; someone alone on theirs may use both, and `also`; `pad` the controller's buttons.
export const BUTTONS = [
  { field: "j", name: msg("Jump"), keys: ["w", "i"], also: ["ArrowUp"], pad: ["a"], picture: () => jumpIcon },
  { field: "f", name: msg("Hold to aim, let go to shoot"), keys: ["e", "o"], also: [" "], pad: ["x", "r2"], picture: s => weaponIcon(s.weapon) },
];

const GLIDE = 160, FAR = 90;        // ms to glide to a corrected place; from further than FAR it just goes there
const DOUBT = 700;                  // ms the fight may disagree with a held button before it's said again
const OLD = 250;                    // a press can't count from longer ago than this (the page was asleep)
const HEAR = 400;                   // ms a sound may be late
const VIEW = { w: 268, top: -4, bottom: 172 };  // what must be in the picture
const NEWS = 1100;                  // ms the word after a point stays

let root, scene, svg, layers, top, banner, pads, ctx, G, raf = 0;
let line, ctl, glides, late, heard, begun, drawn, bodies, box;

const mySeats = () => G ? ctx.mine.filter(i => i < 2 && !G.robot[i] && !G.players[i].out) : [];
const color = i => G.players[i].color || "#8a8f98";
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const n2 = v => v.toFixed(2);
const set = (node, k, v) => { if (node["$" + k] !== v) { node["$" + k] = v; node.setAttribute(k, v); } };
const fill = (node, html) => { if (node.$html !== html) { node.$html = html; node.innerHTML = html; } };
const group = (parent, cls) => { const g = document.createElementNS(NS, "g"); if (cls) g.setAttribute("class", cls); parent.append(g); return g; };

export const view = {
  latest: true,
  mount(stage, c) {
    ctx = c; G = null; drawn = {}; box = null;
    ctl = [0, 1].map(() => ({ held: { j: new Set(), f: new Set() }, queue: [], last: 0, said: 0 }));
    glides = [0, 1].map(() => ({ at: new Fade(GLIDE), turn: new Fade(GLIDE) }));
    late = new Map(); heard = new Map(); begun = null;
    line = new Timeline(net, glide);
    root = el("div", "tlh");
    root.tabIndex = 0;
    scene = el("div", "tlh-scene");
    svg = document.createElementNS(NS, "svg");
    svg.classList.add("tlh-svg");
    layers = Object.fromEntries(["sky", "air", "roof", "people", "shots", "fx", "marks"].map(k => [k, group(svg)]));
    bodies = [0, 1].map(() => { const g = group(layers.people); return { g, look: null }; });
    top = el("div", "tlh-top ui-scale");
    banner = el("div", "tlh-banner ui-scale");
    pads = el("div", "tlh-pads");
    scene.append(svg, top, banner);
    root.append(scene, pads);
    stage.append(root);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    root.addEventListener("blur", letGo);
    new ResizeObserver(frameUp).observe(scene);
    if (!ctx.quiet) ready();
  },
  render(g, c) {
    ctx = c;
    if (G && g.seed !== G.seed) { line = new Timeline(net, glide); heard.clear(); begun = null; }   // another game
    G = g;
    line.rebase(g, ctx.now());
    drawPads();
    const mine = mySeats();
    if (mine.length && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
  live(seat, data) {
    if (G && (seat === 0 || seat === 1) && !G.robot[seat]) for (const a of net.acts(data)) line.add(net.hit(seat, a), ctx.now());
  },
};

// ---- buttons ----
// Every way of holding a button (a key, a finger) is a name in its `held` set; it's down while there's any.
function hold(seat, field, by, down) {
  const c = ctl[seat], was = c.held[field].size > 0;
  if (down) c.held[field].add(by); else c.held[field].delete(by);
  if (was !== c.held[field].size > 0) say(seat);
}
function say(seat) {
  const c = ctl[seat];
  c.queue.push({ at: ctx.now(), j: +(c.held.j.size > 0), f: +(c.held.f.size > 0) });
  lightPads();
}
function letGo() {
  for (const seat of [0, 1]) {
    const c = ctl[seat];
    if (!c.held.j.size && !c.held.f.size) continue;
    c.held.j.clear(); c.held.f.clear();
    say(seat);
  }
}
const keysOf = (b, mine, seat) => mine.length > 1 ? [b.keys[mine.indexOf(seat)]] : [...b.keys, ...b.also];
function key(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, mine = mySeats();
  for (const seat of mine) for (const b of BUTTONS) if (keysOf(b, mine, seat).includes(k)) {
    e.preventDefault();
    if (!e.repeat) hold(seat, b.field, k, e.type === "keydown");
    return;
  }
}

// One pair of buttons for each player on this device.
function drawPads() {
  const mine = mySeats(), id = mine.join() + "|" + mine.map(color).join();
  if (drawn.pads === id) return;
  drawn.pads = id;
  pads.className = `tlh-pads tlh-n${mine.length}`;
  pads.replaceChildren(...mine.map((seat, n) => {
    const pad = el("div", "tlh-pad");
    pad.style.setProperty("--c", color(seat));
    pad.append(...BUTTONS.map(b => {
      const btn = el("button", "tlh-btn");
      btn.type = "button"; btn.tabIndex = -1;
      btn.dataset.seat = seat; btn.dataset.field = b.field;
      btn.setAttribute("aria-label", tr(b.name)); btn.title = tr(b.name);
      btn.innerHTML = `<span class="tlh-pic"></span><kbd class="pad-swap">${b.keys[n].toUpperCase()}</kbd>`;
      btn.addEventListener("pointerdown", e => { e.preventDefault(); root.focus({ preventScroll: true }); btn.setPointerCapture(e.pointerId); hold(seat, b.field, e.pointerId, true); });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) btn.addEventListener(type, e => hold(seat, b.field, e.pointerId, false));
      btn.addEventListener("contextmenu", e => e.preventDefault());
      return btn;
    }));
    return pad;
  }));
  drawn.weapon = null;
}
function lightPads() {
  for (const b of pads.querySelectorAll(".tlh-btn")) b.classList.toggle("on", ctl[b.dataset.seat].held[b.dataset.field].size > 0);
}

// ---- time ----
function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), to = net.snap(now);
  line.open(to, now);
  for (const seat of mySeats()) send(seat, to, now);
  const s = line.show(now, 0);
  draw(s, now);
  listen(s);
  raf = requestAnimationFrame(frame);
}

// Takes in this device's presses, each at the time it was made, though never two at once.
function send(seat, to, now) {
  const c = ctl[seat], p = line.present.bodies[seat];
  if (line.present.done) { c.queue.length = 0; return; }
  const j = +(c.held.j.size > 0), f = +(c.held.f.size > 0);
  // The fight thinks a button is down that isn't, or the other way round: a press got lost.
  if (c.queue.length || (p.j === j && p.f === f)) c.wrong = 0;
  else if (!c.wrong) c.wrong = now;
  else if (now - c.wrong > DOUBT) { c.wrong = 0; c.queue.push({ at: now, j, f }); }
  while (c.queue.length) {
    const q = c.queue[0], at = Math.max(net.snap(Math.max(q.at, now - OLD)), c.last + DT, line.shown.t);
    if (at > to && c.last <= to) break;     // its turn comes next frame
    c.queue.shift();
    const h = line.hit(seat, { at, j: q.j, f: q.f }, now);
    if (!h) continue;
    c.last = h.at;
    const { seat: _, ...a } = h;
    if (ctx.live) ctx.live({ h: net.pack(line.recent(seat, now)) }, seat);
    ctx.act({ t: "hit", ...a }, seat);
  }
}

// News changed what was already drawn: hide the jumps.
const shotId = q => `${q.s}:${q.at}:${q.k}`;
function glide(was, is) {
  const now = ctx.now();
  if (was.round !== is.round) { for (const g of glides) { g.at.clear(); g.turn.clear(); } late.clear(); return; }
  is.bodies.forEach((p, i) => {
    const o = was.bodies[i], dx = o.x - p.x, dy = o.y - p.y;
    if (Math.abs(dx) + Math.abs(dy) > FAR) { glides[i].at.clear(); glides[i].turn.clear(); return; }
    if (dx || dy) glides[i].at.jump(dx, dy, now);
    let da = o.a - p.a;
    if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
    if (da || o.arm !== p.arm) glides[i].turn.jump(da, o.arm - p.arm, now);
  });
  // A shot nobody here had seen starts where it was fired and catches up.
  const known = new Set(was.shots.map(shotId));
  for (const q of is.shots) {
    if (known.has(shotId(q)) || q.s < 0 || late.has(shotId(q))) continue;
    const m = armOf(is.bodies[q.s]), f = new Fade(GLIDE);
    f.jump(m.mx - q.x, m.my - q.y, now);
    late.set(shotId(q), f);
  }
}

// Plays what has happened since, each thing once however often the news about it changes.
function listen(s) {
  if (begun === null) begun = s.t;
  for (const id in SOUNDS) for (const at of SOUNDS[id].each(s)) {
    if (at > s.t || at <= begun || s.t - at > HEAR) continue;
    const last = heard.get(id);
    if (last !== undefined && at - last < 50 && at - last > -HEAR) continue;
    heard.set(id, at);
    if (!ctx.quiet) play(SOUNDS[id].make);
  }
}

// ---- picture ----
// The picture fills the scene: a wide one shows more town, a tall one more sky and more of the walls.
function frameUp() {
  const w = scene.clientWidth, h = scene.clientHeight;
  if (!w || !h) return;
  const high = VIEW.bottom - VIEW.top, k = Math.min(w / VIEW.w, h / high), vw = w / k, vh = h / k;
  box = { x: W / 2 - vw / 2, y: VIEW.top - (vh - high) * .55, w: vw, h: vh };
  svg.setAttribute("viewBox", [box.x, box.y, box.w, box.h].map(n2).join(" "));
}

function draw(s, now) {
  const w = byId(WEAPONS, s.weapon), ph = physicsOf(s);
  const round = `${s.round}/${s.sky}/${s.twist}`;
  if (drawn.round !== round) {
    drawn.round = round;
    fill(layers.sky, sky(s.sky, s.twist === "moon"));
    layers.roof.replaceChildren();
    drawn.roof = new Map();
    late.clear();
  }
  drawRoof(s);
  s.bodies.forEach((p, i) => drawBody(s, p, i, w, ph, now));
  drawShots(s, now);
  fill(layers.fx, s.fx.map(e => {
    const show = EFFECTS[e.k], k = show ? (s.t - e.at) / show.ms : 1;
    return k < 1 ? `<g transform="translate(${e.x} ${e.y})">${show.draw(k, e)}</g>` : "";
  }).join(""));
  drawAir(s, ph, now);
  drawMarks(s, now);
  drawWords(s, w);
}

function drawRoof(s) {
  const left = new Set(drawn.roof.keys());
  for (const b of boxesOf(s)) {
    let g = drawn.roof.get(b.look);
    if (!g) drawn.roof.set(b.look, g = group(layers.roof));
    left.delete(b.look);
    const x = b.x - b.dx, wide = `${x.toFixed(1)} ${b.w.toFixed(1)}`;
    if (g.$wide !== wide) { g.$wide = wide; g.innerHTML = LOOKS[b.look.look](b.look, x, b.w); }
    set(g, "transform", `translate(${n2(b.dx)} ${n2(b.dy)})`);
  }
  for (const k of left) { drawn.roof.get(k).remove(); drawn.roof.delete(k); }
}

function placeOf(s, i, now) {
  const p = s.bodies[i], o = glides[i].at.at(now), r = glides[i].turn.at(now);
  // Whoever is still up there after a point jumps for joy.
  const joy = s.over && s.over.to === i && s.t - p.stood < 100 ? Math.abs(Math.sin((now - s.over.at) / 110)) * 4 : 0;
  return { x: p.x + o.x, y: p.y + o.y - joy, a: p.a + r.x, arm: joy ? UP : p.arm + r.y };
}
const parts = { off: ".tlh-off", legs: ".tlh-legs", arm: ".tlh-arm", held: ".tlh-held" };
function drawBody(s, p, i, w, ph, now) {
  const b = bodies[i], look = [color(i), s.hats[i], w.id, ph.head].join();
  if (b.look !== look) {
    b.look = look;
    b.g.innerHTML = person({ color: color(i), hat: s.hats[i], weapon: w.id, head: ph.head });
    for (const k in parts) b[k] = b.g.querySelector(parts[k]);
  }
  const at = placeOf(s, i, now), deg = 180 / Math.PI;
  set(b.g, "transform", `translate(${n2(at.x)} ${n2(at.y)}) rotate(${n2(at.a * deg)}) scale(${p.face} 1)`);
  set(b.arm, "transform", `translate(0 -2.5) rotate(${n2(-at.arm * deg)})`);
  set(b.held, "display", w.thrown && s.t < p.load ? "none" : "inline");
  // Legs and the free arm follow what the body does; the physics knows nothing of them.
  const up = s.t - p.stood > 60, go = p.vx * p.face, k = v => Math.max(-1, Math.min(1, v));
  set(b.legs, "d", up ? legs(n2(-3.5 - 2.5 * k(go / 120)), n2(2.5 + 2 * k(go / 160)), n2(2.5 + 2 * k(-p.vy / 200))) : legs(n2(-3 - k(p.w / 3)), n2(2 - k(p.w / 3))));
  set(b.off, "d", `M0 -2L${n2(-5 + k(p.w / 5))} ${n2(up ? 1 + 6 * k(-p.vy / 180) : 3 + k(p.w / 3))}`);
}

function drawShots(s, now) {
  const here = new Set();
  fill(layers.shots, s.shots.map(q => {
    const id = shotId(q), f = late.get(id), o = f ? f.at(now) : { x: 0, y: 0 }, look = q.s < 0 ? "pot" : byId(WEAPONS, q.k).shot;
    here.add(id);
    const turn = look in SPINS ? SPINS[look] * (s.t - q.at) * .7 * Math.sign(q.vx || 1) : Math.atan2(q.vy, q.vx) * 180 / Math.PI;
    return `<g transform="translate(${n2(q.x + o.x)} ${n2(q.y + o.y)}) rotate(${n2(turn)})">${SHOTS[look]}</g>`;
  }).join(""));
  for (const id of late.keys()) if (!here.has(id)) late.delete(id);
}

// Wind and rain. Streaks run the way it blows, longer the harder it does.
function drawAir(s, ph, now) {
  if (!box || !(ph.wind || s.twist === "rain")) return fill(layers.air, "");
  let out = "";
  if (ph.wind) {
    const v = windOf(s), blow = drawn.blow = ((drawn.blow || 0) + v * Math.min(50, now - (drawn.blown || now)) * .14) % 1e6;
    drawn.blown = now;
    for (let i = 0; i < 12; i++) {
      const x = box.x + (((i * 137 + blow * (1 + i % 3 * .3)) % box.w) + box.w) % box.w, y = 8 + i * 47 % 100, l = v * 34;
      out += `M${n2(x)} ${y}q${n2(l / 4)} -3 ${n2(l / 2)} 0t${n2(l / 2)} 0`;
    }
  } else for (let i = 0; i < 60; i++) {
    const y = box.y + (i * 71 + now * .28) % box.h, x = box.x + ((i * 113 - (y - box.y) * .2) % box.w + box.w) % box.w;
    out += `M${n2(x)} ${n2(y)}l-1.6 8`;
  }
  fill(layers.air, `<path d="${out}" fill="none" stroke="${ph.wind ? COLORS.smoke : COLORS.rain}" stroke-width="${ph.wind ? 1.3 : .8}" stroke-linecap="round" opacity=".75"/>`);
}

// Who's who: an arrow over this device's players, and one at the edge for anybody out of the picture.
function drawMarks(s, now) {
  const mine = mySeats();
  fill(layers.marks, !box ? "" : s.bodies.map((p, i) => {
    const at = placeOf(s, i, now), c = `fill="${color(i)}" stroke="${COLORS.lime}" stroke-width="1"`;
    if (at.y > H + 10) return "";
    const x = Math.max(box.x + 9, Math.min(box.x + box.w - 9, at.x));
    if (at.y + SOLE < box.y + 4) return `<path d="M${n2(x)} ${n2(box.y + 4)}l5 8h-10Z" ${c}/>`;
    if (Math.abs(at.x - x) > 12) return `<path d="M${n2(at.x > x ? x + 5 : x - 5)} ${n2(at.y)}l${at.x > x ? -8 : 8} -5v10Z" ${c}/>`;
    if (!mine.includes(i)) return "";
    const head = physicsOf(s).head;
    return `<path d="M${n2(at.x + Math.sin(at.a) * 8)} ${n2(at.y - 8 - head - 9)}l-4 -5.5h8Z" ${c}/>`;
  }).join(""));
}

function drawWords(s, w) {
  const pips = i => Array.from({ length: s.target }, (_, k) => `<i${k < s.score[i] ? ' class="on"' : ""}></i>`).join("");
  fill(top, [0, 1].map(i => `<div class="tlh-who" style="--c:${esc(color(i))}"><b>${esc(who(G.players[i].name))}</b><span class="tlh-pips" aria-label="${s.score[i]}">${pips(i)}</span></div>`).join(""));
  let say = "";
  if (s.over && s.t - s.over.at > 200 && s.t - s.over.at < NEWS + 200) {
    const to = s.over.to, mine = mySeats();
    say = `<b>${to < 0 ? tx("Both down: no point") : mine.length === 1 ? (mine[0] === to ? tx("Your point!") : tx("Down you go!")) : esc(tx("Point for {name}!", { name: G.players[to].name }))}</b>`;
  } else if (s.t < s.go) {
    const twist = s.twist && byId(TWISTS, s.twist);
    say = `<small>${esc(tr(byId(ROOFS, s.roof).name))}</small><b>${weaponIcon(w.id)} ${esc(tr(w.name))}</b>${twist ? `<em>${esc(tr(twist.name))}</em>` : ""}`;
  }
  fill(banner, say);
  if (drawn.weapon !== s.weapon) {
    drawn.weapon = s.weapon;
    for (const b of pads.querySelectorAll(".tlh-btn")) fill(b.firstElementChild, BUTTONS.find(e => e.field === b.dataset.field).picture(s));
  }
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  controls: BUTTONS.map(b => ({ on: b.pad, name: b.name, do: (seat, down) => hold(seat, b.field, "pad", down) })),
  rumble: { pop: [.2, .3, 60], boom: [.9, .5, 220], blast: [1, .7, 320], hit: [.7, .4, 160], fall: [.8, .4, 300], crumble: [.5, .3, 250] },
};
