// Soccer's pitch. Like Air Hockey's table: every frame it runs the ball and the computer's players on
// from the last state to the host's clock (the same simulation the rules use), moves this device's
// player after the pointer or the arrow keys and, when it meets the ball or kicks it, sends that and
// shows the result at once instead of waiting for the host. Other people's players arrive on the live
// channel. This device's goal is nearest.
import { W, H, DT, snap, keepOn, spot } from "./pitch.js";
import { PR, BR, RUN_V, KICK_REACH, stepTo, advance, act, discOf, teamColor } from "./rules.js";
import { ball, player } from "./art.js";
import { makePitch, orient, toPitch, screenDir, group, put } from "./stage.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import { frames } from "../noisy.js";
import { SOUNDS, snap as heard } from "./sounds.js";

const { t: tx, msg } = scope("soccer");

const SEND_MS = 40, HIT_GAP = 60, PRED_MS = 1000, GOAL_MS = 1300, MAX_FRAME = 50, KICK_WAIT = 220, TAP_MS = 250;
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };

let root, P, ballEl, discEls, meEl, scoreEl, msgEl, ctx, G, raf = 0, last = 0;
let pred, sim, me, remote, held, lean, seenGoal, tap;   // lean: a controller's stick {x, y}, or null
const ears = frames(SOUNDS, heard);

// This device's player: the first of its seats whose place a person steers.
const mySeat = () => G ? ctx.mine.find(i => discOf(G, i) >= 0) ?? -1 : -1;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const view = {
  mount(stage, c) {
    ctx = c; G = null; pred = null; sim = null; last = 0; me = null; remote = {}; held = new Set(); lean = null; seenGoal = null; tap = null; ears.reset();
    root = el("div", "sc");
    root.tabIndex = 0;
    P = makePitch("sc-pitch");
    discEls = [];
    ballEl = group(P.layer, ball(BR));
    meEl = group(P.layer, `<circle r="${PR + 2.2}" class="sc-me"/>`);
    scoreEl = el("div", "sc-score ui-scale");
    msgEl = el("div", "sc-msg");
    root.append(P.svg, scoreEl, msgEl);
    stage.append(root);
    for (const type of ["pointerdown", "pointermove", "pointerup"]) P.svg.addEventListener(type, pointer);
    root.addEventListener("keydown", key);
    root.addEventListener("keyup", key);
    new ResizeObserver(() => G && orient(P, root, flipped())).observe(root);
  },
  render(g, c) {
    ctx = c;
    G = g;
    if (pred && (g.t >= pred.at || g.done)) pred = null;
    while (discEls.length < g.discs.length) discEls.push(group(P.layer));
    g.discs.forEach((d, i) => {
      const own = d.seat >= 0 ? g.players[d.seat].color : "", look = teamColor(g, d.team) + own;
      if (discEls[i].dataset.look !== look) { discEls[i].dataset.look = look; discEls[i].innerHTML = player(PR, teamColor(g, d.team), own); }
    });
    P.layer.append(meEl, ballEl);
    const seat = mySeat();
    if (seat < 0) me = null;
    else if (!me || me.seat !== seat) me = { seat, ...home(g, seat), sent: 0, hit: 0, kick: 0 };
    orient(P, root, flipped());
    if (!raf) raf = requestAnimationFrame(frame);
  },
  live(seat, data) {
    if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
    const p = keepOn({ x: data.x, y: data.y }, PR);
    if (!remote[seat]) remote[seat] = { ...p };
    remote[seat].tx = p.x; remote[seat].ty = p.y;
  },
};

// The team whose goal is at the bottom: this device's player's, or the one it's watched from.
const myTeam = () => { const d = G.discs[discOf(G, me ? me.seat : ctx.from ?? -1)]; return d ? d.team : -1; };
const flipped = () => myTeam() === 1;
// Where a seat's player lines up.
function home(g, seat) {
  const d = g.discs[discOf(g, seat)], s = spot(d.team, g.size, d.slot);
  return { x: s.x, y: s.y, tx: s.x, ty: s.y, vx: 0, vy: 0 };
}

// The pointer steers this device's player to where it is; a click or a tap kicks.
function pointer(e) {
  if (!me) return;
  const p = toPitch(P, e);
  if (!p) return;
  if (e.type === "pointerdown") {
    e.preventDefault();
    root.focus({ preventScroll: true });
    if (e.pointerType === "mouse") me.kick = ctx.now();
    else tap = { at: ctx.now(), x: e.clientX, y: e.clientY };
  }
  if (e.type === "pointerup" && tap) {
    if (ctx.now() - tap.at < TAP_MS && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 14) me.kick = ctx.now();
    tap = null;
    return;
  }
  if (e.pointerType === "mouse" || e.buttons || e.type === "pointerdown") { const k = keepOn({ x: p.x, y: p.y }, PR); me.tx = k.x; me.ty = k.y; }
}

// Arrow keys or WASD run, space kicks.
function key(e) {
  if (!me) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === " ") { if (e.type === "keydown" && !e.repeat) me.kick = ctx.now(); e.preventDefault(); return; }
  if (!KEYS[k]) return;
  e.preventDefault();
  if (e.type === "keydown") held.add(k); else held.delete(k);
}

// One step of this device's player towards its target at running pace, kept off the ball (meeting it
// is a touch) and off the computer's players. Returns true when it touched the ball.
function run(m, s) {
  if (held.size) {
    let x = 0, y = 0;
    for (const k of held) { x += KEYS[k][0]; y += KEYS[k][1]; }
    const d = screenDir(P, x, y), n = Math.hypot(d.x, d.y) || 1;
    m.tx = m.x + d.x / n * 20; m.ty = m.y + d.y / n * 20;
  }
  const max = RUN_V * DT;
  if (lean) { const d = screenDir(P, lean.x, lean.y), n = Math.hypot(d.x, d.y) || 1, far = max * Math.min(1, Math.hypot(lean.x, lean.y)); m.tx = m.x + d.x / n * far; m.ty = m.y + d.y / n * far; }
  let dx = m.tx - m.x, dy = m.ty - m.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  m.vx = dx / DT; m.vy = dy / DT;
  m.x += dx; m.y += dy;
  for (const o of s.discs) if (o.seat < 0) away(m, o, PR + PR);
  const touch = away(m, s.ball, PR + BR);
  keepOn(m, PR);
  return touch;
}
function away(m, o, r) {
  const ex = m.x - o.x, ey = m.y - o.y, e = Math.sqrt(ex * ex + ey * ey);
  if (e >= r) return false;
  if (e > 1e-9) { m.x = o.x + ex / e * r; m.y = o.y + ey / e * r; }
  return true;
}

// Runs the ball on to the host's clock in the rules' steps, moving this device's player in the same
// steps (only over the time since the last frame), so neither can pass through the other.
function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now(), to = snap(now);
  if (pred && now - pred.made > PRED_MS) pred = null;
  let base = pred ? pred.s : G;
  if (!sim || sim.base !== base) sim = { base, s: advance(base, base.t) };
  const from = Math.max(last, to - MAX_FRAME);
  last = to;
  stepTo(sim.s, from);
  while (sim.s.t + DT <= to && !sim.s.done) {
    stepTo(sim.s, sim.s.t + DT);
    const s = sim.s;
    goalReset(s);
    if (!me) continue;
    const touch = run(me, s), live = s.t > s.serveAt;
    let a = null;
    if (live && now - me.kick < KICK_WAIT && dist(me, s.ball) < KICK_REACH) a = { t: "kick", at: s.t, x: me.x, y: me.y };
    else if (live && touch && now - me.hit >= HIT_GAP) a = { t: "hit", at: s.t, x: me.x, y: me.y, vx: me.vx, vy: me.vy };
    if (!a) continue;
    const next = act(base, me.seat, a, now);
    if (!next) continue;
    if (a.t === "kick") me.kick = 0;
    me.hit = now;
    base = next;
    pred = { s: next, at: a.at, made: now };
    sim = { base: next, s: advance(next, next.t) };
    ctx.act(a, me.seat);
  }
  if (me) tell(now);
  ears.hear(ctx, sim.s);
  draw(sim.s, now);
  raf = requestAnimationFrame(frame);
}

// After a goal everyone lines up again, this device's player too.
function goalReset(s) {
  const at = s.last && s.last.type === "goal" ? s.last.at : null;
  if (at === seenGoal) return;
  const first = seenGoal === null;
  seenGoal = at;
  if (!first && me) Object.assign(me, home(s, me.seat));
}

// Tells the others where this device's player is, a few times a second.
function tell(now) {
  if (now - me.sent < SEND_MS || (me.sx === me.x && me.sy === me.y)) return;
  me.sent = now; me.sx = me.x; me.sy = me.y;
  ctx.live({ x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10 }, me.seat);
}

function draw(s, now) {
  put(ballEl, s.ball.x, s.ball.y);
  s.discs.forEach((d, i) => {
    let p = d;
    if (d.seat >= 0 && me && d.seat === me.seat) p = me;
    else if (d.seat >= 0) {
      const r = remote[d.seat];
      if (r) { r.x += (r.tx - r.x) * .35; r.y += (r.ty - r.y) * .35; p = r; }
      const e = dist(p, s.ball);
      if (e < PR + BR && e > 1e-9) p = { x: s.ball.x + (p.x - s.ball.x) / e * (PR + BR), y: s.ball.y + (p.y - s.ball.y) / e * (PR + BR) };
    }
    put(discEls[i], p.x, p.y);
  });
  meEl.style.display = me ? "" : "none";
  if (me) put(meEl, me.x, me.y);
  // The score, this device's team first, and a word after a goal.
  const near = flipped() ? 1 : 0, far = 1 - near, col = t => teamColor(G, t);
  const score = `<b style="color:${col(far)}">${s.score[far]}</b><b style="color:${col(near)}">${s.score[near]}</b>`;
  if (scoreEl.innerHTML !== score) scoreEl.innerHTML = score;
  const l = s.last, team = myTeam();
  const msg = l && l.type === "goal" && s.t - l.at < GOAL_MS ? (team < 0 || l.team === team ? tx("Goal!") : tx("Conceded"))
    : !s.done && s.t <= s.serveAt && !l ? tx("Kick-off") : "";
  if (msgEl.textContent !== msg) msgEl.textContent = msg;
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => me ? [me.seat] : [],
  controls: [
    { on: "move", name: msg("Run"), do: (seat, v) => { lean = v.x || v.y ? { x: v.x, y: v.y } : null; if (!lean && me) { me.tx = me.x; me.ty = me.y; } } },
    { on: ["a", "x", "r2"], show: ["a"], name: msg("Kick"), do: (seat, on) => { if (on && me) me.kick = ctx.now(); } },
  ],
  rumble: { kick: [.3, .5, 90], board: [.2, .2, 60], goal: [.9, .7, 450] },
};
