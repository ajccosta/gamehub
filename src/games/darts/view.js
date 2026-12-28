// Darts, played from the throwing line. Drag on the board and the mark follows; take the dart below it,
// pull it back and flick it at the mark. Watching, you stand behind whoever is throwing. The rules say
// where a dart lands; the view only flies it there, and the scores wait for it.
import { variantOf, figure, hintFor, average, CRICKET, FEELS, VISIT } from "./rules.js";
import { nameOf, REACH } from "./board.js";
import { flick, sway, needle, needlePush, verdict } from "./throw.js";
import { scenery, eyeAt, POSES, onBoard, BULL, dart, stuckDart, flying, falling, handOf, thrower, myHand } from "./scene.js";
import { dartPic, markPic } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { onDrag, svgEl, clamp } from "../pool/controls.js";
import { norm } from "../space.js";
import { ready, play } from "../../sound.js";
import { el } from "../../utils.js";
import { scope, who, num } from "../../i18n.js";

const { t, msg, tr } = scope("darts");

const FLY = 430, FALL = 380;               // ms in the air, and down the wall for a miss
const DRAW = 620;                          // the arm going back, for a dart nobody here threw
const HOLD = 520, ENDED = 1250;            // looking at the dart that landed; at the visit's last
const EASE = 170;                          // how slowly the eye follows
const WAIT_MS = 3000;                      // for the host to answer a throw before I may try again
const SEND_MS = 60;                        // between two looks at my aim for the others
const FAR = 70;                            // cm from my eye to the dart in my hand
const TAP = 5;                             // px a finger may slip and still tap

let ctx, G, root, svg, stageEl, trays, slots, popEl, msgEl, layers, show, size = { w: 0, h: 0 };
let shown;                                 // the state the scores are drawn from: the last one whose dart has landed
let marks;                                 // where each seat last aimed: a new visit starts there
let anim, aim, held, remote, waiting, eye, raf = 0, last = 0, sent = 0, off;

const playing = () => G && !G.done && ctx.mine.includes(G.turn) && !G.players[G.turn].computer;
const myThrow = () => playing() && !anim && !waiting;
const feel = () => FEELS[G.feel];
const colorOf = i => G.players[i].color || "#2f6db0";
const sound = name => { if (!ctx.quiet) play(SOUNDS[name]); };

export const view = {
  mount(stage, c) {
    ctx = c; G = null; shown = null; anim = null; held = null; remote = null; waiting = null; eye = null; off = null;
    marks = []; aim = { x: 0, y: 0 };
    if (!c.quiet) ready();
    root = el("div", "dt");
    stageEl = el("div", "dt-room");
    svg = svgEl(null, "svg");
    svg.tabIndex = 0;
    svg.setAttribute("aria-label", t("The board: drag to aim, then pull the dart back and flick it"));
    const room = svgEl(svg, "g");
    show = scenery(room, svgEl);
    layers = Object.fromEntries(["stuck", "mark", "front"].map(k => [k, svgEl(svg, "g", `dt-${k}`)]));
    slots = el("div", "dt-visit ui-scale");
    popEl = el("div", "dt-pop");
    stageEl.append(svg, slots, popEl);
    trays = el("div", "dt-trays");
    msgEl = el("div", "dt-msg ui-scale");
    root.append(trays, stageEl, msgEl);
    stage.append(root);
    onDrag(svg, svg, { start: down, move, end: up });
    svg.addEventListener("keydown", key);
    svg.addEventListener("keyup", keyUp);
    svg.addEventListener("blur", () => { if (held && held.keys) { held = null; wake(); } });
    new ResizeObserver(() => {
      size = { w: stageEl.clientWidth, h: stageEl.clientHeight };
      if (!size.w || !size.h) return;
      svg.setAttribute("viewBox", `${-size.w / 2} ${-size.h / 2} ${size.w} ${size.h}`);
      eye = null;
      wake();
    }).observe(stageEl);
  },

  render(g, c) {
    ctx = c;
    const prev = G;
    G = g;
    if (!prev || prev.n !== g.n || prev.turn !== g.turn || prev.done !== g.done) {
      waiting = null; held = null;
      if (prev && g.last && g.last.n === g.n && prev.n === g.n - 1) launch();
      else { anim = null; shown = g; remote = null; fresh(); }
    } else if (!anim) shown = g;
    words(); wake();
  },
  busy: () => !!anim,
  live(seat, d) {
    if (!G || seat !== G.turn || ctx.mine.includes(seat) || !d || ![d.x, d.y, d.pull].every(Number.isFinite)) return;
    remote = { x: clamp(d.x, -REACH, REACH), y: clamp(d.y, -REACH, REACH), pull: clamp(d.pull, 0, 1), n: G.n };
    wake();
  },
};

function fresh() { if (!G.visit.length) { aim = marks[G.turn] || { x: 0, y: 0 }; off = null; } }

// ---- A dart on its way -------------------------------------------------------------------------------
function launch() {
  const l = G.last, mine = ctx.mine.includes(l.seat) && !G.players[l.seat].computer, seen = mine || (remote && remote.n === l.n - 1);
  const from = mine && off && off.from ? off.from : handOf(0, .2);
  anim = { l, mine, from, before: shown, t0: ctx.now() + (seen ? 0 : DRAW), stage: 0 };
  if (mine) { const v = verdict(l); off = { ...v, n: l.n }; } else off = null;
  remote = null;
}
// Plays what's due of it, and says how far it is.
function progress(now) {
  const { l } = anim, ms = now - anim.t0, land = FLY + (l.stuck ? 0 : FALL);
  if (ms >= 0 && anim.stage < 1) { anim.stage = 1; sound("throw"); }
  if (ms >= FLY && anim.stage < 2) {
    anim.stage = 2;
    sound(l.stuck ? "stick" : "drop");
    if (l.end === "bust") sound("bust"); else if (l.end === "leg" || l.end === "game") sound("won");
    shown = G; anim.landed = true;
    pop(); words();
  }
  if (ms >= land + (l.end ? ENDED : HOLD)) {
    anim = null;
    popEl.classList.remove("on");
    fresh(); words();
    ctx.redraw();
  }
  return ms;
}
const CALLS = { bust: () => t("Bust!"), leg: () => t("Leg won!"), game: () => t("Game shot!"), visit: l => num(l.total) };
function pop() {
  const { l } = anim;
  // What a visit came to is only worth calling where it's what counts.
  const call = l.end === "visit" && !variantOf(G).counted ? null : CALLS[l.end];
  popEl.textContent = call ? call(l) : nameText(l.bed);
  popEl.classList.toggle("small", !call);
  popEl.classList.remove("on"); void popEl.offsetWidth; popEl.classList.add("on");
}
const nameText = b => b.n === 25 && b.m === 2 ? t("Bull") : nameOf(b);

// ---- Drawing the room ----------------------------------------------------------------------------------
function wake() { if (!raf && root) { last = 0; raf = requestAnimationFrame(tick); } }
function pose() {
  const { w, h } = size, l = anim && anim.l;
  if (anim && ctx.now() - anim.t0 > FLY * (anim.mine ? .25 : .45)) return POSES.close(w, h, l);
  if (anim ? anim.mine : playing()) return POSES.mine(w, h, { aiming: !!held });
  if (G.done) return POSES.close(w, h, {});
  return POSES.watch(w, h);
}
function tick(time) {
  raf = 0;
  if (!G || !root.isConnected || !size.w || !size.h) return;
  const now = ctx.now(), ms = anim ? progress(now) : 0;
  const to = pose(), k = eye && last ? 1 - Math.exp(-(time - last) / EASE) : eye ? 0 : 1;
  let moving = false;
  if (!eye) eye = { ...to };
  else for (const p in to) { const d = to[p] - eye[p]; if (Math.abs(d) > (p === "f" ? .5 : .0005)) moving = true; eye[p] += d * k; }
  if (!moving) eye = { ...to };
  last = time;
  draw(eyeAt(eye), ms, now);
  // A held dart sways, and so does everything while something's on its way.
  if (moving || anim || held) raf = requestAnimationFrame(tick);
}

function draw(cam, ms, now) {
  const turn = anim ? anim.l.seat : G.turn, mine = !anim && playing(), hint = mine && !waiting ? hintFor(G) : null;
  const aims = variantOf(G).aims;
  show(cam, hint ? hint.slice(0, 1) : mine && aims ? aims(G, G.turn).map(n => ({ n })) : []);

  // On the board: this visit's darts, and the last one's until its thrower fetches them.
  const inAir = anim && !anim.landed;
  const on = anim ? G.stuck.slice(0, inAir || !G.last.stuck ? -1 : undefined) : G.visit.length || G.done ? G.stuck : [];
  layers.stuck.innerHTML = on.filter(s => s.stuck).sort((a, b) => b.y - a.y).map(s => stuckDart(cam, s, colorOf(G.last.seat))).join("");

  // Where it's being aimed.
  let mark = null;
  if (mine) mark = marked(now);
  else if (!anim && remote && remote.n === G.n) mark = remote;
  const p = mark && (!mine || feel().mark || !held || held.mode === "aim") && cam.see(onBoard(mark.x, mark.y, 1));
  layers.mark.innerHTML = p ? `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><circle r="${Math.max(7, p.k * 1.5).toFixed(1)}"/><circle r="1.8" class="dot"/></g>` : "";

  let front = "";
  if (mine) front = inHand(cam, now);
  else if (anim) {
    const color = colorOf(turn), { l } = anim;
    const to = onBoard(l.x, l.y);
    if (ms < 0) front = thrower(cam, color, Math.sin(clamp(1 + ms / DRAW, 0, 1) * Math.PI) ** .7, 0);
    else {
      if (inAir) front = flying(cam, anim.from, to, clamp(ms / FLY, 0, 1), color);
      else if (!l.stuck && ms < FLY + FALL) front = falling(cam, l, (ms - FLY) / FALL, color);
      if (!anim.mine && ms < FLY * .8) front += thrower(cam, color, 0, clamp(ms / 160, .01, 1));
    }
  } else if (!G.done) front = thrower(cam, colorOf(turn), remote && remote.n === G.n ? remote.pull : 0, 0);
  layers.front.innerHTML = front;
}

// ---- My throw --------------------------------------------------------------------------------------------
const marked = now => {
  if (!held || held.mode !== "throw") return aim;
  const [dx, dy] = sway(now - held.t0, feel().k);
  return { x: clamp(aim.x + dx, -REACH, REACH), y: clamp(aim.y + dy, -REACH, REACH) };
};
const RESTS = () => ({ x: size.w * .03, y: size.h * .2 });   // where the tip of the dart waits in the picture
const pulled = () => held && held.mode === "throw" ? held.keys ? .5 : clamp((held.p.y - held.from.y) / (size.h * .22), 0, 1) : 0;
function tipAt(cam) {
  const r = RESTS(), th = held && held.mode === "throw" && !held.keys, dx = th ? held.p.x - held.from.x : 0, dy = th ? held.p.y - held.from.y : 0;
  return cam.reach(r.x + dx, Math.min(r.y + dy, size.h * .42), FAR - 9 * pulled());
}
function inHand(cam, now) {
  if (waiting) return "";
  const p = tipAt(cam), m = onBoard(aim.x, aim.y), d = norm([m[0] - p[0], m[1] - p[1], m[2] - p[2] + 26]);
  let s = myHand(cam, p, d, colorOf(G.turn));
  if (held && held.keys) {
    const h = Math.min(150, size.h * .3), x = size.w * .32, at = needle(now - held.t0);
    s += `<g transform="translate(${x.toFixed(1)} ${(size.h * .27).toFixed(1)})"><rect x="-8" y="${-h / 2}" width="16" height="${h}" rx="6" class="dt-gauge"/><rect x="-8" y="${-h * .135}" width="16" height="${h * .27}" class="dt-right"/><rect x="-12" y="${(-at * h / 2 - 2).toFixed(1)}" width="24" height="4" rx="2" class="dt-needle"/></g>`;
  }
  return s;
}

function down(p, e) {
  if (!myThrow() || held || !eye) return false;
  const cam = eyeAt(eye), low = cam.see([BULL[0], 0, BULL[2] - 25]);
  held = low && p.y > low.y ? { mode: "throw", from: p, p, t0: ctx.now(), type: e.pointerType, samples: [{ x: p.x, y: p.y, t: e.timeStamp }] }
    : { mode: "aim", from: p, p, was: aim, slid: false };
  off = null;
  svg.focus({ preventScroll: true });
  words(); wake();
}
function move(p) {
  if (!held || held.keys) return;
  if (held.mode === "aim") {
    if (Math.hypot(p.x - held.from.x, p.y - held.from.y) > TAP) held.slid = true;
    // The mark moves with the finger, wherever it took hold.
    const k = eye.f / (BULL[0] - eye.x) / 10;
    if (held.slid) aim = { x: clamp(aim.x + (p.x - held.p.x) / k, -230, 230), y: clamp(aim.y - (p.y - held.p.y) / k, -230, 230) };
  } else {
    held.samples.push({ x: p.x, y: p.y, t: performance.now() });
    if (held.samples.length > 60) held.samples.shift();
  }
  held.p = p;
  tell(); wake();
}
function up(p) {
  const h = held;
  if (!h || h.keys) return;
  const mark = marked(ctx.now()), cam = eyeAt(eye);
  if (h.mode === "aim") {
    const at = p && !h.slid && cam.wall(p.x, p.y, BULL[0]);
    if (at) aim = { x: clamp(at.y * 10, -230, 230), y: clamp((at.z - BULL[2]) * 10, -230, 230) };
  } else if (p && myThrow()) {
    h.samples.push({ x: p.x, y: p.y, t: performance.now() });
    const thrown = flick(h.samples, cam.see(onBoard(mark.x, mark.y)), h.type, feel().k);
    if (thrown) { send(mark, thrown, cam); return; }
    off = { again: true };
  }
  held = null;
  tell(true); words(); wake();
}
function send(mark, { push, side }, cam) {
  const round = v => Math.round(v * 10) / 10, w = waiting = {};
  marks[G.turn] = aim;
  off = { from: tipAt(cam) };
  held = null;
  setTimeout(() => { if (waiting === w) { waiting = null; words(); wake(); } }, WAIT_MS);
  words(); wake();
  ctx.act({ type: "throw", x: round(mark.x), y: round(mark.y), push, side });
}
// The others see where I aim, and my arm go back.
function tell(now) {
  if (!playing() || (!now && performance.now() - sent < SEND_MS)) return;
  sent = performance.now();
  ctx.live({ x: Math.round(aim.x), y: Math.round(aim.y), pull: Math.round(pulled() * 100) / 100 });
}

const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
function key(e) {
  if (!myThrow()) return;
  const s = STEPS[e.key];
  if (s && !(held && !held.keys)) {
    const k = e.shiftKey ? 2 : 8;
    aim = { x: clamp(aim.x + s[0] * k, -230, 230), y: clamp(aim.y + s[1] * k, -230, 230) };
    tell();
  } else if (e.key === " " && !held) held = { mode: "throw", keys: true, t0: ctx.now() };
  else if (e.key === "Escape" && held && held.keys) held = null;
  else if (e.key !== " ") return;
  e.preventDefault();
  words(); wake();
}
function keyUp(e) {
  if (e.key !== " " || !held || !held.keys || held.pad) return;
  e.preventDefault();
  const now = ctx.now();
  send(marked(now), { push: needlePush(needle(now - held.t0), feel().k), side: 0 }, eyeAt(eye));
}

// ---- Scores and words ----------------------------------------------------------------------------------
function words() {
  if (!G || !shown) return;
  const g = shown, l = g.last, fresh = anim && anim.landed, seat = fresh ? l.seat : g.done ? g.winner : g.turn, v = variantOf(g);
  root.classList.toggle("many", g.players.length > 3);
  root.classList.toggle("mine", !!myThrow());
  if (trays.children.length !== g.players.length) trays.replaceChildren(...g.players.map(() => {
    const e = el("div", "dt-tray ui-scale");
    e.append(el("b"), el("i"), el("strong"), el("em"));
    return e;
  }));
  [...trays.children].forEach((e, i) => {
    const p = g.players[i], sheet = fresh && l.seat === i && (l.end === "leg" || l.end === "game") ? l.left : g.sheets[i], [name, legs, big, small] = e.children;
    e.classList.toggle("on", i === seat);
    e.classList.toggle("out", !!p.out);
    e.style.setProperty("--who", p.color || "var(--accent)");
    name.textContent = who(p.name);
    legs.textContent = g.legs > 1 ? t("Legs {n}/{of}", { n: g.won[i], of: g.legs }) : "";
    const f = v.figure(sheet);
    big.textContent = f === "Bull" ? t("Bull") : typeof f === "number" ? num(f) : f;
    big.classList.toggle("bust", !!(fresh && l.end === "bust" && l.seat === i));
    if (sheet.marks) {
      small.className = "marks";
      small.innerHTML = CRICKET.map((n, k) => `<span class="${sheet.marks[k] === 3 ? "shut" : ""}"><u>${n === 25 ? "B" : n}</u>${markPic(sheet.marks[k])}</span>`).join("");
    } else small.textContent = v.what ? tr(v.what) : average(g, i) ? t("average {n}", { n: num(average(g, i)) }) : "";
  });

  // This visit: its darts so far, what they come to, and the way out if there is one.
  const visit = fresh ? l.visit : g.visit, color = g.players[seat] ? colorOf(seat) : "#fff", way = fresh && l.end ? null : !anim || fresh ? hintFor(g) : null;
  slots.innerHTML = [...Array(VISIT).keys()].map(i => `<span class="${visit[i] ? "in" : ""}">${visit[i] ? nameText(visit[i]) : dartPic(color)}</span>`).join("")
    + (visit.length && v.counted ? `<b>${num(fresh && l.end === "bust" ? 0 : visit.reduce((s, b) => s + b.n * b.m, 0))}</b>` : "") + (way ? `<em>${t("Finish: {way}", { way: way.map(nameText).join(" · ") })}</em>` : "");
  msgEl.textContent = line();
}
const HARD = { 1: () => t("a touch hard"), [-1]: () => t("a touch soft") }, RIGHT = { 1: () => t("pulled right"), [-1]: () => t("pulled left") };
function line() {
  if (anim) {
    if (!anim.landed || !anim.mine || !off || off.hard === undefined) return "";
    const said = [HARD[off.hard], RIGHT[off.right]].filter(Boolean).map(f => f());
    return said.length ? t("Your throw: {how}", { how: said.join(", ") }) : t("A clean throw");
  }
  if (G.done || waiting) return "";
  if (!playing()) return "";
  if (off && off.again) return t("Faster: flick the dart up at the board and let go");
  if (held && held.pad) return t("Let go of the button when the needle is in the green");
  if (held && held.keys) return t("Let go of space when the needle is in the green");
  if (held && held.mode === "throw") return t("Flick it up at the mark and let go");
  return G.n > 8 && G.visit.length ? "" : t("Drag on the board to aim. Then pull the dart back and flick it up.");
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

const point = (_, v, { dt }) => {
  if (!myThrow() || held && !held.keys) return;
  aim = { x: clamp(aim.x + v.x * dt * 170, -230, 230), y: clamp(aim.y - v.y * dt * 170, -230, 230) };
  wake();
};
view.pad = {
  turns: true,
  controls: [
    { on: "move", name: msg("Aim"), do: point },
    { on: "aim", name: msg("Aim slowly"), more: true, do: (seat, v, more) => point(seat, { x: v.x * .3, y: v.y * .3 }, more) },
    { on: ["a", "r2"], name: msg("Hold, let go in the green to throw"), do(_, on, { gone }) {
      if (on) { if (myThrow() && !held) { held = { mode: "throw", keys: true, pad: true, t0: ctx.now() }; wake(); } return; }
      if (!held || !held.pad) return;
      const now = ctx.now();
      if (myThrow() && eye && !gone) send(marked(now), { push: needlePush(needle(now - held.t0), feel().k), side: 0 }, eyeAt(eye));
      else { held = null; wake(); }
    } },
    { on: "b", name: msg("Take the arm back"), more: true, do(_, on) { if (on && held && held.pad) { held = null; wake(); } } },
  ],
  sounds: SOUNDS,
  rumble: { throw: [0, .3, 60], stick: [.5, .5, 70], drop: [.2, .1, 200], bust: [.5, .1, 200], won: [.8, .8, 500] },
};
