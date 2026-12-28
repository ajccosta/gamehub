// The big screen: the table from behind the player's end, or from behind both when two phones play, each
// in its own half of the screen. It runs the game on from the last state to the host's clock and takes the
// swings in as they are heard; a ball that turns out to be elsewhere glides there. A player's paddle is
// where their hand was FOLLOW ago, in the picture as in the rules. It also keeps the numbers this prototype
// is for: how fast the sensors speak and how long a hit takes to show.
import { net, faultOf, flight, flightKey, place, helpOf, FOLLOW, dirOf, toTable, server, waiting, holding, thrown } from "./rules.js";
import { TABLE, BALL, cross, unit } from "./physics.js";
import { COLORS, PADDLE } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { makeFilm } from "./film.js";
import { makeFiles, heardPhone, finished } from "./files.js";
import { isId } from "./record.js";
import { eyeOf, lens } from "./lens.js";
import { Timeline } from "../../shared.js";
import { Fade } from "../../smooth.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t, tr } = scope("tabletennis");
const MAX_FRAME = 50, CM = 100, HALF = TABLE.L / 2, SIDE = TABLE.W / 2, FLOOR = -TABLE.H;
const TRAIL_MS = 130, RING_MS = 620, RING = .09, WIND = 170, KEPT = 20, WORD_MS = 1300;
const PULL_MS = 140;      // a paddle within reach of the ball glides on to it in this long before they meet
const SERVE_AT = .35;     // m above the table: the ring for a serve is where the ball is as it falls past this
const REST = { n: [1, 0, 0], u: [0, 0, 1] };                    // held upright, looking ahead
const ROBOT = { n: [1, 0, 0], u: [0, .75, .66] };
const WHY = { net: () => t("Net"), out: () => t("Out"), missed: () => t("Missed") };
const why = (s, point) => { const f = faultOf(s, point); return f ? tr(f.name) : WHY[point.why](); };

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const usual = l => l.length < 3 ? 0 : [...l].sort((a, b) => a - b)[l.length - 3];      // the worst but two
const median = l => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0;

// The newest place hasn't come yet: on from the last one for a moment, slowing down to a stop.
const GUESS = .05;        // s
function ahead(o, at) {
  const T = Math.min(GUESS * 2, (at - o.at) / 1000), far = T - T * T / (4 * GUESS);
  return { ...o, p: o.p.map((v, j) => v + o.v[j] * far) };
}
// A hand between two of the places the phone sent, along the curve its speeds make.
function between(live, at) {
  const i = live.findIndex(o => o.at >= at);
  if (i < 0) return ahead(live[live.length - 1], at);
  if (!i) return live[0];
  const a = live[i - 1], b = live[i], T = (b.at - a.at) / 1000, k = (at - a.at) / (b.at - a.at), q = 1 - k;
  if (T > .2) return b;
  const p = a.p.map((v, j) => q * q * (1 + 2 * k) * v + k * q * q * T * a.v[j] + k * k * (3 - 2 * k) * b.p[j] - k * k * q * T * b.v[j]);
  return { p, n: mix(a.n, b.n, k), u: mix(a.u, b.u, k) };
}

export function makeTable(stage) {
  const root = el("div", "tt tt-table"), canvas = el("canvas"), score = el("div", "tt-score"), word = el("div", "tt-word"), numbers = el("div", "tt-numbers");
  root.append(canvas, score, word, numbers);
  stage.append(root);
  const pen = canvas.getContext("2d"), slip = new Fade(120);
  let height = 0;                       // what is left (m) of a jump up or down, beside slip's x and y
  let G, ctx, film = null, files = null, corner = null, raf = 0, last = 0, late = 0, waits = [], heardAt = 0, drawnAt = 0, trail = [], plans = [null, null], wide = 0, high = 0;
  const hands = [0, 1].map(side => ({ p: [-dirOf(side) * (HALF + .4), dirOf(side) * .2, .12], n: REST.n, u: REST.u, live: [], swing: null, pull: [0, 0], served: 0, seen: {} }));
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
      const m = measured[seat], from = s.ev.filter(e => e.seat === seat && e.sw).map(e => e.sw);
      for (const at of from) if (at && !m.seen.has(at)) { m.seen.add(at); if (now - at < 2000) {
        m.shown = [...m.shown, now - at].slice(-KEPT);
        if (m.heard.has(at)) { const [when, find] = m.heard.get(at); m.sent = [...m.sent, when - at - find].slice(-KEPT); m.held = [...m.held, now - when].slice(-KEPT); m.heard.clear(); }
      } }
      for (const e of s.ev) if (e.k === "hit" && e.seat === seat && e.sw && !m.seen.has("o" + e.sw)) { m.seen.add("o" + e.sw); m.off = [...m.off, e.off].slice(-KEPT); }
    }
  }
  function tell(s) {
    const rows = [0, 1].filter(i => !s.robot[i]).map(i => {
      const m = measured[i], y = s.tally[i], off = m.off.length ? median(m.off) : "–";
      return [who(s.players[i].name),
        t("{n} readings a second", { n: m.rate || "–" }),
        m.shown.length ? t("Hand to screen: {ms} ms, at worst {worst}", { ms: Math.round(median(m.shown)), worst: Math.round(Math.max(...m.shown)) }) : t("Hand to screen: –"),
        t("finding {a} + sending {b} + showing {c}", { a: m.find || "–", b: m.sent.length ? Math.round(median(m.sent)) : "–", c: m.held.length ? Math.round(median(m.held)) : "–" }),
        t("Off centre: {cm} cm", { cm: off }),
        t("{hit} hit, {whiff} out of reach, {none} never met", y)];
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
      if (e.k === "hit") hands[e.seat].swing = { at: e.at, dir: hands[e.seat].dir };
    }
    const point = s.ev.findLast(e => e.k === "point"), fresh = point && now - point.at < WORD_MS;
    word.textContent = waiting(s) ? t("Waiting for {name}'s phone", { name: who(s.players[s.ready.indexOf(false)].name) }) : fresh ? `${why(s, point)} · ${t("point for {name}", { name: who(s.players[point.seat].name) })}`
      : holding(s, s.by) ? t("{name} serves: throw the ball up", { name: who(s.players[s.by].name) }) : "";
  }

  // ---- The paddles ----
  // The ball coming to a side, worked out once for each time it is hit.
  function look(s, seat) {
    const key = flightKey(s), old = plans[seat];
    return old && old.key === key ? old.path : (plans[seat] = { key, path: flight(s, seat) }).path;
  }
  const move = (s, seat, ms) => (s.robot[seat] ? run : carry)(s, seat, ms);
  // A player's paddle is where they carry it. Just before it meets a ball it can reach, it glides the rest of
  // the way, so the ball is seen to leave from it.
  function carry(s, seat, ms) {
    const h = hands[seat], d = dirOf(seat), now = h.live.length ? between(h.live, s.t) : { p: [0, 0, 0], ...REST };
    const at = place(seat, now.p), path = look(s, seat), high = path.filter(p => p.z > -.1);
    // Where they'll meet: no further back than the hand rests, so that drawing back for a swing doesn't take the
    // ring along; once the ball is past there, where the paddle really is.
    const meet = x => high.find(p => (p.x - x) * d <= 0), ahead = meet(place(seat, [Math.max(0, now.p[0]), 0, 0])[0]);
    // One they threw up themselves is best hit just above there, as it comes down.
    const up = thrown(s, seat), hit = s.ev.findLast(e => e.k === "hit" && e.seat === seat);
    h.to = up ? path.find(p => p.z < SERVE_AT) || null : s.by === seat ? null : (ahead && ahead.t > s.t ? ahead : meet(at[0])) || high[high.length - 1] || null;
    h.n = now.n; h.u = now.u;
    const off = h.to && [h.to.y - at[1], h.to.z - at[2]], left = h.to && h.to.t - s.t;
    h.near = !!off && (up ? Math.abs(off[0]) : Math.hypot(...off)) <= helpOf(s.help)[up ? "wide" : "reach"];
    if (hit && hit.at > h.served && s.serve && s.by === seat) { h.served = hit.at; h.pull = [s.ball.y - at[1], s.ball.z - at[2]]; }
    else if (h.near && !up && left >= 0 && left < PULL_MS) h.pull = off.map(v => v * (1 - left / PULL_MS));
    else h.pull = h.pull.map(v => v * Math.exp(-ms / 80));
    h.at = [at[0], at[1] + h.pull[0], at[2] + h.pull[1]];
  }
  // The computer's goes to where the ball will be at the top of its bounce, and swings through there.
  function run(s, seat, ms) {
    const h = hands[seat], d = dirOf(seat), ease = 1 - Math.exp(-ms / 90), path = s.by === seat ? [] : look(s, seat);
    const top = path.find((p, i) => i && p.z <= path[i - 1].z), to = top && { at: top.t, p: [top.x, top.y, top.z] };
    if (to) h.swing = { at: to.at, dir: [d, 0, .25] };
    const swinging = h.swing && Math.abs(s.t - h.swing.at) < WIND;
    if (!swinging || to && s.t < h.swing.at) {
      const home = to ? [Math.abs(to.p[0]) < .5 ? -d * .5 : to.p[0], (to.p[1] + s.bot[seat]) / 2, Math.max(.06, to.p[2])]
        : s.serve && s.by === seat && !s.dead ? [-d * 1.75, d * .25, .25] : [-d * (HALF + .4), d * .2, .12];
      h.p = mix(h.p, home, to && s.t + 40 > h.swing.at ? 1 : ease);
    }
    h.n = mix(h.n, ROBOT.n, 1 - Math.exp(-ms / 25)); h.u = mix(h.u, ROBOT.u, 1 - Math.exp(-ms / 25));
    // Through the ball: back before it, at it on time, on past it, and home.
    const k = h.swing ? (s.t - h.swing.at) / WIND : 9, far = k > -1 && k < 2 ? (k < 1 ? Math.sin(k * Math.PI / 2) * .3 * Math.min(1, 2 + 2 * k) : .3 * (2 - k)) : 0, dir = (h.swing && h.swing.dir) || [d, 0, .2];
    h.at = h.p.map((v, i) => v + dir[i] * far);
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
  // A ball thrown up out of the picture or behind the score: an arrow under it, at `y`, over where it is.
  function above(eye, p, y, size) {
    const o = eye.see(p.map(v => v * CM));
    if (!o || cy + o.y > y) return;
    const x = cx + o.x;
    pen.fillStyle = COLORS.ball;
    pen.beginPath(); pen.moveTo(x, y + size * .4); pen.lineTo(x + size * .6, y + size * 1.3); pen.lineTo(x - size * .6, y + size * 1.3); pen.fill();
    pen.beginPath(); pen.arc(x, y + size * 1.9, size * .4, 0, 7); pen.fill();
  }
  function shade(eye, [x, y, z]) {
    const on = Math.abs(x) < HALF && Math.abs(y) < SIDE && z > -.02, h = on ? .002 : FLOOR, r = BALL.R * (1.1 + Math.max(0, z) * .8);
    if (path(eye, Array.from({ length: 14 }, (_, i) => [(x + r * Math.cos(i * .449)) * CM, (y + r * Math.sin(i * .449)) * CM, h * CM]))) { pen.fillStyle = `rgba(0,0,0,${on ? .38 : .2})`; pen.fill(); }
  }
  function draw(s, side, x, y, w, h, ms) {
    const d = dirOf(side), shape = w + "x" + h, { at, seen } = hands[side], f = lens(side, at, w, h, seen.shape === shape ? seen.f : 0, ms), line2 = Math.max(1, Math.min(w, h) / 600);
    const eye = eyeOf(side, f);
    hands[side].seen = { shape, f };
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
    // The ring is where the ball will meet the paddle, shown as soon as that's known: it fills once the paddle can reach it, and
    // the one round it closes when the hand should be there.
    const { to, near } = hands[side], left = !s.robot[side] && to ? to.t - FOLLOW - s.t : -1e3;
    if (!under && !beyond) paint();
    drawPaddle(eye, side);
    if (s.tossed) above(eye, ball, y || (score.offsetTop + score.offsetHeight) * high / canvas.clientHeight, 18 * line2);
    if (left > -FOLLOW) {
      const p = [to.x, to.y, to.z];
      pen.globalAlpha = left > 0 ? .4 + .6 * Math.max(0, 1 - left / RING_MS) : 1 + left / FOLLOW;
      if (near) spot(eye, p, RING, "rgba(255,255,255,.3)");
      spot(eye, p, RING, COLORS.line, (near ? 4 : 2) * line2);
      if (left > 0 && left < RING_MS) spot(eye, p, RING + .3 * left / RING_MS, COLORS.ball, 3 * line2);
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
      draw(s, side, across ? w * i / n : 0, across ? 0 : h * i / n, across ? w / n : w, across ? h : h / n, ms);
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

  // The camera and what was recorded, in a corner.
  function furnish() {
    corner = el("div", "tt-corner");
    root.append(corner);
    files = makeFiles(corner);
    film = makeFilm(corner, () => ctx.now(), since => !!G && !!G.done && finished(since));
  }

  return {
    render(g, c) { ctx = c; if (!film && !ctx.quiet) furnish(); if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); if (!raf) raf = requestAnimationFrame(frame); },
    live(seat, data, acts) {
      const ok = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), m = measured[seat], now = ctx.now();
      if (Number.isFinite(data.at) && [data.p, data.v, data.n, data.u].every(ok)) {
        const h = hands[seat], old = h.live[h.live.length - 1];
        if (!old || data.at > old.at) h.live = [...h.live, { at: data.at, p: data.p, v: data.v, n: data.n, u: data.u }].slice(-12);
      }
      if (film && isId(data.id)) { film.heard(seat, data.id); heardPhone(seat, data.id, data.k); }
      if (Number.isFinite(data.r)) m.rate = Math.round(data.r);
      if (Number.isFinite(data.f)) m.find = Math.round(data.f);
      if (G && !G.robot[seat]) for (const a of acts) {
        const h = net.hit(seat, a);
        const from = h && h.at - FOLLOW;             // when the hand was there
        if (h && !m.seen.has(from) && !m.heard.has(from)) m.heard.set(from, [now, m.find]);
        // Hits mostly heard after their moment: show things that much later. One slow
        // message among the last few doesn't count, or a single hiccup would slow the whole game.
        if (line.add(h, now)) { waits = [...waits, now - h.at + 10].slice(-8); late = Math.max(0, Math.min(150, usual(waits))); }
      }
    },
    // The corner sits in the result panel while that covers the table.
    shelf(box) { const to = box || root; if (corner && corner.parentNode !== to) to.append(corner); },
    close() { G = null; if (film) { film.leave(); files.close(); corner.remove(); } root.remove(); },
  };
}
