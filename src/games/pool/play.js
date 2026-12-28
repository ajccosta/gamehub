// Playing pool, however the table is looked at: whose shot it is, what's being lined up, the controls
// beside the table, the players' balls and the words below. Each new state's last shot is replayed with
// the same physics the rules ran, so every device sees the balls roll the same way and stop where the
// host's state says.
//
// Showing the table and pointing the cue is a scene's part, and makeView(scene) the view of a game that
// has it: view.js looks down on the table, walk.js stands beside it. A scene is a function of P (the
// object below: what's on the table, and what the player at it may do) that returns
//   el                        what goes in the table's place
//   build(root)               there's a new table: P.T and P.variant say which
//   resize()                  its box, or the state, may have changed
//   upright()                 how a ball put down is turned (see art.js)
//   show(n, painted)          the ball n {id, x, y, m, k} is new or has moved; k < 1: it's dropping;
//                             painted: it has turned, too
//   drop(id)                  that ball is gone
//   cue(w, a, back, opacity)  the cue behind the white at w for the shot a, drawn back 0..1; cue(): none
//   marks(list)               what's drawn on the cloth: {cls, line: [x, y, x, y]} or {cls, ring: [x, y, r]}
//   reset()                   the last shot's aim is forgotten
// and, if it needs them, down() (is the player at the table down on the shot? only then can they strike),
// first() (where the cue points before anyone aims) and key(e) (true if it took it).
// For the controller: way(x, y) (which way over the cloth {x, y} is, on the screen) and, with down(), what
// the player standing there does: walk(x, y, dt) for the left stick, look(y, dt) for the right one, kneel(yes).
import { start, step, firstBall, toCushion, geometry, DT } from "./physics.js";
import { tableOf, canPlace, onBalls, targetOf, mustCall, sideOf, membersOf, tray, clock, STRIKE_MS, RATE } from "./rules.js";
import { ball } from "./art.js";
import { power, wheel, tip, clamp, LEAST } from "./controls.js";
import { SOUNDS, loudness } from "./sounds.js";
import { ready, play } from "../../sound.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t, tr, msg } = scope("pool");

const SEND_MS = 60;           // between two looks at my aim for the others
const WIND_MS = 450;          // the cue drawn back, for a shot nobody saw being aimed
const FOLLOW_MS = 260;        // the cue going through and away
const FALL_MS = 220;          // a ball dropping into a pocket
const WAIT_MS = 3000;         // for the host to answer a shot before I may try again
const LOW_MS = 5000;          // the clock turns red
const KNOCKS = 6;             // sounds a frame at most, the loudest ones
const PUSH = v => v * Math.abs(v) ** 1.5;   // a controller's stick: a small push for a small turn
const STICK = { turn: 95, fine: 6, pull: .9, tip: 1.6, place: 70 };   // at a full push, a second: degrees, pulls, tips, cm
const GUIDE = 34;             // cm: the longest line for where a ball goes next

export const unit = (x, y) => { const d = Math.hypot(x, y); return d > 1e-6 ? { dx: x / d, dy: y / d } : null; };
const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
const spot = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;

export function makeView(scene) {
  let root, sc, traysEl, powerBar, spinBtn, spinDot, spinPad, padEl, msgEl, timer = 0, raf = 0;
  let ctx, G, T, variant, nodes = new Map(), anim = null;
  let hinted = null;             // {a, n}: a shot the review suggests, for the table after shot n
  let lastAim = null;           // {n}: the shot last lined up in front of everyone here
  // What I'm lining up, and what another shooter is (remote).
  let aim, pull, side, spin, called, cueAt, auto, remote, waiting, sent = 0, sending = 0;

  const me = () => G && !G.done && ctx.mine.includes(G.turn) && !G.players[G.turn].computer;
  const myShot = () => me() && !anim && !waiting;
  const able = () => myShot() && (!sc.down || sc.down());
  const white = () => cueAt || G.balls.find(b => b.id === 0);
  const calling = () => me() && mustCall(G);
  const nth = g => g.last ? g.last.n : 0;

  const P = {
    get G() { return G; }, get T() { return T; }, get variant() { return variant; }, get aim() { return aim; }, get anim() { return anim; }, get pulled() { return pull > 0; },
    myShot, calling, white, place, strike, relax, turn, draw,
    // The cue to point along a, be drawn back k of a full pull, or the pocket k to be called.
    point(a) { aim = a; auto = false; aimed(); },
    pull(k) { pull = clamp(k, 0, 1); aimed(); },
    call(k) { called = k; aimed(); },
    // Whether a shot of mine is being lined up or has only just been struck.
    shooting: () => me() && !anim || !!anim && ctx.mine.includes(anim.seat) && !G.players[anim.seat].computer && performance.now() < anim.t0 + STRIKE_MS + FOLLOW_MS,
    playing: () => ctx.mine.some(i => G.players[i] && !G.players[i].computer),
  };

  const view = {
    mount(stage, c) {
      ctx = c; G = null; anim = null; hinted = null; variant = null; nodes = new Map();
      if (!c.quiet) ready();
      const mine = root = el("div", "pl");
      sc = scene(P);
      sc.el.classList.add("pl-table");
      sc.el.tabIndex = 0;
      traysEl = el("div", "pl-trays");
      msgEl = el("div", "pl-msg ui-scale");
      powerBar = power(t("Power: pull the cue down and let go"), {
        start: able, pull: v => { pull = v; aimed(); }, release: ok => ok ? strike() : relax(),
      });
      const fine = wheel(t("Fine aim"), { start: able, turn, end() {} });
      spinBtn = el("button", "pl-spin");
      spinBtn.title = t("Where the cue hits the white");
      padEl = el("div", "pl-pad");
      const sideEl = el("div", "pl-sidebar");
      sideEl.append(spinBtn, fine.el);
      root.append(traysEl, powerBar.el, sc.el, sideEl, msgEl, padEl);
      stage.append(root);

      spinBtn.addEventListener("click", () => { if (myShot()) { padEl.classList.toggle("open"); draw(); } });
      padEl.addEventListener("click", e => { if (e.target === padEl) padEl.classList.remove("open"); });
      sc.el.addEventListener("wheel", e => { if (!able()) return; e.preventDefault(); turn(clamp(e.deltaY, -40, 40) * .01); }, { passive: false });
      sc.el.addEventListener("keydown", key);
      new ResizeObserver(() => { if (G && mine === root && root.clientWidth) sc.resize(); }).observe(root);
      clearInterval(timer);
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
      if (root.clientWidth) sc.resize();
      trays();
      draw();
    },
    busy: () => !!anim,
    hint(a, g) { hinted = a && a.t === "shot" ? { a, n: nth(g) } : null; draw(); },
    live(seat, data) {
      if (!G || seat !== G.turn || ctx.mine.includes(seat) || !data || ![data.dx, data.dy, data.power, data.side, data.spin].every(Number.isFinite)) return;
      const a = unit(data.dx, data.dy);
      if (!a) return;
      remote = { ...a, power: clamp(data.power, 0, 1), side: clamp(data.side, -1, 1), spin: clamp(data.spin, -1, 1), at: spot(data.at), call: data.call };
      draw();
    },
  };

  // ---- The table and its balls ------------------------------------------------------------------------

  function build() {
    variant = G.variant; T = tableOf(G); nodes = new Map();
    sc.build(root);
    spinPad = tip(t("Where the cue hits the white"), variant, { set(x, y) { if (myShot()) { side = x; spin = y; aimed(); } }, end() {} });
    padEl.replaceChildren(spinPad.el);
    spinDot = tip("", variant);
    spinBtn.replaceChildren(spinDot.el);
    lastAim = null;
    padEl.classList.remove("open");
  }

  // Forgets the last shot's aim; the next one starts pointed at the nearest ball to go for.
  function reset() {
    aim = null; pull = 0; side = 0; spin = 0; called = null; auto = true; remote = null; waiting = null;
    cueAt = G.inHand ? placeFor(G) : null;
    padEl.classList.remove("open");
    sc.reset();
  }

  function node(id) {
    let n = nodes.get(id);
    if (!n) nodes.set(id, n = { id, x: 0, y: 0, k: 1, m: sc.upright(), fresh: true });
    return n;
  }
  function put(n, x, y, k = 1, painted = n.fresh) { n.x = x; n.y = y; n.k = k; n.fresh = false; sc.show(n, painted); }
  const drop = id => { if (nodes.delete(id)) sc.drop(id); };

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

  // ---- Playing a shot ---------------------------------------------------------------------------------

  function replay(prev, last) {
    settle(last.before);
    // Nobody saw a computer (or a player just arrived) line it up: show the cue being drawn back.
    const seen = lastAim && lastAim.n === last.n - 1;
    anim = { seat: last.seat, sim: start(T, last.before, last.shot, []), prev, shot: last.shot, call: last.call, from: last.before.find(b => b.id === 0),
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
        const painted = m !== n.m;
        n.m = m;
        if (painted || x !== n.x || y !== n.y) put(n, x, y, 1, painted);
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
    if (ms < 0) return sc.cue(from, shot, back * Math.min(1, 1.15 * (1 + ms / WIND_MS)), 1);
    const k = Math.min(1, ms / STRIKE_MS);
    if (k < 1) return sc.cue(from, shot, back * (1 - k * k), 1);
    const f = (ms - STRIKE_MS) / FOLLOW_MS;
    if (f < 1) sc.cue(from, shot, -.06 * Math.sqrt(f) * shot.power, 1 - f);
    else sc.cue();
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

  const first = () => sc.first ? sc.first() : firstAim();

  function turn(deg) {
    if (!aim) return;
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    aim = unit(aim.dx * c - aim.dy * s, aim.dx * s + aim.dy * c);
    auto = false;
    aimed();
  }
  function aimed() { tell(); draw(); }

  // The white to (x, y), or as far toward it as it may go.
  function place(x, y) {
    const to = { x: clamp(x, T.R, T.L - T.R), y: clamp(y, T.R, T.W - T.R) }, w = cueAt;
    if (G.inHand === "kitchen") to.x = Math.min(to.x, T.L / 4);
    for (let k = 1; k > 0; k -= .05) {
      const p = { x: w.x + (to.x - w.x) * k, y: w.y + (to.y - w.y) * k };
      if (canPlace(G, p.x, p.y)) { cueAt = p; break; }
    }
    if (auto) aim = first();
    aimed();
  }

  const KEYS = { ArrowLeft: e => turn(e.shiftKey ? -.05 : -.5), ArrowRight: e => turn(e.shiftKey ? .05 : .5),
    ArrowUp: () => { pull = clamp(pull + .05, 0, 1); aimed(); }, ArrowDown: () => { pull = clamp(pull - .05, 0, 1); aimed(); },
    c: () => { if (calling()) { called = ((called ?? -1) + 1) % 6; aimed(); } },
    Enter: () => strike(), Escape: () => relax() };
  function key(e) {
    if (sc.key && sc.key(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (!KEYS[e.key] || !able()) return;
    e.preventDefault(); e.stopPropagation();
    KEYS[e.key](e);
  }

  function relax() { pull = 0; aimed(); }
  function strike() {
    if (!able() || pull < LEAST || calling() && called === null) return relax();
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
    if (!G || !sc) return;
    const mine = me() && !anim;
    root.classList.toggle("off", !mine || !!waiting);
    root.classList.toggle("aiming", mine && !waiting);
    root.classList.toggle("stand", mine && !!sc.down && !sc.down());
    msgEl.textContent = anim ? "" : message();
    if (mine && !aim) aim = first();
    const idea = !mine && !anim && hinted && hinted.n === nth(G) ? hinted.a : null;
    const a = mine ? { ...aim, power: pull, side, spin, call: called } : anim ? null : idea || remote, w = !anim && (!mine && a && a.at || white());
    powerBar.set(a ? a.power : 0);
    spinDot.set(a ? a.side : 0, a ? a.spin : 0);
    spinPad.set(side, spin);
    if (anim) { sc.marks(rings(anim.call, false)); return; }
    if (G.inHand && w) put(node(0), w.x, w.y);
    if (!a || !w || G.done) { sc.marks([]); sc.cue(); return; }
    lastAim = { n: nth(G) };
    sc.marks([...(G.inHand ? [{ cls: "pl-hand", ring: [w.x, w.y, T.R * 1.7] }] : []), ...(mustCall(G) ? rings(a.call, mine) : []), ...guide(w, a, !!idea)]);
    sc.cue(w, a, a.power, 1);
  }

  // Where the white goes until it first touches something. On a ball: a ghost of the white there, which
  // way that ball leaves (the fuller the hit, the longer; `far`: all the way) and which way a stunned white does.
  // The aim assist setting stops short of that: no lines past the first touch, or none at all. A shot the
  // review suggests (`far`) is always drawn whole.
  function guide(w, a, far) {
    const assist = far ? "full" : G.aim || "full", list = [];
    if (assist === "off") return list;
    const R = T.R, others = G.balls.filter(b => b.id !== 0), hit = firstBall(T, others, w.x, w.y, a.dx, a.dy);
    const len = hit ? hit.t : toCushion(T, w.x, w.y, a.dx, a.dy), gx = w.x + a.dx * len, gy = w.y + a.dy * len;
    const line = (x, y, ux, uy, from, to) => { if (to > from) list.push({ line: [x + ux * from, y + uy * from, x + ux * to, y + uy * to] }); };
    line(w.x, w.y, a.dx, a.dy, R, len - R);
    list.push({ ring: [gx, gy, R * .94] });
    if (!hit) return list;
    const b = others.find(o => o.id === hit.id), nx = (b.x - gx) / (2 * R), ny = (b.y - gy) / (2 * R), full = nx * a.dx + ny * a.dy;
    // The wrong ball: a cross, and no help.
    if (!onBalls(G, G.turn).includes(hit.id)) { const c = R * .55; return [...list, { cls: "bad", line: [gx - c, gy - c, gx + c, gy + c] }, { cls: "bad", line: [gx + c, gy - c, gx - c, gy + c] }]; }
    if (assist === "first") return list;
    line(b.x, b.y, nx, ny, R, far ? toCushion(T, b.x, b.y, nx, ny) : R + GUIDE * full);
    const u = unit(a.dx - nx * full, a.dy - ny * full);
    if (u) line(gx, gy, u.dx, u.dy, R, R + GUIDE * Math.hypot(a.dx - nx * full, a.dy - ny * full));
    return list;
  }
  // A ring round the pocket called; while `asking` for one, a faint ring round each of them.
  const rings = (call, asking) => geometry(T).pockets.flatMap((p, k) => k === call || asking && call == null
    ? [{ cls: `pl-call${k === call ? " on" : ""}`, ring: [p.x, p.y, T.R * 2.3] }] : []);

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
    const call = calling() && called === null ? " " + t("Pick the pocket you're calling.") : "";
    return `${last} ${shot}${G.inHand ? " · " + HAND[G.inHand]() : ""}.${call}`.trim();
  }

  // ---- Controller (src/pad) ---------------------------------------------------------------------------

  // The left stick turns the cue, the right one draws it back (and it stays there), a button strikes. With
  // the big white open, the left stick moves the tip over it. Standing at the table, the sticks walk.
  const tipping = () => padEl.classList.contains("open"), standing = () => !!sc.down && !sc.down();
  const steer = (x, y, dt, fast) => {
    if (!myShot()) return;
    if (tipping()) {
      side += x * STICK.tip * dt; spin -= y * STICK.tip * dt;
      const d = Math.max(1, Math.hypot(side, spin));
      side /= d; spin /= d;
      aimed();
    } else if (standing()) sc.walk(fast ? PUSH(x) : x * .1, fast ? PUSH(y) : y * .1, dt);
    else turn((fast ? PUSH(x) * STICK.turn : x * STICK.fine) * dt);
  };
  const now = (mine, stands) => () => !myShot() ? null : tipping() ? msg("Move the tip") : standing() ? stands : mine;
  view.pad = {
    turns: true,
    controls: [
      { on: "lstick", all: msg("Turn the cue, or walk"), name: now(msg("Turn the cue"), msg("Walk")), do: (_, v, { dt }) => steer(v.x, v.y, dt, true) },
      { on: "dpad", all: msg("Turn it a little, or place the white"), name: () => !myShot() ? null : G.inHand && !tipping() ? msg("Place the white") : tipping() ? null : msg("A little"), do(_, v, { dt }) {
        if (!G.inHand || tipping() || !myShot() || !cueAt) return steer(v.x, v.y, dt, false);
        const d = sc.way(v.x, v.y);
        place(cueAt.x + d.x * STICK.place * dt, cueAt.y + d.y * STICK.place * dt);
        if (standing()) sc.walk(0, 0, dt);
      } },
      { on: "aim", all: msg("Down: draw the cue back"), name: () => !myShot() || tipping() ? null : standing() ? msg("Head up or down") : msg("Down: draw the cue back"), do(_, v, { dt }) {
        if (!myShot() || tipping()) return;
        if (standing()) sc.look(v.y, dt);
        else if (v.y) { pull = clamp(pull + v.y * STICK.pull * dt, 0, 1); aimed(); }
      } },
      { on: ["a", "r2"], all: msg("Strike"), name: () => !myShot() ? null : tipping() ? msg("Done") : standing() ? msg("Get down") : pull >= LEAST ? msg("Strike") : null, do(_, on) {
        if (!on || !myShot()) return;
        if (tipping()) { padEl.classList.remove("open"); draw(); } else if (standing()) sc.kneel(true); else strike();
      } },
      { on: "b", all: msg("Let the cue go"), name: () => !myShot() || standing() || tipping() ? null : pull > 0 ? msg("Let the cue go") : sc.kneel ? msg("Stand up") : null, do(_, on) {
        if (!on || !myShot()) return;
        if (tipping()) { padEl.classList.remove("open"); draw(); } else if (pull > 0) relax(); else if (sc.kneel) sc.kneel(false);
      } },
      { on: "x", all: msg("Call the next pocket"), name: () => calling() && myShot() ? msg("Call the next pocket") : null, do(_, on) { if (on && calling() && myShot()) { called = ((called ?? -1) + 1) % 6; aimed(); } } },
      { on: "y", name: () => myShot() ? msg("Where the cue hits the white") : null, all: msg("Where the cue hits the white"), do(_, on) { if (on && myShot()) { padEl.classList.toggle("open"); draw(); } } },
    ],
    sounds: SOUNDS,
    rumble: { cue: [.3, .5, 80], ball: [0, .15, 30], pocket: [.4, .2, 130] },
  };

  return view;
}
