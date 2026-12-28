// Minhocas on screen: a canvas with the land (paint.js) between two SVGs, one for the sky and one for
// everything that moves, all three under one camera (look.js).
//
// On your turn the view walks and aims your worm on its own, with the rules' own steps (sim.js), keeping
// the inputs; firing or running out of time hands them to the rules. The others see it over ctx.live.
// What an action did is then played again from the game as it was before (rules.js play) and shown step
// by step; busy() holds the hub's result and the computers until it's over. When the rules say the turn
// was worth it (`reel`), it's then shown once more as an instant replay (replays.js, broadcast.js).
import { WEAPONS, WEAPON_KEYS, FUSES, aims, charges, targets } from "./weapons.js";
import { THEMES } from "./themes.js";
import { W, H, landOf, landKey, baseOf, carve } from "./land.js";
import { world, wormAt, stepWorm, dirOf, mirror, fits, DT, DIRS, BODY, MAX_WIND, IDLE, LEFT, RIGHT, HOP, BACKFLIP, TURN } from "./sim.js";
import { cut, scene, momentOf, WIPE, BEAT } from "./replays.js";
import { broadcast, chalk } from "./broadcast.js";
import { swingAt, guess, reachOf } from "./swing.js";
import { cool } from "./cool.js";
import { homeRun, trail, flier, NEAR } from "./homerun.js";
import { play, turnOf, freshTurn, active, ammoOf, legsLeft, shotOf, MAX_LEGS, SUDDEN } from "./rules.js";
import { CONTROLS, SKIP, KEYS, keyOf, guideHtml } from "./keys.js";
import { worm, item, itemSvg, buttonSvg } from "./art.js";
import { paint } from "./paint.js";
import { look } from "./look.js";
import { group, put } from "../board.js";
import { ready } from "../../sound.js";
import { shake } from "../../pad/rumble.js";
import { el } from "../../utils.js";
import { scope, language } from "../../i18n.js";

const { t: tx, tr } = scope("minhocas");

const CHARGE_MS = 1500;               // from no power to full
const TURN_SPEED = .22;               // directions a ms, holding an aim key
const POWER_SPEED = .06;              // the same for the power, when the aim swings
const REACH = 58;                     // how far from the worm its sight sits
const GRAB = 34;                      // how near the sight or the worm a press takes hold of the aim
const REEL_LATE = 3000;               // ms after a turn's end when its instant replay isn't worth starting any more
const LIVE_MS = 90, RESEND_MS = 3000;
const NS = "http://www.w3.org/2000/svg";

let root, wrap, canvas, cx, front, back, L, cam, hud, tray, sheet, pad, msgEl, ctx, G, raf = 0;
let seen, anim, ctl, remote, fx, prefs, shownKey, mask, theme, wormEls, sea, lastNow, hold, words, labelled, tape, homer, drawn;

export const view = {
  keep: true,   // the walk not sent yet and the replay outlive a change of language: render changes the texts
  mount(stage, c) {
    ctx = c;
    G = null; seen = anim = ctl = remote = shownKey = null; fx = []; wormEls = []; hold = {}; words = labelled = tape = homer = null; sea = H; lastNow = 0;
    prefs = {};                       // each seat's last weapon, fuse, elevation and power set, kept between turns
    theme = -1;
    root = el("div", "mn"); root.tabIndex = 0;
    wrap = el("div", "mn-wrap");
    back = svg("mn-back"); front = svg("mn-front");
    canvas = el("canvas", "mn-land"); canvas.width = W; canvas.height = H; cx = canvas.getContext("2d");
    L = Object.fromEntries(["trail", "shots", "worms", "aim", "sea", "fx"].map(k => [k, group(front)]));
    hud = el("div", "mn-hud ui-scale"); msgEl = el("div", "mn-msg");
    const zoom = el("div", "mn-zoom ui-scale");
    wrap.append(back, canvas, front, hud, zoom, msgEl);
    tray = el("div", "mn-tray ui-scale");
    pad = el("div", "mn-pad");
    sheet = el("div", "mn-sheet"); sheet.hidden = true;
    root.append(wrap, sheet, tray, pad);
    stage.append(root);
    if (!c.quiet) ready();
    cam = look(front, [back, front], canvas, { grab: grabAim, tap });
    for (const [k, label, fn] of [["−", "−", () => cam.zoom(1 / 1.3)], ["+", "+", () => cam.zoom(1.3)], ["c", buttonSvg("center", "mn-ico"), () => cam.follow()]]) {
      const b = el("button", "ghost small"); b.type = "button"; b.innerHTML = label; b.dataset.k = k;
      b.addEventListener("click", fn); zoom.append(b);
    }
    buildPad();
    root.addEventListener("keydown", key); root.addEventListener("keyup", key);
    root.addEventListener("focusout", e => { if (!root.contains(e.relatedTarget)) letGo(); });
    for (const box of [tray, sheet]) box.addEventListener("click", chosen);
  },
  render(g, c) {
    ctx = c;
    const was = G;
    G = g;
    if (g.theme !== theme || !was || was.seed0 !== g.seed0) scenery();
    if (seen !== g.n) {
      seen = g.n;
      if (anim && anim.tv) anim.tv.close(true);
      if (homer) { homer.close(); homer = null; }
      // Only an action that follows on from the game this view last had can be played again.
      if (was && was.seed0 === g.seed0 && g.n === was.n + 1 && g.last && ctx.now() - g.at < g.dur + 1500) startReplay(was, g);
      else { anim = tape = null; showLand(g); sea = g.water; }
      if (!was || was.at !== g.at) { ctl = null; remote = null; closeSheet(); }
    }
    if (labelled !== language() + !!g.swing) label();
    drawTray();
    if (myTurn() && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
  live(seat, d) {
    if (!G || seat !== G.turn || !d || ![d.x, d.y, d.a].every(Number.isFinite) || d.n !== G.n) return;
    remote = { x: d.x, y: d.y, f: d.f < 0 ? -1 : 1, a: Math.round(d.a), w: WEAPONS[d.w] ? d.w : null, p: Number(d.p) || 0 };
    if (G.swing && d.h >= 0 && Number.isFinite(d.h)) { remote.h = d.h; remote.at = ctx.now(); }
  },
  busy: () => !!anim,
};

function svg(cls) {
  const s = document.createElementNS(NS, "svg");
  s.classList.add(cls);
  s.setAttribute("preserveAspectRatio", "none");
  return s;
}

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const mySeat = () => { const s = G ? turnOf(G) : -1; return s >= 0 && ctx.mine.includes(s) ? s : -1; };
const myTurn = () => mySeat() >= 0 && !anim;

// ---- The land -------------------------------------------------------------------------------------

function scenery() {
  theme = G.theme;
  const c = THEMES[theme].colors;
  wrap.style.background = c.sky;
  let d = `M-2000 ${H + 900}V430`;
  for (let x = -2000; x <= W + 2000; x += 200) d += `Q${x + 100} ${300 + (x / 200 % 3) * 40} ${x + 200} 430`;
  back.innerHTML = `<path d="${d}V${H + 900}z" fill="${c.far}"/>`;
  L.sea.innerHTML = "";
  for (const [k, y] of [[.55, 0], [.8, 7]]) {
    let w = `M-2040 ${H + 1500}V${y}`;
    for (let x = -2040; x < W + 2000; x += 40) w += `q10-5 20 0t20 0`;
    group(L.sea, `<path d="${w}V${H + 1500}z" fill="${c.water}" opacity="${k}"/>`);
  }
}

function showLand(g) {
  const k = landKey(g);
  if (k === shownKey) return;
  shownKey = k;
  mask = landOf(g).slice();
  cx.clearRect(0, 0, W, H);
  paint(cx, mask, baseOf(g), THEMES[g.theme].colors);
}
function dig(x, y, r) {
  carve(mask, x, y, r);
  paint(cx, mask, baseOf(G), THEMES[G.theme].colors, x - r - 4, y - r - 4, x + r + 5, y + r + 5);
}

// ---- Playing an action again ------------------------------------------------------------------------

function startReplay(was, g) {
  showLand(was);
  const rec = { frames: [], events: [] };
  play(was, g.last, g.at, rec);
  // The walk was seen as it happened, unless a computer took it.
  anim = { ...rec, first: g.last.show ? 0 : rec.walked, done: rec.events.length, next: 0, start: ctx.now(), seat: was.turn, worm: was.cur[was.turn], w: g.last.w, dir: g.last.a };
  while (anim.next < rec.events.length && rec.events[anim.next].at < anim.first) anim.next++;
  anim.was = was; anim.cool = cool(was, rec);
  if (g.last.w) prefs[was.turn] = { ...prefs[was.turn], w: g.last.w };
  // Kept for the instant replay, once the turn is over.
  if (g.reel && g.reel.n === g.n) tape = { was, a: g.last, n: g.n, ...rec };
  cam.follow();
}

// The turn's instant replay, if it had one and this device saw it. It's part of `anim`, so the turn waits.
const reelDue = () => tape && G.reel && G.reel.n === tape.n && (G.done || freshTurn(G));
function startReel(now) {
  const m = reelDue() && now - G.at - G.dur < REEL_LATE && momentOf(G.reel.k);
  if (!m) return;
  const { was, a, n, frames, events, walked } = tape, s = scene(was, a, tape), stars = m.who(s), star = stars[0];
  if (!star) return;
  const key = Math.max(0, star.hit);
  const c = cut(frames.length, key, DT), calm = reduced();
  tape = null; words = null;
  anim = { frames, events: events.filter(e => e.k !== "rise"), walked, first: walked, next: 0, start: now, seat: was.turn, worm: was.cur[was.turn], w: a.w, dir: a.a, was, c, star, calm, rolling: false, draw: chalk(frames, star) };
  anim.tv = broadcast(wrap, { g: was, after: G, a, s, m, stars, c, frames, n, reduced: calm, skip: () => endReel(true) });
  wrap.classList.add("mn-reel");
  if (ctx.mine.length && (!document.activeElement || document.activeElement === document.body)) root.focus({ preventScroll: true });
}
// A cool kill (cool.js), from the step its first earthworm is hit.
function startHomer(i) {
  const { cool: c, was, start, first } = anim, from = Math.min(...c.list.map(f => f.from));
  if (i < from) return;
  anim.cool = null;
  if (i > Math.max(...c.list.map(f => f.out))) return;
  homer = homeRun(wrap, { g: was, c, n: G.n, t0: start + (from - first) * DT, reduced: reduced(), quiet: ctx.quiet });
  if (!c.flies) return;
  const [x, y] = c.list[0].at[0];
  fx.push({ e: { k: "crack", x, y: y - BODY }, age: 0 });
  if (!reduced()) cam.shake(7);
}
// Behind the first wipe: the land as it was, less what went off before the film starts.
function rollReel() {
  anim.rolling = true;
  shownKey = null; showLand(anim.was); sea = anim.was.water; fx = [];
  for (; anim.next < anim.events.length && anim.events[anim.next].at <= anim.c.from; anim.next++) { const e = anim.events[anim.next]; if (e.k === "boom") dig(e.x, e.y, e.r); }
}
function endReel(skipped) {
  if (!anim || !anim.tv) return;
  anim.tv.close(skipped);
  wrap.classList.remove("mn-reel");
  anim = null; fx = []; shownKey = null; showLand(G); drawTray(); ctx.redraw();
}
// The picture between two steps, for the slow motion.
function between(a, b, k) {
  const mix = (p, q) => p + (q - p) * k;
  return {
    worms: a.worms.map((p, i) => { const q = b.worms[i]; return p[5] || q[5] ? p : [mix(p[0], q[0]), mix(p[1], q[1]), ...p.slice(2)]; }),
    shots: a.shots.map((p, i) => { const q = b.shots[i]; return a.shots.length === b.shots.length && q.pic === p.pic ? { ...p, x: mix(p.x, q.x), y: mix(p.y, q.y) } : p; }),
  };
}

// What each event of the simulation shows: how long, and its picture at k = 0..1 of that. `start` does
// something once.
const text = (x, y, s, fill, size) => `<text x="${x}" y="${y}" style="font-size:${size}px" fill="${fill}" class="mn-num">${s}</text>`;
const FX = {
  boom: {
    ms: 420, start: e => { dig(e.x, e.y, e.r); if (!anim || !anim.calm) cam.shake(e.r / 9); if (!ctx.quiet) shake(Math.min(1, e.r / 60), .5, 120 + e.r * 3); },
    draw: (e, k) => `<circle cx="${e.x}" cy="${e.y}" r="${e.r * (.5 + .6 * k)}" fill="#f2b632" opacity="${1 - k}"/><circle cx="${e.x}" cy="${e.y}" r="${e.r * (.3 + .4 * k)}" fill="#fff3cf" opacity="${1 - k}"/>`,
  },
  hurt: { ms: 1300, draw: (e, k) => text(e.x, e.y - 34 - 22 * k, "−" + e.n, G.players[e.team].color, 15) },
  splash: { ms: 600, draw: (e, k) => [-1, 0, 1].map(d => `<circle cx="${e.x + d * 16 * k}" cy="${e.y - (d ? 26 : 40) * k * (1 - k) * 2.4}" r="${(e.worm ? 5 : 3) * (1 - k)}" fill="#fff" opacity=".85"/>`).join("") },
  ray: { ms: 180, draw: (e, k) => `<path d="M${e.x} ${e.y}L${e.x2} ${e.y2}" stroke="#fff3cf" stroke-width="2" opacity="${1 - k}"/>` },
  crack: { ms: 520, draw: (e, k) => { const s = Math.min(1, k * 6) / cam.scale(); return `<g transform="translate(${e.x} ${e.y}) scale(${s}) rotate(-8)" opacity="${Math.min(1, 3 - 3 * k)}"><path d="M0-52 12-26 40-40 32-14 66-6 34 8 46 34 16 24 4 50-10 26-38 40-30 12-64 6-34-10-48-36-16-26z" fill="#fff" stroke="#d6453d" stroke-width="4"/><text y="8" style="font-size:24px" fill="#d6453d" class="mn-num">${tx("CRACK!")}</text></g>`; } },
  swing: { ms: 1, draw: () => "" },   // the bat itself: holding()
  puff: { ms: 500, draw: (e, k) => `<circle cx="${e.x}" cy="${e.y}" r="${6 + 16 * k}" fill="none" stroke="#7a4fb0" stroke-width="${4 * (1 - k)}"/>` },
  rise: { ms: 1, start: () => say(tx("The sea rises!")), draw: () => "" },
};
const say = t => { words = { t, at: ctx.now() }; };

function playEvents(i) {
  while (anim.next < anim.events.length && anim.events[anim.next].at <= i) {
    const e = anim.events[anim.next++];
    if (FX[e.k].start) FX[e.k].start(e);
    fx.push({ e, age: 0 });
  }
}

// ---- My turn --------------------------------------------------------------------------------------

function takeControl() {
  const seat = mySeat(), p = prefs[seat] ||= { w: "bazooka", f: 3, up: 100 };
  p.f ||= 3; p.up ??= 100; p.pow ??= 60;
  if (G.swing) p.up = swingAt(0);
  const w = world(G, landOf(G)), me = wormAt(w, seat, G.cur[seat]);
  ctl = { seat, p, w, me, hp: me.hp, walk: [], steps: 0, late: 0, power: 0, held: 0, spot: null, sent: 0, told: 0 };
  if (G.using) p.w = G.using;
  if (!ammoOf(G, seat, p.w) && !G.using) p.w = "bazooka";
  hold = {};
  if (G.phase === "aim" && !G.using) { cam.follow(); if (ctx.mine.length > 1) say(tx("{name}'s turn", { name: G.players[seat].name })); else say(tx("Your turn")); }
  drawTray();
}

const direction = (up, f) => { const a = (up % DIRS + DIRS) % DIRS; return f < 0 ? mirror(a) : a; };
const legal = () => G.phase === "aim" && ctl && !ctl.sent && !ctl.me.air;

function step(code) {
  const c = ctl;
  // Standing still changes nothing, so it isn't kept.
  if (!c.me.air && code === IDLE) return;
  const n = c.walk.length, more = n && c.walk[n - 2] === code;
  // A walk as long as the rules take goes no further, but a fall still ends (as the rules have it).
  c.full ||= c.steps >= legsLeft(G) || !more && n >= MAX_LEGS * 2;
  if (c.full && !c.me.air) return;
  if (!c.full) { if (more) c.walk[n - 1]++; else c.walk.push(code, 1); c.steps++; }
  stepWorm(c.w, c.me, code);
  if (code !== IDLE) { cam.follow(); if (G.phase === "aim") c.spot = null; }
}

function control(now, dt) {
  if (!ctl) takeControl();
  const c = ctl;
  if (c.sent) { if (now - c.sent > RESEND_MS) c.sent = 0; return; }
  if (now >= G.until) { if (c.power && legal()) fire(); else end(); return; }
  c.late = Math.min(c.late + dt, 12 * DT);
  while (c.late >= DT) {
    c.late -= DT;
    // Only the sight turns while the shot charges.
    const go = c.power ? IDLE : hold.leap || (hold.left ? LEFT : hold.right ? RIGHT : IDLE);
    step(c.me.air ? IDLE : go);
    hold.leap = 0;
    if (c.me.gone || c.me.hp < c.hp && !c.me.air) return end();
  }
  const turn = (hold.up ? 1 : 0) - (hold.down ? 1 : 0);
  if (turn) { hold.turned = (hold.turned || 0) + dt; aimBy(turn * dt * Math.min(1, .2 + hold.turned / 600)); } else hold.turned = 0;
  if (c.power && G.swing) c.p.up = swingAt(c.held += dt);
  else if (c.power) { c.power = Math.min(100, c.power + dt * 100 / CHARGE_MS); if (c.power >= 100) fire(); }
}
// Turns the sight for so many ms: elevation runs from straight down (−quarter) to straight up. An aim that
// swings gets its power set instead, until it's swinging.
function aimBy(ms) {
  if (G.swing) setPower(ctl.p.pow + ms * POWER_SPEED);
  else ctl.p.up = Math.max(-DIRS / 4, Math.min(DIRS / 4, ctl.p.up + ms * TURN_SPEED));
}
function setPower(v) {
  if (ctl.power || !charges(ctl.p.w)) return;
  ctl.p.pow = Math.max(1, Math.min(100, v));
  drawTray();
}
// The power to show: what it has charged to, or, set beforehand, always.
const powerNow = () => !G.swing ? ctl.power : charges(ctl.p.w) ? Math.round(ctl.p.pow) : 0;
// Not firing after all.
function calm() {
  if (!ctl) return;
  ctl.power = 0;
  if (G.swing && !ctl.sent) ctl.p.up = swingAt(0);
}

function send(a) {
  ctl.sent = ctx.now(); ctl.power = 0;
  closeSheet();
  ctx.act({ ...a, walk: ctl.walk }, ctl.seat);
}
const end = () => { if (ctl && !ctl.sent) send({ t: "end" }); };

function press() {
  if (!myTurn() || !legal() || ctl.power) return;
  const { p, spot } = ctl;
  if (targets(p.w) && !spot) return say(tx("Pick a spot on the map first"));
  if (G.swing && aims(p.w)) startSwing(); else if (charges(p.w)) ctl.power = 1; else fire();
}
function startSwing() {
  const { p, me } = ctl, far = charges(p.w) ? reachOf(p.pow / 100) + 90 : 0;
  ctl.held = 0; p.up = swingAt(0);
  ctl.power = charges(p.w) ? Math.round(p.pow) : 100;
  // Where it's likely to land has to be in the picture, a little behind the worm included, if it isn't.
  const back = 60 + far * .15, ends = [me.x - me.f * back, me.x + me.f * far];
  ctl.box = null; ctl.span = [Math.min(...ends), Math.max(...ends)];
  if (!cam.reaches(far)) ctl.box = framed();
}
// The camera's [middle, width and height] to take in all that a swing spans, and any landing further off.
const framed = ([l, r] = ctl.span) => [[(l + r) / 2, ctl.me.y - 60], [r - l, 420]];
function widen({ x, r }) {
  const [a, b] = ctl.span;
  if (x - r >= a && x + r <= b) return;
  ctl.span = [Math.min(a, x - r - 20), Math.max(b, x + r + 20)];
  ctl.box = framed();
}
// The rough idea of where the shot would land, worked out again only when the aim has moved.
function idea() {
  const { w, me, p, power } = ctl, key = `${G.n}/${p.up}/${power}/${p.w}/${p.f}/${me.x}/${me.y}/${me.f}`;
  if (!G.swing || !power) return null;
  if (ctl.ideaKey !== key) {
    ctl.ideaKey = key;
    ctl.idea = guess(w, me, shotOf({ w: p.w, a: direction(p.up, me.f), p: power, f: p.f }), G.seed + G.n);
    if (ctl.idea && ctl.idea.area) widen(ctl.idea.area);
  }
  return ctl.idea;
}
function release() { if (ctl && ctl.power) fire(); }
function fire() {
  if (!legal()) return;
  const { p, me, spot, power } = ctl, a = { t: "fire", w: p.w };
  if (aims(p.w)) a.a = direction(Math.round(p.up), me.f);
  if (charges(p.w)) a.p = Math.max(1, Math.min(100, Math.round(power)));
  if (WEAPONS[p.w].fuse) a.f = p.f;
  if (targets(p.w)) Object.assign(a, spot);
  send(a);
}

// A press on the map: near the worm or its sight it takes hold of the aim, elsewhere it moves the map.
function grabAim(x, y) {
  if (!myTurn() || !ctl || !legal() || !aims(ctl.p.w)) return null;
  const { me, p } = ctl, [dx, dy] = dirOf(direction(Math.round(p.up), me.f)), near = (a, b) => Math.hypot(a - x, b - y) < GRAB / Math.min(1, cam.scale());
  if (!near(me.x, me.y - BODY) && !near(me.x + dx * sightAt(p.w, powerNow()), me.y - 9 + dy * sightAt(p.w, powerNow()))) return null;
  return (x, y) => {
    if (!ctl || !legal() || G.swing && ctl.power) return;
    const vx = x - ctl.me.x, vy = ctl.me.y - 9 - y;
    if (Math.hypot(vx, vy) < 12) return;
    if (G.swing) { if (vx * ctl.me.f < 0) step(TURN); setPower((Math.hypot(vx, vy) - NEAREST) / PER_POWER); }
    else sightTo(vx, vy);
  };
}
// The sight toward (vx, vy), up being positive, and the worm turned that way.
function sightTo(vx, vy) {
  if (vx * ctl.me.f < 0) step(TURN);
  ctl.p.up = Math.atan2(vy, Math.abs(vx)) / 2 / Math.PI * DIRS;
}

function tap(x, y) {
  root.focus({ preventScroll: true });
  if (!myTurn() || !ctl || !legal() || !targets(ctl.p.w)) return;
  x = Math.round(Math.max(0, Math.min(W - 1, x))); y = Math.round(Math.max(0, Math.min(H - 1, y)));
  if (WEAPONS[ctl.p.w].kind === "teleport") {
    // The nearest height it fits at.
    const m = landOf(G), ok = v => v < G.water && fits(m, x, v), at = Array.from({ length: 80 }, (_, i) => y + (i % 2 ? 1 : -1) * Math.ceil(i / 2)).find(ok);
    if (at === undefined || at < 0) return say(tx("It doesn't fit there"));
    y = at;
  }
  ctl.spot = { x, y };
}

// ---- Keys, buttons and the picker -------------------------------------------------------------------

const leap = code => on => { if (on) hold.leap = code; };
const held = k => on => { hold[k] = on; };
// Everything a key (keys.js) or a button does, with whether it's down: one entry per control.
export const DO = {
  left: held("left"), right: held("right"), up: held("up"), down: held("down"),
  jump: leap(HOP), flip: leap(BACKFLIP),
  fire: on => on ? press() : release(),
  end: on => on && ctl && !ctl.me.air && myTurn() && end(),
  next: on => on && cycle(1), prev: on => on && cycle(-1),
  picker: on => on && toggleSheet(),
  ...Object.fromEntries(FUSES.map(f => ["fuse" + f, on => { if (on && ctl && myTurn()) { ctl.p.f = f; drawTray(); } }])),
};
function key(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // A focused button keeps its own space and enter.
  if (e.target !== root && (e.key === " " || e.key === "Enter")) return;
  const k = keyOf(e), down = e.type === "keydown";
  if (!KEYS[k] || mySeat() < 0) return;
  root.classList.add("mn-typing");         // there is a keyboard, whatever the screen: show the guide
  e.preventDefault();
  if (!down || !e.repeat) DO[KEYS[k]](down);
}
function letGo() { hold = {}; calm(); }

function buildPad() {
  const b = k => `<button type="button" data-do="${k}" class="mn-${k}">${buttonSvg(k, "mn-sign")}</button>`;
  pad.innerHTML = `${b("left")}${b("right")}<span>${b("jump")}${b("flip")}</span><span>${b("up")}${b("down")}</span>${b("fire")}`;
  for (const n of pad.querySelectorAll("button")) {
    const f = DO[n.dataset.do];
    n.addEventListener("pointerdown", e => { e.preventDefault(); n.setPointerCapture(e.pointerId); n.classList.add("on"); f(true); });
    for (const t of ["pointerup", "pointercancel"]) n.addEventListener(t, () => {
      n.classList.remove("on");
      // The phone took the touch away: no reason to let a swing go.
      if (t === "pointercancel" && n.dataset.do === "fire" && G && G.swing) calm(); else f(false);
    });
    n.addEventListener("contextmenu", e => e.preventDefault());
  }
}
// What each button is called, by its data-do or, for the map's, its data-k.
const NAMES = {
  left: () => tx("Walk left"), right: () => tx("Walk right"), jump: () => tx("Jump"), flip: () => tx("Backflip"), up: () => G.swing ? tx("More power") : tx("Aim up"), down: () => G.swing ? tx("Less power") : tx("Aim down"), fire: () => tx("Fire"),
  "−": () => tx("Zoom out"), "+": () => tx("Zoom in"), c: () => tx("Follow the action"),
};
function label() {
  labelled = language() + !!G.swing;
  closeSheet();
  for (const b of root.querySelectorAll(".mn-pad button, .mn-zoom button")) {
    b.title = NAMES[b.dataset.do || b.dataset.k]();
    b.setAttribute("aria-label", b.title);
  }
}

const can = k => ctl && G.phase === "aim" && (G.using ? G.using === k : ammoOf(G, ctl.seat, k) !== 0);
function choose(k) { if (!can(k) || ctl.power || ctl.sent) return; ctl.p.w = k; ctl.spot = null; drawTray(); }
function cycle(by) {
  if (!ctl || G.using) return;
  let i = WEAPON_KEYS.indexOf(ctl.p.w);
  do i = (i + by + WEAPON_KEYS.length) % WEAPON_KEYS.length; while (!can(WEAPON_KEYS[i]));
  choose(WEAPON_KEYS[i]);
}
function chosen(e) {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.w) { choose(b.dataset.w); closeSheet(); }
  else if (b.dataset.do) DO[b.dataset.do](true);
  root.focus({ preventScroll: true });
}
const closeSheet = () => { sheet.hidden = true; };
function toggleSheet() {
  if (!ctl || G.phase !== "aim" || G.using) return closeSheet();
  sheet.hidden = !sheet.hidden;
  sheet.style.bottom = root.clientHeight - wrap.offsetHeight + 4 + "px";   // clear of the tray, however tall
  const left = k => { const n = ammoOf(G, ctl.seat, k); return n < 0 ? "∞" : n; };
  sheet.innerHTML = WEAPON_KEYS.map(k => `<button type="button" data-w="${k}" class="mn-w${k === ctl.p.w ? " on" : ""}" ${can(k) ? "" : "disabled"}>${itemSvg(k, "mn-big")}<span>${tr(WEAPONS[k].name)}</span><small>${left(k)}</small></button>`).join("");
}
// What the key guide depends on (keys.js), and the part of it that changes without anything else redrawing the tray.
const situation = () => ({ w: ctl.p.w, aiming: G.phase === "aim", using: !!G.using, swing: !!G.swing, firing: !!ctl.power, spot: !!ctl.spot });
const passing = () => !ctl ? "" : `${!!ctl.power}/${!!ctl.spot}`;
const MAC = typeof navigator !== "undefined" && /^Mac/.test(navigator.platform);
function drawTray() {
  drawn = passing();
  const keys = () => `<div class="mn-keys mn-guide pad-swap">${guideHtml(situation(), MAC)}</div>`;
  const on = myTurn() && ctl, html = !on ? "" : G.phase === "aim"
    ? `<button type="button" data-do="picker" class="mn-w on" title="${tx("Choose a weapon")}">${itemSvg(ctl.p.w, "mn-ico")}<span>${G.using ? tx("{weapon} ({n} more)", { weapon: tr(WEAPONS[ctl.p.w].name), n: G.left }) : tr(WEAPONS[ctl.p.w].name)}</span></button>${keys()}<span class="mn-sets">`
      + (WEAPONS[ctl.p.w].fuse ? `<span class="mn-fuse">${FUSES.map(f => `<button type="button" data-do="fuse${f}" class="${f === ctl.p.f ? "on" : ""}" title="${tx("{n} second fuse", { n: f })}">${f}</button>`).join("")}<small>s</small></span>` : "")
      + (G.swing && charges(ctl.p.w) ? `<span class="mn-power" title="${tx("Power")}"><small>${tx("Power")}</small><i style="--p:${powerNow()}%"></i><b>${powerNow()}</b></span>` : "")
      + `</span><button type="button" data-do="end" class="ghost small mn-end">${tx("Skip")}</button>`
    : `<b>${tx("Get away!")}</b>${keys()}<button type="button" data-do="end" class="ghost small mn-end">${tx("Done")}</button>`;
  if (tray.dataset.html !== html) { tray.dataset.html = html; tray.innerHTML = html; }
  // The tray keeps the most lines it has needed at this width, so the map doesn't change size with each weapon and turn.
  const room = tray.clientWidth + language();
  if (tray.clientWidth && tray.dataset.room !== room) { tray.dataset.room = room; tray.style.minHeight = ""; }
  if (tray.offsetHeight) tray.style.minHeight = tray.offsetHeight + "px";
  root.classList.toggle("mn-mine", mySeat() >= 0);
  root.classList.toggle("mn-set", !!(on && G.swing && !charges(ctl.p.w)));   // no power to set
}

// ---- Drawing --------------------------------------------------------------------------------------

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), dt = Math.max(0, Math.min(250, now - (lastNow || now)));
  lastNow = now;
  let shown = null, rate = 1;             // rate: how fast the film runs
  if (anim && anim.tv) {
    const ms = now - anim.start, c = anim.c;
    anim.tv.at(ms);
    if (ms >= c.ms) endReel(false);
    else if (ms >= WIPE / 2) {
      let i;
      [i, rate] = c.at(ms);
      const cutTo = !anim.rolling;
      if (cutTo) rollReel();
      playEvents(i);
      const at = n => anim.frames[Math.max(0, Math.min(anim.frames.length - 1, n))];
      anim.i = i; anim.cutTo = cutTo;
      shown = between(at(Math.floor(i)), at(Math.floor(i) + 1), i - Math.floor(i));
    }
  } else if (anim) {
    const i = anim.first + Math.floor((now - anim.start) / DT);
    anim.i = i;
    playEvents(Math.min(i, anim.frames.length));
    if (anim.cool) startHomer(i);
    // A home run has its call to itself for a beat before a replay or the result.
    if (i >= anim.frames.length && homer && (G.done || reelDue()) && (i - homer.out) * DT < BEAT) { playEvents(Infinity); shown = anim.frames[anim.frames.length - 1]; }
    else if (i >= anim.frames.length) { playEvents(Infinity); anim = null; startReel(now); if (!anim) { showLand(G); drawTray(); ctx.redraw(); } }
    else shown = anim.frames[i];
  }
  if (homer && !homer.at(now)) homer = null;
  if (myTurn()) { control(now, dt); if (drawn !== passing()) drawTray(); }
  tell(now);
  draw(shown, now, dt, rate);
  raf = requestAnimationFrame(frame);
}

// Where my worm is and what it's up to, for the other devices.
function tell(now) {
  if (!ctl || ctl.sent || anim || now - ctl.told < LIVE_MS) return;
  const { me, p, power, held } = ctl, d = { n: G.n, x: Math.round(me.x), y: Math.round(me.y), f: me.f, a: Math.round(p.up), w: p.w, p: Math.round(powerNow()), ...(G.swing && power && { h: Math.round(held) }) }, key = JSON.stringify(d);
  if (key === ctl.last) return;
  ctl.last = key; ctl.told = now;
  ctx.live(d, ctl.seat);
}

function draw(shown, now, dt, rate) {
  const g = G, on = turnOf(g);
  // The worms: from the replay, else where the game has them, the one on turn where it has walked to.
  const mine = !anim && ctl, out = !anim && !mine && remote;
  // A home run is seen from the stand, the whole flight in the picture, or from close by if nothing flies,
  // until a moment after it ends.
  const live = homer && anim && !anim.tv && shown && (anim.i - homer.out) * DT < BEAT, wide = live && homer.flies;
  let who = null, k = 0;
  g.worms.forEach((team, t) => team.forEach((b, i) => {
    const flown = wide && homer.list.find(f => f.k === k && anim.i >= f.from), e = wormEls[k] ||= group(L.worms), acting = anim ? anim.seat === t && anim.worm === i : on === t && g.cur[t] === i;
    let x = b.x, y = b.y, hp = b.hp, f = b.f, gone = b.hp <= 0, air = false;
    if (shown) [x, y, hp, f, air, gone] = shown.worms[k];
    else if (acting && mine) ({ x, y, hp, f, air } = ctl.me);
    else if (acting && out) ({ x, y, f } = out);
    k++;
    const look = `${g.players[t].color}/${gone}/${hp}`;
    if (e.dataset.look !== look) {
      e.dataset.look = look;
      e.innerHTML = gone ? "" : `<g>${worm(g.players[t].color)}</g><text y="-24" class="mn-hp" fill="${g.players[t].color}">${hp}</text>`;
    }
    if (gone) return;
    put(e, x, y + 1);
    const fly = flown && flier(flown, anim.i, cam.scale(), reduced());
    e.firstChild.setAttribute("transform", (fly ? `translate(0 ${-BODY}) rotate(${fly.turn}) scale(${fly.size}) translate(0 ${BODY}) ` : "") + `scale(${f < 0 ? -1 : 1} 1)${air ? " rotate(-14)" : ""}`);
    e.lastChild.style.display = fly ? "none" : "";
    if (acting) who = { x, y, f, el: e };
  }));
  while (wormEls.length > k) wormEls.pop().remove();
  if (who) L.worms.append(who.el);

  const shots = shown ? shown.shots : [];
  L.shots.innerHTML = shots.map(s => {
    const deg = s.pic !== "rocket" ? s.x * 4 % 360 : Math.atan2(s.vy, s.vx) * 180 / Math.PI;
    return `<g transform="translate(${s.x} ${s.y})"><g transform="rotate(${deg})">${item(s.pic, 13)}</g>${s.left ? text(0, -12, Math.ceil(s.left * DT / 1000), "#fff", 11) : ""}</g>`;
  }).join("") + (g.charge && !anim ? `<g transform="translate(${g.charge[0]} ${g.charge[1] - 6})">${item(g.using, 14)}</g>` : "");

  L.aim.innerHTML = who && !anim ? sight(who, mine ? { a: ctl.p.up, w: ctl.p.w, p: powerNow(), spot: ctl.spot, idea: idea() } : out && theirs(out, now), now) : shown && who && anim.w ? holding(who, anim) : "";

  sea += (g.water - sea) * (anim ? 0 : Math.min(1, dt / 400));
  put(L.sea.children[0], now / 60 % 40, sea); put(L.sea.children[1], -now / 40 % 40, sea);

  for (const f of fx) f.age += dt * rate;
  fx = fx.filter(f => f.age < FX[f.e.k].ms);
  L.fx.innerHTML = fx.map(f => FX[f.e.k].draw(f.e, f.age / FX[f.e.k].ms)).join("");

  // The camera goes with what's flying, then with where something went off, then with the worm.
  const boom = fx.findLast(f => f.e.k === "boom" || f.e.k === "hurt");
  const at = shots.length ? shots[Math.floor(shots.length / 2)] : boom ? boom.e : who;
  const reel = anim && anim.rolling && shown;
  if (reel) {
    // The instant replay closes in on its star.
    const [x, y] = shown.worms[anim.star.k], ms = now - anim.start, { slow } = anim.c, near = ms > slow - 500;
    cam.move(near || !at ? [x, y - 20] : [at.x, at.y - 20], anim.cutTo ? Infinity : dt, anim.calm ? 1 : ms > slow ? 1.9 : 1.15);
    L.trail.innerHTML = anim.draw(anim.i, x, y - 7, ms > slow ? anim.calm ? 1 : (ms - slow) / 500 : 0);
  } else if (wide) {
    const [x, y, ...box] = homer.box;
    cam.move([x, y], reduced() ? Infinity : dt, box);
    L.trail.innerHTML = trail(homer.list, anim.i, cam.scale());
  } else if (live) {
    const [{ from, at }] = homer.list, [x, y] = at[Math.max(0, Math.min(at.length - 1, anim.i - from))];
    cam.move([x, Math.min(y, g.water) - 20], reduced() ? Infinity : dt, NEAR);
  } else {
    if (mine && ctl.power && ctl.box) cam.move(ctl.box[0], reduced() ? Infinity : dt, ctl.box[1]);
    else if (mine && ctl.eye && ctl.spot && !anim) cam.move([ctl.eye.x, ctl.eye.y], dt);
    else cam.move(at && [at.x, at.y - 20], dt);
    if (L.trail.firstChild) L.trail.innerHTML = "";
  }
  drawHud(now);
}

// The worm's weapon in its grip, turned where it aims (a: elevation).
const grip = (who, w, a, k = 1) => `<g transform="translate(${who.x} ${who.y - 7}) scale(${who.f < 0 ? -1 : 1} 1) rotate(${-a / DIRS * 360 * k}) translate(7 0)">${item(w, 15)}</g>`;
// How far from the worm the sight sits: further out for more power, when that is set beforehand.
const NEAREST = 20, PER_POWER = .55;
const sightAt = (w, p) => G.swing && charges(w) ? NEAREST + p * PER_POWER : REACH;
// Someone else's sight; between messages it swings on by itself, though not for long.
const theirs = (s, now) => s.h === undefined ? s : { ...s, a: swingAt(s.h + Math.max(0, Math.min(4 * LIVE_MS, now - s.at))) };
// More or less where a shot would land.
function rough({ dots, area }) {
  const k = 1 / Math.min(1, cam.scale());
  return (area ? `<circle cx="${area.x}" cy="${area.y}" r="${area.r}" class="mn-area"/>` : "")
    + dots.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${2.4 * k}" class="mn-dots" opacity="${1 - i / dots.length * .8}"/>`).join("");
}
function sight(who, s, now) {
  const arrow = `<path d="M-6-44h12l-6 8z" transform="translate(${who.x} ${who.y - 2 + Math.sin(now / 160) * 3})" fill="${G.players[G.turn].color}" stroke="#fff" stroke-width="1"/>`;
  if (G.phase !== "aim" || !s || !s.w) return arrow;
  if (!aims(s.w)) {
    const p = s.spot;
    return arrow + grip(who, s.w, 0) + (p ? `<path d="M${p.x - 12} ${p.y}h24M${p.x} ${p.y - 12}v24" class="mn-cross"/><circle cx="${p.x}" cy="${p.y}" r="8" class="mn-cross"/>` : "");
  }
  const [dx, dy] = dirOf(direction(Math.round(s.a), who.f)), x = who.x, y = who.y - 9;
  const dots = s.p ? Array.from({ length: Math.ceil(s.p / 9) }, (_, i) => `<circle cx="${x + dx * (12 + i * 5)}" cy="${y + dy * (12 + i * 5)}" r="${2 + i * .45}" fill="${i > 7 ? "#d6453d" : "#f2b632"}"/>`).join("") : "";
  const far = sightAt(s.w, s.p), X = x + dx * far, Y = y + dy * far;
  return arrow + (s.idea ? rough(s.idea) : "") + dots + grip(who, s.w, s.a) + `<circle cx="${X}" cy="${Y}" r="6" class="mn-cross"/><path d="M${X - 9} ${Y}h5M${X + 4} ${Y}h5M${X} ${Y - 9}v5M${X} ${Y + 4}v5" class="mn-cross"/>`;
}
// During the replay: the weapon in hand for a moment, a bat swung through.
function holding(who, a) {
  const i = a.i - a.walked;
  if (i > 40 || WEAPONS[a.w].kind === "drop") return "";
  if (WEAPONS[a.w].kind === "bat") return grip(who, a.w, 330 - 390 * Math.max(0, Math.min(1, i / 10)));
  const up = a.dir === undefined ? 0 : who.f < 0 ? mirror(a.dir) : a.dir;
  return grip(who, a.w, up > DIRS / 2 ? up - DIRS : up);
}

function drawHud(now) {
  const g = G, w = g.wind / MAX_WIND, left = g.done ? 0 : Math.max(0, Math.ceil((g.until - now) / 1000)), calm = anim || g.done;
  const span = g.phase === "aim" ? Math.min(left, g.time) : left;
  const wind = `<svg class="mn-wind" viewBox="-32 -8 64 16" role="img" aria-label="${tx("Wind {n}", { n: g.wind })}"><path d="M0-6V6" stroke="currentColor" stroke-width="1"/><path d="M0-3H${26 * w}V3H0z" fill="#4a8fd0"/>${g.wind ? `<path d="M${26 * w}-6 ${26 * w + 6 * Math.sign(w)} 0 ${26 * w} 6z" fill="#4a8fd0"/>` : ""}</svg>`;
  const html = `<b class="${span <= 5 && !calm ? "mn-late" : ""}">${calm ? "" : span}</b><span>${tx("Wind")} ${wind}</span><small>${g.round > SUDDEN ? tx("The sea is rising") : tx("Round {n}", { n: g.round })}</small>`;
  if (hud.dataset.html !== html) { hud.dataset.html = html; hud.innerHTML = html; }
  const t = words && now - words.at < 1500 ? words.t : "";
  if (msgEl.textContent !== t) msgEl.textContent = t;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

const SPOT = 420;    // map units a second, the spot picked with a stick held right out
// What a stick does while it's my turn: (value, seconds).
const STICK = {
  walk(v) { hold.left = v.x < -.4; hold.right = v.x > .4; },
  fine(v, dt) { if (Math.abs(v.y) > .4) aimBy(-Math.sign(v.y) * dt * 500); },
  point(v, dt) {
    if (!legal() || !aims(ctl.p.w)) return;
    if (G.swing) aimBy(-v.y * dt * 1000);
    else if (Math.hypot(v.x, v.y) > .6) sightTo(v.x, -v.y);
  },
  spot(v, dt) {
    if (!legal() || !targets(ctl.p.w) || !v.x && !v.y) return;
    const { x, y } = ctl.spot && ctl.eye || ctl.spot || { x: ctl.me.x, y: ctl.me.y - BODY };
    ctl.eye = { x: Math.max(0, Math.min(W - 1, x + v.x * SPOT * dt)), y: Math.max(0, Math.min(H - 1, y + v.y * SPOT * dt)) };
    cam.follow();
    tap(ctl.eye.x, ctl.eye.y);
  },
};
// What a button does that no key has for its own.
const BUTTON = { ...DO, fuse: on => { if (on && ctl) DO["fuse" + FUSES[(FUSES.indexOf(ctl.p.f) + 1) % FUSES.length]](true); } };
// One control for each thing an entry of keys.js does. What it's called follows the situation, as in the key
// guide, and it goes unmentioned when it would do nothing.
const padControl = c => [...new Set(Object.values(c.pad))].map((does, i) => ({
  on: STICK[does] ? Object.keys(c.pad).find(on => c.pad[on] === does) : Object.keys(c.pad).filter(on => c.pad[on] === does), show: c.show, more: i > 0,
  name: () => {
    if (anim && anim.tv) return c.id === "fire" ? SKIP.name : null;
    if (!myTurn() || !ctl || ctl.sent) return null;
    const s = situation();
    return c.when && !c.when(s) || c.off && c.off(s) ? null : c.label ? c.label(s) : c.name;
  },
  do: STICK[does] ? (_, v, { dt }) => { if (ctl && myTurn()) STICK[does](v, dt); else if (does === "walk") hold.left = hold.right = false; }
    : (_, on, { gone }) => { if (anim && anim.tv) { if (on && does === "fire") endReel(true); } else if (gone) letGo(); else if (!on || myTurn()) BUTTON[does](on); },
}));
view.pad = {
  turns: "any",
  // The weapons are chosen like anything else on the screen.
  when: () => sheet.hidden,
  pick: () => sheet.hidden ? null : ".mn-sheet button",
  back: () => !sheet.hidden && (closeSheet(), true),
  controls: CONTROLS.filter(c => c.pad).flatMap(padControl),
};
