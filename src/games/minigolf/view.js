// Mini Golf's course on screen. On your turn your ball pulses: press on it, pull back like a slingshot
// (the dashed line shows where it goes and how hard) and let go. Every putt is then replayed from the
// rules' own roll, so each device shows the same bounces; busy() holds the hub's result until it has
// been shown.
import { W, H, HOLES } from "./holes.js";
import { DT, R, MAX_PUTT, roll, bar as barAt } from "./course.js";
import { turnOf, holeOf, computerTurn, total } from "./rules.js";
import { hole, cup, ball, bar, COLORS } from "./art.js";
import { makeBoard, orient, group, put } from "../board.js";
import { slingshot, replay, flickPad } from "../slingshot.js";
import { noisy, turns, along } from "../noisy.js";
import { SOUNDS } from "./sounds.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: tx, msg: say, tr } = scope("minigolf");

const PULL = 0.006;   // putt speed per course unit pulled back
const MSG_MS = 1600;

let root, B, courseEl, cupEl, barEls, ballEls, ringEl, shot, hudEl, hudKey, msgEl, ctx, G, raf = 0;
let seen, shown, anim, msg;
const sound = noisy(SOUNDS);

export const view = {
  mount(stage, c) {
    ctx = c; G = null; seen = undefined; shown = -1; anim = null; msg = null;
    root = el("div", "mg");
    B = makeBoard("mg-course", "", { w: W, h: H, padX: 7, padY: 7 });
    courseEl = group(B.layer); cupEl = group(B.layer, cup()); barEls = [];
    ringEl = group(B.layer, `<circle r="${R + 2}" class="mg-can"/>`);
    ballEls = [];
    shot = slingshot(B, {
      pieces: () => { const s = mySeat(); return s < 0 ? [] : [{ id: s, x: G.balls[s].x, y: G.balls[s].y }]; },
      fire: (seat, vx, vy) => ctx.act({ t: "putt", vx, vy }, seat),
      grab: 12, pull: PULL, max: MAX_PUTT, dead: 1.5, color: COLORS.aim,
    });
    hudEl = el("div", "mg-hud ui-scale"); hudKey = null;
    msgEl = el("div", "mg-msg");
    root.append(B.svg, hudEl, msgEl);
    stage.append(root);
    new ResizeObserver(() => G && orient(B, root, false)).observe(root);
  },
  render(g, c) {
    ctx = c;
    const first = seen === undefined;
    if (g.at !== seen) {
      seen = g.at;
      // A putt nobody here has seen yet is rolled again, frame by frame; one long over is just shown.
      if (g.replay && !first && ctx.now() - g.at < g.dur + 1000) startReplay(g);
      else anim = null;
      if (g.last && !first) msg = { text: words(g), at: ctx.now() + (anim ? anim.ms : 0) };
    }
    G = g;
    shot.cancel();
    while (ballEls.length < g.players.length) ballEls.push(group(B.layer));
    g.players.forEach((p, i) => {
      const look = p.color || COLORS.computer[0];
      if (ballEls[i].dataset.look !== look) { ballEls[i].dataset.look = look; ballEls[i].innerHTML = ball(R, look); }
    });
    B.layer.append(ringEl, shot.line, ...ballEls);
    orient(B, root, false);
    if (!raf) raf = requestAnimationFrame(frame);
  },
  busy: () => !!anim,
};

// The seat this device putts for now, or -1.
const mySeat = () => { const s = G ? turnOf(G) : -1; return s >= 0 && ctx.mine.includes(s) && !anim ? s : -1; };

function words(g) {
  const l = g.last;
  if (l.type === "wet") return tx("Splash! +1");
  if (l.type === "cap") return tx("Picked up");
  if (l.type !== "in") return "";
  if (l.n === 1) return tx("Hole in one!");
  return { [-3]: tx("Albatross!"), [-2]: tx("Eagle!"), [-1]: tx("Birdie!"), 0: tx("Par"), 1: tx("Bogey") }[l.n - l.par] || tx("In");
}

function startReplay(g) {
  const r = g.replay;
  anim = replay(each => roll(r.h, r.from, r.vx, r.vy, r.t0, (b, t) => each(() => [b.x, b.y, t])).ms, { dt: DT, start: ctx.now() });
  anim.from = r;
  const l = g.last || {}, end = l.type === "in" && l.n === 1 ? "ace" : l.type;
  anim.heard = along([
    { at: 0, id: "putt", v: Math.hypot(r.vx, r.vy) / MAX_PUTT },
    ...turns(anim.frames, f => f, 4 * DT, MAX_PUTT).map(k => ({ ...k, id: "wall" })),
    ...(end in SOUNDS && end !== "putt" ? [{ at: anim.ms, id: end }] : []),
  ]);
}

// Draws hole h's fixed parts when it changes.
function showHole(h) {
  if (shown === h) return;
  shown = h;
  courseEl.innerHTML = hole(h);
  put(cupEl, ...HOLES[h].cup);
  barEls.forEach(b => b.remove());
  barEls = (HOLES[h].bars || []).map(o => group(B.layer, bar(o.b[0] - o.a[0], o.b[1] - o.a[1])));
  B.layer.append(...barEls, ringEl, shot.line, ...ballEls);
}

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now();
  let at = null;
  if (anim) {
    anim.heard(now - anim.start, k => sound(ctx, k.id, k.v));
    at = anim.at(now);
    if (!at) { anim = null; ctx.redraw(); }
  }
  draw(at, now);
  raf = requestAnimationFrame(frame);
}

// The hole, and the computers' strokes (the player strip only lists people). Drawn every frame, so
// it's rebuilt only when what it says has changed. Names go in as text.
function drawHud(g) {
  const cpus = g.players.map((p, i) => ({ color: p.color, text: `${who(p.name)}: ${total(g, i)}`, on: p.cpu && !p.out })).filter(c => c.on);
  const lines = g.done ? [] : [tx("Hole {n}", { n: g.hole + 1 }), `/${g.holes.length}`,
    tx("{hole} · par {par}", { hole: tr(HOLES[holeOf(g)].name), par: HOLES[holeOf(g)].par })];
  const key = JSON.stringify([lines, cpus]);
  if (hudKey === key) return;
  hudKey = key;
  if (g.done) return hudEl.replaceChildren();
  const holeLine = el("b", "", lines[0]);
  holeLine.append(el("small", "", lines[1]));
  hudEl.replaceChildren(holeLine, el("span", "", lines[2]), ...cpus.map(c => {
    const row = el("i"), dot = el("em");
    dot.style.background = c.color;
    row.append(dot, c.text);
    return row;
  }));
}

function draw(at, now) {
  const g = G, h = at ? anim.from.h : holeOf(g) ?? anim?.from.h;
  if (h === undefined) return;
  showHole(h);
  const t = at ? at[2] : now;
  (HOLES[h].bars || []).forEach((o, i) => { const [x, y] = barAt(o, t); put(barEls[i], x, y); });
  // The rolling ball follows the replay; the others wait where they are (in the cup: out of sight).
  g.balls.forEach((b, i) => {
    const rolling = at && i === anim.from.seat, show = rolling || (!at || h === holeOf(g)) && !b.done && !g.players[i].out;
    ballEls[i].style.display = show ? "" : "none";
    if (rolling) put(ballEls[i], at[0], at[1]);
    else if (show) put(ballEls[i], b.x, b.y);
  });
  const on = g.done ? -1 : g.turn;
  if (on >= 0 && !at) { B.layer.append(ballEls[on]); put(ringEl, g.balls[on].x, g.balls[on].y); }
  ringEl.classList.toggle("on", mySeat() >= 0);
  shot.draw();
  drawHud(g);
  const text = at ? "" : msg && msg.text && now - msg.at < MSG_MS ? msg.text : "";
  if (msgEl.textContent !== text) msgEl.textContent = text;
  root.classList.toggle("mg-thinking", !at && computerTurn(g));
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = flickPad(() => shot, { aim: say("Aim"), fine: say("Turn a little, harder or softer"), fire: say("Putt"), cancel: say("Stop aiming") },
  { rumble: { putt: [.3, .4, 60], wall: [0, .3, 40], wet: [.4, .2, 250], in: [.2, .6, 160], ace: [.8, .8, 400] } });
