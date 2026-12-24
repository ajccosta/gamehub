// The big screen: the table from behind the player's end, or from behind both when two phones play, each
// in its own half of the screen. It runs the game on from the last state to the host's clock and takes the
// swings in as they are heard; a ball that turns out to be elsewhere glides there. It also keeps the
// numbers this prototype is for: how fast the sensors speak and how long a swing takes to show.
import { net, stepTo, FOLLOW, DT, dirOf, toTable, server, waiting } from "./rules.js";
import { TABLE, BALL, cross, unit } from "./physics.js";
import { COLORS, PADDLE } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { camera } from "../pool/eye.js";
import { Timeline } from "../../shared.js";
import { Fade } from "../../smooth.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t } = scope("tabletennis");
const MAX_FRAME = 50, CM = 100, HALF = TABLE.L / 2, SIDE = TABLE.W / 2, FLOOR = -TABLE.H;
const TRAIL_MS = 130, RING_MS = 620, WIND = 170, KEPT = 20, WORD_MS = 1300;
const REST = { n: [1, 0, 0], u: [0, 0, 1] };                    // held upright, looking ahead
const ROBOT = { n: [1, 0, 0], u: [0, .75, .66] };
const WHY = { net: () => t("Net"), out: () => t("Out"), missed: () => t("Missed") };

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const usual = l => l.length < 3 ? 0 : [...l].sort((a, b) => a - b)[l.length - 3];      // the worst but two
const median = l => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0;

// Where and when the ball now coming to `seat` is best met: the top of its bounce there. null if it won't be.
function meeting(s, seat) {
  if (s.dead || s.by === seat) return null;
  const a = JSON.parse(JSON.stringify(s));
  a.robot = [false, false]; a.sw = [null, null];
  for (let i = 0; i < 260; i++) {
    stepTo(a, a.t + 4 * DT);
    if (a.dead) return null;
    if (a.up === 1 && a.ball.vz <= 0) return { at: a.t, p: [a.ball.x, a.ball.y, a.ball.z] };
  }
  return null;
}

export function makeTable(stage) {
  const root = el("div", "tt tt-table"), canvas = el("canvas"), score = el("div", "tt-score"), word = el("div", "tt-word"), numbers = el("div", "tt-numbers");
  root.append(canvas, score, word, numbers);
  stage.append(root);
  const pen = canvas.getContext("2d"), slip = new Fade(120);
  let height = 0;                       // what is left (m) of a jump up or down, beside slip's x and y
  let G, ctx, raf = 0, last = 0, late = 0, waits = [], heardAt = 0, drawnAt = 0, trail = [], plans = [null, null], wide = 0, high = 0;
  const hands = [0, 1].map(side => ({ p: [-dirOf(side) * (HALF + .4), dirOf(side) * .2, .12], n: REST.n, u: REST.u, live: null, swing: null }));
  const measured = [0, 1].map(() => ({ rate: 0, find: 0, seen: new Set(), heard: new Map(), sent: [], held: [], shown: [], off: [] }));
  sound.ready();

  const line = new Timeline(net, (was, is) => {
    if (was.dead !== is.dead || is.t <= is.serveAt) { slip.clear(); return; }
    const o = slip.at(ctx.now()), left = height * (o.x || o.y ? 1 : 0);
    height = left + was.ball.z - is.ball.z;
    slip.jump(was.ball.x - is.ball.x, was.ball.y - is.ball.y, ctx.now());
    trail = [];
  });

  // ---- The numbers ----
  // A swing's time to the screen ends with the first frame that has it, which the display then still has to show.
  function measure(s, now) {
    for (const seat of [0, 1]) {
      const m = measured[seat], sw = s.sw[seat], from = [sw && sw.at, ...s.ev.filter(e => e.seat === seat && e.sw).map(e => e.sw)];
      for (const at of from) if (at && !m.seen.has(at)) { m.seen.add(at); if (now - at < 2000) {
        m.shown = [...m.shown, now - at].slice(-KEPT);
        if (m.heard.has(at)) { const [when, find] = m.heard.get(at); m.sent = [...m.sent, when - at - find].slice(-KEPT); m.held = [...m.held, now - when].slice(-KEPT); m.heard.clear(); }
      } }
      for (const e of s.ev) if (e.k === "hit" && e.seat === seat && e.sw && !m.seen.has("o" + e.sw)) { m.seen.add("o" + e.sw); m.off = [...m.off, e.off].slice(-KEPT); }
    }
  }
  function tell(s) {
    const rows = [0, 1].filter(i => !s.robot[i]).map(i => {
      const m = measured[i], y = s.tally[i], off = median(m.off);
      return [who(s.players[i].name),
        t("{n} readings a second", { n: m.rate || "–" }),
        m.shown.length ? t("Swing to screen: {ms} ms, at worst {worst}", { ms: Math.round(median(m.shown)), worst: Math.round(Math.max(...m.shown)) }) : t("Swing to screen: –"),
        t("finding {a} + sending {b} + showing {c}", { a: m.find || "–", b: m.sent.length ? Math.round(median(m.sent)) : "–", c: m.held.length ? Math.round(median(m.held)) : "–" }),
        t("Timing: {ms} ms", { ms: (off > 0 ? "+" : "") + off }),
        t("{hit} hit, {whiff} missed the ball, {none} never came, {idle} with no ball", y)];
    });
    const text = JSON.stringify(rows);
    if (numbers.dataset.said === text) return;
    numbers.dataset.said = text;
    numbers.replaceChildren(...rows.map(([name, ...r]) => { const box = el("div"); box.append(el("b", "", name), ...r.map(x => el("span", "", x))); return box; }));
  }

  // ---- What happened ----
  function news(s, now) {
    for (const e of s.ev) {
      if (e.at <= heardAt) continue;
      heardAt = e.at;
      const make = SOUNDS[e.k];
      if (make) sound.play(make, e.k === "hit" ? Math.min(1, e.v / 12) : .6);
      if (e.k === "hit") hands[e.seat].swing = { at: e.sw ? e.sw + FOLLOW : e.at, dir: hands[e.seat].dir };
    }
    const point = s.ev.findLast(e => e.k === "point"), fresh = point && now - point.at < WORD_MS;
    word.textContent = waiting(s) ? t("Waiting for {name}'s phone", { name: who(s.players[s.ready.indexOf(false)].name) }) : fresh ? `${WHY[point.why]()} · ${t("point for {name}", { name: who(s.players[point.seat].name) })}` : "";
  }

  // ---- The paddles ----
  // A phone can't say where it is, so its paddle goes to where the ball will be met, and swings through there.
  function move(s, seat, ms) {
    const h = hands[seat], d = dirOf(seat), sw = s.sw[seat], ease = 1 - Math.exp(-ms / 90);
    const coming = !s.dead && s.by !== seat, key = coming ? s.ev.filter(e => e.k !== "table").map(e => e.at).pop() + s.by * .5 : null;
    if (!coming) plans[seat] = null;
    else if (!plans[seat] || plans[seat].key !== key) plans[seat] = { key, to: s.t > s.serveAt ? meeting(s, seat) : null };
    const to = coming && plans[seat] && plans[seat].to;
    if (sw) { h.swing = { at: sw.at + FOLLOW, dir: unit(toTable(seat, sw.v)) }; }
    else if (s.robot[seat] && to) h.swing = { at: to.at, dir: [d, 0, .25] };
    const swinging = h.swing && Math.abs(s.t - h.swing.at) < WIND;
    if (!swinging || to && s.t < h.swing.at) {
      const home = to ? [Math.abs(to.p[0]) < .5 ? -d * .5 : to.p[0], s.robot[seat] ? (to.p[1] + s.bot[seat]) / 2 : to.p[1], Math.max(.06, to.p[2])]
        : s.serve && s.by === seat && !s.dead ? [-d * 1.75, d * .25, .25] : [-d * (HALF + .4), d * .2, .12];
      h.p = mix(h.p, home, s.t + 40 > (h.swing || {}).at && to ? 1 : ease);
    }
    const hold = s.robot[seat] ? ROBOT : h.live || REST;
    h.n = mix(h.n, hold.n, 1 - Math.exp(-ms / 25)); h.u = mix(h.u, hold.u, 1 - Math.exp(-ms / 25));
    // Through the ball: back before it, at it on time, on past it, and home.
    const k = h.swing ? (s.t - h.swing.at) / WIND : 9, reach = k > -1 && k < 2 ? (k < 1 ? Math.sin(k * Math.PI / 2) * .3 * Math.min(1, 2 + 2 * k) : .3 * (2 - k)) : 0, dir = (h.swing && h.swing.dir) || [d, 0, .2];
    h.at = h.p.map((v, i) => v + dir[i] * reach);
    h.dir = dir;
  }
  function drawPaddle(eye, seat) {
    const h = hands[seat], n = unit(toTable(seat, h.n)), up = unit(toTable(seat, h.u)), across = cross(up, n);
    const seenFrom = [eye.x / CM - h.at[0], eye.y / CM - h.at[1], eye.z / CM - h.at[2]], front = n[0] * seenFrom[0] + n[1] * seenFrom[1] + n[2] * seenFrom[2] > 0;
    for (const part of PADDLE) {
      const pts = part.points.map(([x, y]) => h.at.map((v, i) => v * CM + across[i] * x + up[i] * y));
      if (part.color === "front") { fill(eye, pts.map(p => p.map((v, i) => v + (front ? -n[i] : n[i]) * 1)), "wood"); fill(eye, pts, front ? "front" : "back"); } else fill(eye, pts, part.color);
    }
  }

  // ---- The picture ----
  let cx = 0, cy = 0;
  function path(eye, points, open) {
    const v = eye.clip(points, open);
    pen.beginPath();
    v.forEach((p, i) => pen[i ? "lineTo" : "moveTo"](cx + p.x, cy + p.y));
    if (!open) pen.closePath();
    return v.length > 1;
  }
  function fill(eye, points, color) { if (path(eye, points)) { pen.fillStyle = COLORS[color]; pen.fill(); } }
  const flat = (x0, x1, y0, y1, z) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [x * CM, y * CM, z * CM]);
  const upright = (x, y0, y1, z0, z1) => [[y0, z0], [y1, z0], [y1, z1], [y0, z1]].map(([y, z]) => [x * CM, y * CM, z * CM]);
  function spot(eye, p, r, style, line) {
    const o = eye.see(p.map(v => v * CM));
    if (!o) return;
    pen.beginPath(); pen.arc(cx + o.x, cy + o.y, Math.max(1.5, r * CM * o.k), 0, 7);
    if (line) { pen.strokeStyle = style; pen.lineWidth = line; pen.stroke(); } else { pen.fillStyle = style; pen.fill(); }
  }
  function shade(eye, [x, y, z]) {
    const on = Math.abs(x) < HALF && Math.abs(y) < SIDE && z > -.02, h = on ? .002 : FLOOR, r = BALL.R * (1.1 + Math.max(0, z) * .8);
    if (path(eye, Array.from({ length: 14 }, (_, i) => [(x + r * Math.cos(i * .449)) * CM, (y + r * Math.sin(i * .449)) * CM, h * CM]))) { pen.fillStyle = `rgba(0,0,0,${on ? .38 : .2})`; pen.fill(); }
  }
  function draw(s, side, x, y, w, h) {
    const d = dirOf(side), tall = h > w, f = Math.min(w * (tall ? 1.6 : 1.05), h * 1.45), line2 = Math.max(1, f / 900);
    const eye = camera({ x: -d * (HALF + 1.75) * CM, y: 0, z: 88, heading: d > 0 ? 0 : Math.PI, pitch: .27, f });
    cx = x + w / 2; cy = y + h * .5;
    pen.save();
    pen.beginPath(); pen.rect(x, y, w, h); pen.clip();
    pen.fillStyle = COLORS.wall; pen.fillRect(x, y, w, h);
    const long = flat(-6, 6, -9, 9, FLOOR);
    fill(eye, long, "floor");
    fill(eye, flat(d > 0 ? HALF + 1.6 : -6, d > 0 ? 6 : -HALF - 1.6, -9, 9, FLOOR), "far");
    // Legs, then the top with its near edge.
    for (const lx of [-d * -.95, -d * .95]) for (const ly of [-.55, .55]) fill(eye, upright(lx, ly - .03, ly + .03, FLOOR, -.02), "post");
    const b = s.ball, o = slip.at(ctx.now()), k = slip.x || slip.y ? (Math.abs(slip.x) > Math.abs(slip.y) ? o.x / slip.x : o.y / slip.y) : 0;
    const ball = [b.x + o.x, b.y + o.y, Math.max(b.z + height * k, FLOOR + BALL.R)], under = ball[2] < 0;
    const paint = () => {
      const seen = trail.filter(p => s.t - p.t < TRAIL_MS);
      for (const p of seen) spot(eye, p.p, BALL.R * (1 - (s.t - p.t) / TRAIL_MS) * .9, "rgba(255,210,63,.28)");
      spot(eye, ball, BALL.R, COLORS.ball);
    };
    if (under) { shade(eye, ball); paint(); }
    drawPaddle(eye, 1 - side);
    fill(eye, flat(-HALF, HALF, -SIDE, SIDE, 0), "table");
    fill(eye, upright(-d * HALF, -SIDE, SIDE, -.03, 0), "edge");
    pen.strokeStyle = COLORS.line; pen.lineWidth = 2 * line2;
    const E = .01;
    if (path(eye, flat(-HALF + E, HALF - E, -SIDE + E, SIDE - E, 0))) pen.stroke();
    pen.lineWidth = line2;
    if (path(eye, [[-HALF * CM, 0, 0], [HALF * CM, 0, 0]], true)) pen.stroke();
    if (!under) shade(eye, ball);
    const beyond = ball[0] * d > 0;
    if (!under && beyond) paint();
    const W = TABLE.NET_W / 2;
    pen.globalAlpha = .5; fill(eye, upright(0, -W, W, 0, TABLE.NET), "net"); pen.globalAlpha = 1;
    pen.strokeStyle = COLORS.line; pen.lineWidth = 3 * line2;
    if (path(eye, [[0, -W * CM, TABLE.NET * CM], [0, W * CM, TABLE.NET * CM]], true)) pen.stroke();
    for (const y of [-W, W]) fill(eye, upright(0, y - .012, y + .012, -.04, TABLE.NET + .01), "post");
    // The ring closes on the ball when the swing should be fastest.
    const to = !s.robot[side] && plans[side] && plans[side].to, left = to ? to.at - FOLLOW - s.t : -1;
    if (!under && !beyond) paint();
    drawPaddle(eye, side);
    if (to && left > -90 && left < RING_MS) {
      pen.globalAlpha = left > 0 ? .35 + .65 * (1 - left / RING_MS) : 1 + left / 90;
      spot(eye, to.p, .05, COLORS.line, 2 * line2);
      if (left > 0) spot(eye, to.p, .05 + .3 * left / RING_MS, COLORS.ball, 3 * line2);
      pen.globalAlpha = 1;
    }
    pen.restore();
  }

  function frame() {
    raf = 0;
    if (!root.isConnected || !G) return;
    const now = ctx.now(), to = net.snap(now), scale = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (w !== wide || h !== high) { canvas.width = wide = w; canvas.height = high = h; }
    line.open(Math.max(last, to - MAX_FRAME), now);
    last = to;
    const s = line.show(now, late), ms = drawnAt ? Math.min(100, Math.max(0, now - drawnAt)) : 16;
    drawnAt = now;
    if (trail.length && (s.t < trail[trail.length - 1].t || s.t <= s.serveAt)) trail = [];
    if (s.t > s.serveAt) trail = [...trail, { t: s.t, p: [s.ball.x, s.ball.y, s.ball.z] }].slice(-12);
    measure(s, now); news(s, now);
    for (const seat of [0, 1]) move(s, seat, ms);
    const people = [0, 1].filter(i => !s.robot[i]), sides = people.length ? people : [0];
    if (w && h) sides.forEach((side, i) => {
      const n = sides.length, across = w > h;
      draw(s, side, across ? w * i / n : 0, across ? 0 : h * i / n, across ? w / n : w, across ? h : h / n);
    });
    numbers.dataset.split = sides.length < 2 ? "" : w > h ? "across" : "down";      // each player's in their own part
    if (sides.length > 1) { pen.fillStyle = COLORS.line; if (w > h) pen.fillRect(w / 2 - scale, 0, 2 * scale, h); else pen.fillRect(0, h / 2 - scale, w, 2 * scale); }
    tellScore(s);
    tell(s);
    raf = requestAnimationFrame(frame);
  }
  function tellScore(s) {
    const text = JSON.stringify([s.score, s.by, s.players.map(p => p.name), server(s)]);
    if (score.dataset.said === text) return;
    score.dataset.said = text;
    score.replaceChildren(...[0, 1].map(i => { const side = el("span", "tt-side" + (server(s) === i ? " on" : "")); side.append(el("i"), el("span", "", who(s.players[i].name)), el("b", "", String(s.score[i]))); side.style.setProperty("--own", s.players[i].color || "#888"); return side; }));
  }

  return {
    render(g, c) { ctx = c; if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); if (!raf) raf = requestAnimationFrame(frame); },
    live(seat, data, acts) {
      const ok = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), m = measured[seat], now = ctx.now();
      if (ok(data.n) && ok(data.u)) hands[seat].live = { n: data.n, u: data.u };
      if (Number.isFinite(data.r)) m.rate = Math.round(data.r);
      if (Number.isFinite(data.f)) m.find = Math.round(data.f);
      if (G && !G.robot[seat]) for (const a of acts) {
        const h = net.hit(seat, a);
        if (h && !m.seen.has(h.at) && !m.heard.has(h.at)) m.heard.set(h.at, [now, m.find]);
        // Swings mostly heard after their moment with the ball: show things that much later. One slow
        // message among the last few doesn't count, or a single hiccup would slow the whole game.
        if (line.add(h, now)) { waits = [...waits, now - h.at - FOLLOW + 10].slice(-8); late = Math.max(0, Math.min(150, usual(waits))); }
      }
    },
    close() { G = null; root.remove(); },
  };
}
