// Air hockey's table. Every frame it runs the puck on from the last state to the host's clock (the
// same simulation the rules use), moves this device's mallets after its pointers and, when one meets
// the puck, sends the hit and shows its result at once instead of waiting for the host. Other
// players' mallets and hits arrive on the live channel. A puck on its way to another player's mallet is
// drawn as late as that mallet is (shared.js Timeline), so the two meet on screen. A hit that arrives
// later still puts the puck somewhere else at once; it is drawn gliding there (smooth.js), except to
// the middle after a goal. The table stands up on a tall stage and lies down on a wide one, always with
// this device's goal nearest.
//
// makeView(rules, art, sounds) builds it for any table game with air hockey's rules interface (W, H, PR, MR,
// DT, net, keepIn, home, moveMallet) and pictures (table(g), puck(r, g),
// mallet(r, color, g, side)); Touch Hockey shares it with its own. A rules `lead(side, y)` draws a
// finger's mallet that far ahead of it, towards the other end, so the finger doesn't hide it.
import * as rules from "./rules.js";
import * as art from "./art.js";
import { screenDir } from "../board.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import { Fade, Track } from "../../smooth.js";
import { Timeline } from "../../shared.js";
import { frames } from "../noisy.js";
import { SOUNDS, snap as heard } from "./sounds.js";

const { t: tx, msg, tr } = scope("airhockey");

export const view = makeView(rules, art, SOUNDS);

export function makeView({ W, H, PR, MR, DT, net, keepIn, home, moveMallet, lead }, { table, puck, mallet }, sounds) {
  const ears = frames(sounds, heard);

  const SEND_MS = 14, HIT_GAP = 50, GOAL_MS = 1100, MAX_FRAME = 50;
  // How often a mallet at rest says so, for the others to know its player hasn't hit: often while the puck is coming.
  const REST_MS = 250, GUARD_MS = 40;
  const DOUBT_MS = 300;  // how long a goal waits to hear that the player it went past really missed
  const NS = "http://www.w3.org/2000/svg";

  let root, svg, layer, puckEl, ring, malEls, scoreEl, msgEl, ctx, G, raf = 0, last = 0;  // last: the time mallets have moved to
  let line, mal, remote, slip, flip, drawn;  // drawn: the game the table and puck were drawn for

  const group = (parent, inner) => { const g = document.createElementNS(NS, "g"); g.innerHTML = inner; parent.append(g); return g; };
  const put = (node, x, y) => node.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
  // This device's sides that a person plays (not the computer).
  const mySides = () => G ? ctx.mine.filter(i => i < 2 && !G.robot[i]) : [];

  const view = {
    latest: true,
    mount(stage, c) {
      ctx = c; G = null; last = 0; drawn = null; ears.reset();
      mal = [0, 1].map(side => ({ ...home(side), tx: home(side).x, ty: home(side).y, sent: 0, hit: 0 }));
      remote = [0, 1].map(side => new Track(home(side).x, home(side).y));
      slip = new Fade();
      line = new Timeline(net, glide);
      root = el("div", "ah");
      svg = document.createElementNS(NS, "svg");
      svg.classList.add("ah-table");
      layer = group(svg, "");
      ring = group(layer, `<circle r="${PR + 3}" class="ah-ring"/>`);
      puckEl = group(layer, "");
      malEls = [group(layer, ""), group(layer, "")];
      scoreEl = el("div", "ah-score ui-scale");
      msgEl = el("div", "ah-msg");
      root.append(svg, scoreEl, msgEl);
      stage.append(root);
      for (const type of ["pointerdown", "pointermove"]) svg.addEventListener(type, pointer);
      new ResizeObserver(() => orient()).observe(root);
    },
    render(g, c) {
      ctx = c;
      G = g;
      line.rebase(g, ctx.now());
      if (!drawn) {
        drawn = g;
        layer.prepend(group(layer, table(g)));
        puckEl.innerHTML = puck(PR, g);
      }
      malEls.forEach((m, i) => { const c = g.players[i].color || "#888"; if (m.dataset.color !== c) { m.dataset.color = c; m.innerHTML = mallet(MR, c, g, i); } });
      orient();
      if (!raf) { raf = requestAnimationFrame(frame); }
    },
    live(seat, data, when) {
      if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y) || !remote[seat]) return;
      const p = keepIn(seat, data.x, data.y);
      remote[seat].add(when, p.x, p.y, ctx.now());
      if (G && !G.robot[seat]) for (const a of net.acts(data)) line.add(net.hit(seat, a), ctx.now());
    },
    // The controller (src/pad): either stick slides the mallet, the faster the further it's pushed.
    pad: {
      tr,   // Touch Hockey shows these too
      seats: () => mySides(),
      controls: ["move", "aim"].map((on, i) => ({ on, name: msg("Move the mallet"), more: i > 0, do: slide })),
      rumble: { mallet: [.5, .5, 60], wall: [0, .2, 40], goal: [.8, .8, 350] },
    },
  };

  // Table units to the screen: standing or lying, turned so this device's goal is nearest.
  function orient() {
    if (!G || !root) return;
    const sides = ctx.from === undefined ? mySides() : [ctx.from];
    const wide = root.clientWidth > root.clientHeight * 1.1;
    flip = sides.includes(1) && !sides.includes(0);
    const m = wide ? (flip ? [0, -1, 1, 0, 0, W] : [0, 1, -1, 0, H, 0]) : (flip ? [-1, 0, 0, -1, W, H] : [1, 0, 0, 1, 0, 0]);
    layer.setAttribute("transform", `matrix(${m.join(" ")})`);
    svg.setAttribute("viewBox", wide ? `-6 -6 ${H + 12} ${W + 12}` : `-6 -6 ${W + 12} ${H + 12}`);
  }

  // A pointer moves the mallet of the side whose half it is on (or this device's only side).
  function pointer(e) {
    const sides = mySides();
    if (!sides.length) return;
    const ctm = layer.getScreenCTM();
    if (!ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const side = sides.length === 1 ? sides[0] : p.y > H / 2 ? 0 : 1;
    if (!sides.includes(side)) return;
    if (lead && e.pointerType === "touch") p.y += (side === 0 ? -1 : 1) * lead(side, p.y);
    const k = keepIn(side, p.x, p.y);
    mal[side].tx = k.x; mal[side].ty = k.y;
    if (e.type === "pointerdown") e.preventDefault();
  }

  // A stick moves it on the screen's directions, at up to PUSH table lengths a second.
  const PUSH = 1.5;
  function slide(side, v, { dt }) {
    const d = screenDir({ layer }, v.x, v.y), len = Math.hypot(d.x, d.y), m = mal[side];
    if (!len) return;
    const far = Math.hypot(v.x, v.y) * PUSH * H * dt / len, k = keepIn(side, m.tx + d.x * far, m.ty + d.y * far);
    m.tx = k.x; m.ty = k.y;
  }

  const goals = s => s.score[0] + s.score[1];

  // News put the puck, already drawn at `was`, somewhere else: hide the jump.
  function glide(was, is) {
    const dx = was.puck.x - is.puck.x, dy = was.puck.y - is.puck.y;
    if (goals(was) === goals(is) && Math.abs(dx) + Math.abs(dy) > .01) slip.jump(dx, dy, ctx.now());
  }

  // Which way the puck goes for a side: over 0 towards its end. And whether it's that side's to hit next.
  const towards = (s, side) => side === 0 ? s.puck.vy : -s.puck.vy;
  const theirs = (s, side) => towards(s, side) > 0 || (s.puck.y > H / 2) === (side === 0) && towards(s, side) === 0;

  // Runs the puck on to the host's clock in the rules' steps, moving this device's mallets in the same
  // steps (only over the time since the last frame), so a fast mallet or puck can't pass through the other.
  function frame() {
    raf = 0;
    if (!root.isConnected || !G) return;
    const now = ctx.now(), to = net.snap(now), mine = mySides(), away = [0, 1].filter(i => !mine.includes(i) && !G.robot[i]);
    if (last - to > MAX_FRAME) last = to;  // the clock was put back
    const before = goals(line.shown);
    line.open(Math.max(last, to - MAX_FRAME), now);
    last = to;
    while (line.present.t + DT <= to && !line.present.done) {
      net.stepTo(line.present, line.present.t + DT);
      for (const side of mine) {
        const s = line.present, m = mal[side];
        if (!moveMallet(m, side, s.puck) || s.t <= s.serveAt || now - m.hit < HIT_GAP) continue;
        const h = line.hit(side, { at: s.t, x: m.x, y: m.y, vx: m.vx, vy: m.vy }, now);
        if (!h) continue;
        m.hit = now;
        const { seat, ...a } = h;
        tell(side, now, true);
        ctx.act({ t: "hit", ...a }, side);
      }
    }
    const late = Math.max(0, ...away.filter(i => !mine.length || theirs(line.shown, i)).map(i => remote[i].lag));
    const s = line.show(now, late, sure);
    if (goals(s) !== before) slip.clear();
    for (const side of mine) tell(side, now);
    ears.hear(ctx, s);
    draw(s, now);
    raf = requestAnimationFrame(frame);
  }

  // A goal past a player elsewhere shows once we know what they did until then, or after a while.
  function sure(was, is) {
    if (goals(was) === goals(is) || is.last.type !== "goal") return true;
    const side = 1 - is.last.side, r = remote[side], now = ctx.now();
    return G.robot[side] || mySides().includes(side) || r.heard >= is.last.at || now - is.last.at > r.lag + DOUBT_MS;
  }

  // Tells the others where this device's mallet is and its last hits: at once with a hit, often while it
  // moves, and now and then while it's still.
  function tell(side, now, hit) {
    const m = mal[side], still = m.sx === m.x && m.sy === m.y, s = line.present;
    const gap = !still || !m.still ? SEND_MS : theirs(s, side) && s.t > s.serveAt ? GUARD_MS : REST_MS;
    if (!hit && Math.abs(now - m.sent) < gap) return;
    m.sent = now; m.sx = m.x; m.sy = m.y; m.still = still;
    const h = net.pack(line.recent(side, now));
    ctx.live({ x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10, ...(h.length && { h }) }, side);
  }

  // Where to draw another device's mallet: not on top of the puck, which its own device keeps it off.
  function offPuck(m, p) {
    const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy);
    return d >= PR + MR || d < 1e-9 ? m : { x: p.x + dx / d * (PR + MR), y: p.y + dy / d * (PR + MR) };
  }

  function draw(s, now) {
    const mine = mySides();
    const off = slip.at(now), p = { x: s.puck.x + off.x, y: s.puck.y + off.y };
    put(puckEl, p.x, p.y);
    put(ring, p.x, p.y);
    ring.classList.toggle("on", !s.done && s.t <= s.serveAt);
    for (const side of [0, 1]) {
      let m;
      if (s.robot[side]) m = s.mal[side];
      else if (mine.includes(side)) m = mal[side];
      else { m = remote[side].at(now); m = offPuck(keepIn(side, m.x, m.y), p); }
      put(malEls[side], m.x, m.y);
    }
    // The score, this device's side first, and a word after a goal.
    const near = flip ? 1 : 0, far = 1 - near, col = i => G.players[i].color || "#888";
    const score = `<b style="color:${col(far)}">${s.score[far]}</b><b style="color:${col(near)}">${s.score[near]}</b>`;
    if (scoreEl.innerHTML !== score) scoreEl.innerHTML = score;
    const l = s.last, msg = l && l.type === "goal" && s.t - l.at < GOAL_MS ? (mine.includes(l.side) || l.side === ctx.from ? tx("Goal!") : mine.length || ctx.from !== undefined ? tx("Conceded") : tx("{name} scores", { name: G.players[l.side].name })) : "";
    if (msgEl.textContent !== msg) msgEl.textContent = msg;
  }

  return view;
}
