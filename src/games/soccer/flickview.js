// Button Soccer's pitch. On your turn your team's discs pulse: press on one, pull back like a slingshot
// (the dashed line shows where it goes and how hard) and let go to flick it. Every flick is then
// replayed from the rules' own roll, so each device shows the same bumps; busy() holds the hub's
// result until it has been shown.
import { FR, BR, MAX_FLICK, roll, turnOf, teamColor, computerTurn } from "./flick.js";
import { ball, player, COLORS } from "./art.js";
import { makePitch, orient, toPitch, group, put } from "./stage.js";
import { el } from "../../utils.js";

const FRAME_STEPS = 4;          // the replay keeps every 4th step of the roll
const PULL = 0.008;             // flick speed per pitch unit pulled back
const GRAB = FR * 2;            // how near a disc a press picks it
const AIM_LEN = 40;             // the aim line's length at full power
const MSG_MS = 1400;

let root, P, ballEl, discEls, ringEls, aimEl, scoreEl, msgEl, ctx, G, raf = 0;
let seen, anim, drag, msg;

export const view = {
  mount(stage, c) {
    ctx = c; G = null; seen = undefined; anim = null; drag = null; msg = null;
    root = el("div", "sc");
    P = makePitch("sc-pitch");
    discEls = []; ringEls = [];
    aimEl = group(P.layer, `<line x1="0" y1="0" x2="0" y2="0" stroke="${COLORS.aim}" stroke-width="1.6" stroke-dasharray="3 2.4" stroke-linecap="round"/>`);
    ballEl = group(P.layer, ball(BR));
    scoreEl = el("div", "sc-score ui-scale");
    msgEl = el("div", "sc-msg");
    root.append(P.svg, scoreEl, msgEl);
    stage.append(root);
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) P.svg.addEventListener(type, pointer);
    new ResizeObserver(() => G && orient(P, root, flipped())).observe(root);
  },
  render(g, c) {
    ctx = c;
    const first = seen === undefined;
    if (g.at !== seen) {
      seen = g.at;
      // A flick nobody here has seen yet is rolled again, frame by frame; one long over is just shown.
      if (g.replay && !first && ctx.now() - g.at < g.dur + 1000) startReplay(g);
      else anim = null;
      if (g.last && !first) msg = { text: words(g), at: ctx.now() + (anim ? anim.ms : 0) };
    }
    G = g;
    drag = null;
    while (discEls.length < g.discs.length) {
      ringEls.push(group(P.layer, `<circle r="${FR + 1.8}" class="sc-can"/>`));
      discEls.push(group(P.layer));
    }
    g.discs.forEach((d, i) => {
      const look = teamColor(g, d.team);
      if (discEls[i].dataset.look !== look) { discEls[i].dataset.look = look; discEls[i].innerHTML = player(FR, look, ""); }
    });
    P.layer.append(aimEl, ...ringEls, ...discEls, ballEl);
    if (!anim) orient(P, root, flipped());
    if (!raf) raf = requestAnimationFrame(frame);
  },
  busy: () => !!anim,
};

// The seat this device flicks for now, or -1.
const mySeat = () => { const s = G ? turnOf(G) : -1; return s >= 0 && ctx.mine.includes(s) && !anim ? s : -1; };
// Team 1's goal nearest when every seat here plays for team 1.
const flipped = () => !!G && ctx.mine.length > 0 && ctx.mine.every(i => G.members[1].includes(i));

function words(g) {
  const l = g.last, mine = t => ctx.mine.some(i => g.members[t].includes(i)), ours = mine(l.team) && !mine(1 - l.team);
  if (l.type === "goal") return l.own ? "Own goal!" : mine(1 - l.team) && !mine(l.team) ? "Conceded" : "Goal!";
  if (l.type === "again" && ours) return "Again!";
  return "";
}

function startReplay(g) {
  const r = g.replay, frames = [];
  let n = 0;
  const { ms } = roll(r.discs, r.ball, r.d, r.vx, r.vy, bodies => { if (n++ % FRAME_STEPS === 0) frames.push(bodies.map(b => [b.x, b.y])); });
  anim = { frames, ms, start: ctx.now(), from: r };
}

function pointer(e) {
  const seat = mySeat();
  if (seat < 0) { drag = null; return; }
  const p = toPitch(P, e);
  if (!p) return;
  if (e.type === "pointerdown") {
    let best = -1, bd = GRAB;
    G.discs.forEach((d, i) => {
      const e2 = Math.hypot(d.x - p.x, d.y - p.y);
      if (d.team === G.turn && e2 < bd) { best = i; bd = e2; }
    });
    if (best < 0) return;
    e.preventDefault();
    P.svg.setPointerCapture(e.pointerId);
    drag = { d: best, seat, x: p.x, y: p.y };
  } else if (!drag) return;
  else if (e.type === "pointermove") { drag.x = p.x; drag.y = p.y; }
  else {
    const v = flickOf(drag);
    if (e.type === "pointerup" && v) ctx.act({ t: "flick", d: drag.d, vx: v.vx, vy: v.vy }, drag.seat);
    drag = null;
  }
}

// The flick a drag makes: away from where the pointer was pulled to, harder the further.
function flickOf(dr) {
  const o = G.discs[dr.d], dx = o.x - dr.x, dy = o.y - dr.y, len = Math.hypot(dx, dy);
  if (len < FR * .6) return null;
  const speed = Math.min(len * PULL, MAX_FLICK);
  return { vx: dx / len * speed, vy: dy / len * speed };
}

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now();
  let at = null;
  if (anim) {
    const k = Math.floor((now - anim.start) / (FRAME_STEPS * 2));
    if (k < anim.frames.length) at = anim.frames[k];
    else { anim = null; orient(P, root, flipped()); ctx.redraw(); }
  }
  draw(at, now);
  raf = requestAnimationFrame(frame);
}

function draw(at, now) {
  const g = G, n = g.discs.length;
  g.discs.forEach((d, i) => {
    const p = at ? { x: at[i][0], y: at[i][1] } : d;
    put(discEls[i], p.x, p.y);
    put(ringEls[i], p.x, p.y);
  });
  put(ballEl, at ? at[n][0] : g.ball.x, at ? at[n][1] : g.ball.y);
  const seat = mySeat();
  ringEls.forEach((r, i) => r.classList.toggle("on", seat >= 0 && g.discs[i].team === g.turn && (!drag || drag.d === i)));
  // The aim: from the disc the way it will go, as long as it is hard.
  const v = drag && flickOf(drag);
  aimEl.style.display = v ? "" : "none";
  if (v) {
    const o = g.discs[drag.d], k = AIM_LEN / MAX_FLICK, line = aimEl.firstChild;
    line.setAttribute("x1", o.x); line.setAttribute("y1", o.y);
    line.setAttribute("x2", o.x + v.vx * k); line.setAttribute("y2", o.y + v.vy * k);
  }
  const near = flipped() ? 1 : 0, far = 1 - near, col = t => teamColor(g, t);
  const score = `<b style="color:${col(far)}">${g.score[far]}</b><b style="color:${col(near)}">${g.score[near]}</b>`;
  if (scoreEl.innerHTML !== score) scoreEl.innerHTML = score;
  const text = anim ? "" : msg && msg.text && now - msg.at < MSG_MS ? msg.text : !g.done && seat >= 0 && !g.last ? "Kick-off" : "";
  if (msgEl.textContent !== text) msgEl.textContent = text;
  root.classList.toggle("sc-thinking", !anim && computerTurn(g));
}
