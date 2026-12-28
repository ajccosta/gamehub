// Button Soccer's pitch. On your turn your team's discs pulse: press on one, pull back like a slingshot
// (the dashed line shows where it goes and how hard) and let go to flick it. Every flick is then
// replayed from the rules' own roll, so each device shows the same bumps; busy() holds the hub's
// result until it has been shown.
import { FR, BR, MAX_FLICK, roll, turnOf, teamColor, computerTurn } from "./flick.js";
import { ball, player, COLORS } from "./art.js";
import { DT } from "./pitch.js";
import { makePitch, orient, group, put } from "./stage.js";
import { slingshot, replay, flickPad } from "../slingshot.js";
import { noisy, turns, along } from "../noisy.js";
import { BUTTON_SOUNDS } from "./sounds.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t: tx, msg: say } = scope("soccer");

const FRAME_STEPS = 4;          // the replay keeps every 4th step of the roll
const PULL = 0.008;             // flick speed per pitch unit pulled back
const GRAB = FR * 2;            // how near a disc a press picks it
const AIM_LEN = 40;             // the aim line's length at full power
const MSG_MS = 1400;

let root, P, ballEl, discEls, ringEls, shot, scoreEl, msgEl, ctx, G, raf = 0;
let seen, anim, msg;
const sound = noisy(BUTTON_SOUNDS);

export const view = {
  mount(stage, c) {
    ctx = c; G = null; seen = undefined; anim = null; msg = null;
    root = el("div", "sc");
    P = makePitch("sc-pitch");
    discEls = []; ringEls = [];
    shot = slingshot(P, {
      pieces: () => mySeat() < 0 ? [] : G.discs.map((d, i) => ({ id: i, x: d.x, y: d.y, team: d.team })).filter(d => d.team === G.turn),
      fire: (d, vx, vy) => ctx.act({ t: "flick", d, vx, vy }, mySeat()),
      grab: GRAB, pull: PULL, max: MAX_FLICK, aim: AIM_LEN, color: COLORS.aim,
    });
    ballEl = group(P.layer, ball(BR));
    scoreEl = el("div", "sc-score ui-scale");
    msgEl = el("div", "sc-msg");
    root.append(P.svg, scoreEl, msgEl);
    stage.append(root);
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
    shot.cancel();
    while (discEls.length < g.discs.length) {
      ringEls.push(group(P.layer, `<circle r="${FR + 1.8}" class="sc-can"/>`));
      discEls.push(group(P.layer));
    }
    g.discs.forEach((d, i) => {
      const look = teamColor(g, d.team);
      if (discEls[i].dataset.look !== look) { discEls[i].dataset.look = look; discEls[i].innerHTML = player(FR, look, ""); }
    });
    P.layer.append(shot.line, ...ringEls, ...discEls, ballEl);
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
  if (l.type === "goal") return l.own ? tx("Own goal!") : mine(1 - l.team) && !mine(l.team) ? tx("Conceded") : tx("Goal!");
  if (l.type === "again" && ours) return tx("Again!");
  return "";
}

function startReplay(g) {
  const r = g.replay;
  anim = replay(each => roll(r.discs, r.ball, r.d, r.vx, r.vy, bodies => each(() => bodies.map(b => [b.x, b.y]))).ms, { every: FRAME_STEPS, dt: DT, start: ctx.now() });
  const bodies = (anim.frames[0] || []).map((_, i) => turns(anim.frames, f => f[i], FRAME_STEPS * DT, MAX_FLICK)).flat();
  anim.heard = along([
    { at: 0, id: "flick", v: Math.hypot(r.vx, r.vy) / MAX_FLICK },
    ...bodies.filter(k => k.at > 40).map(k => ({ ...k, id: "hit" })),
    ...(g.last && g.last.type in BUTTON_SOUNDS ? [{ at: anim.ms, id: g.last.type }] : []),
  ]);
}

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now();
  let at = null;
  if (anim) {
    anim.heard(now - anim.start, k => sound(ctx, k.id, k.v));
    at = anim.at(now);
    if (!at) { anim = null; orient(P, root, flipped()); ctx.redraw(); }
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
  const held = shot.held();
  ringEls.forEach((r, i) => r.classList.toggle("on", seat >= 0 && g.discs[i].team === g.turn && (!held || held.id === i)));
  shot.draw();
  const near = flipped() ? 1 : 0, far = 1 - near, col = t => teamColor(g, t);
  const score = `<b style="color:${col(far)}">${g.score[far]}</b><b style="color:${col(near)}">${g.score[near]}</b>`;
  if (scoreEl.innerHTML !== score) scoreEl.innerHTML = score;
  const text = anim ? "" : msg && msg.text && now - msg.at < MSG_MS ? msg.text : !g.done && seat >= 0 && !g.last ? tx("Kick-off") : "";
  if (msgEl.textContent !== text) msgEl.textContent = text;
  root.classList.toggle("sc-thinking", !anim && computerTurn(g));
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = flickPad(() => shot, {
  aim: say("Aim"), fine: say("Turn a little, harder or softer"), next: say("Choose a disc"), fire: say("Flick"), cancel: say("Stop aiming"),
}, { rumble: { flick: [.3, .4, 60], hit: [.2, .4, 50], goal: [.9, .9, 450], miss: [.2, .2, 150] } });
