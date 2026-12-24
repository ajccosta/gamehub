// Real Pool's table: you stand beside it and see it from there.
//
// Standing, drag to walk round the table and to raise or lower your head, and pinch or use the mouse's
// wheel to step closer or back. A tap on a ball, a pocket or the cloth walks you round behind the white,
// in line with it. Get down, and you look along the cue: a drag turns it round the white, a little at a
// time, and only from there can you pull it back and strike. The white in hand is dragged over the cloth.
//
// The picture is drawn as painters do, what's far first: the faces of room.js, the balls by how far they
// are, the cue among them, then the rails you look over.
import { geometry } from "./physics.js";
import { paint, shine, stickParts, UPRIGHT } from "./art.js";
import { onDrag, svgEl, clamp } from "./controls.js";
import { camera, way, leaves, lift } from "./eye.js";
import { room, table, person, ring, top, deep } from "./room.js";
import { makeView, unit } from "./play.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t } = scope("pool");

const HEAD = { z: 85, out: 55 }, WATCH = { z: 125, out: 120 };   // cm up from the cloth and out from the rails: at first, and just watching
const Z = [22, 140], OUT = [15, 175];      // as low and high, and as close and far, as you can be
const DOWN = 95, LOW = 27, LOWS = [15, 65]; // down on the shot: behind the white, and up from the cloth
const OVER = 13;                           // the eye above the cue, at least
const STRIDE = .5;                         // cm/ms, walking round to a shot
const EASE = 90, KNEEL = 380;              // ms: to follow the finger, and to get down or up
const HURRY = 110;                         // ms: the other player's last steps to a shot already being played
const TURN = .5;                           // how much of a finger's way the picture turns, down on the shot
const TAP = 7, THUMB = 16;                 // pixels: a finger that hasn't moved, and how near one has to be
const LAYERS = ["room", "across", "legs", "body", "farrail", "cloth", "shadows", "guide", "farcushion", "balls", "nearcushion", "nearrail", "nearhole", "calls", "cue", "beside"];

const f = v => v.toFixed(1);
const path = (pts, open) => pts.length < 2 ? "" : `M${pts.map(p => `${f(p.x)} ${f(p.y)}`).join("L")}${open ? "" : "Z"}`;
const out = (p, { at, n }) => (p.x - at[0]) * n[0] + (p.y - at[1]) * n[1];
const smooth = k => k * k * (3 - 2 * k);
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

// The outline round some points of the picture.
function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), half = list => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1).x - h.at(-2).x) * (q.y - h.at(-2).y) <= (h.at(-1).y - h.at(-2).y) * (q.x - h.at(-2).x)) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}

export const view = makeView(P => {
  const box = el("div", "pl-room"), svg = svgEl(box, "svg"), knee = el("button", "btn pl-knee");
  const layers = Object.fromEntries(LAYERS.map(k => [k, svgEl(svg, "g", { guide: "pl-guide", calls: "pl-guide", cue: "pl-stick" }[k])]));
  const cueIn = svgEl(null, "g", "pl-stick");
  let faces = [], balls = new Map(), moved = new Set(), order = "", shown = [], held = null;
  let round, size = { w: 0, h: 0 }, cam = null, raf = 0, then = 0;
  let here = null, goal, focus;            // where I stand {u, z, out} and where I'm going, and the point I look at
  let isDown = false, knelt = 0, low = LOW, line = null;   // down on the shot (knelt: 0..1 of the way), over the line {w, a}
  let other = null, figure = null, drag = null;
  knee.type = "button"; knee.tabIndex = -1;
  box.append(knee);

  // ---- Drawing --------------------------------------------------------------------------------------

  function build(root) {
    root.classList.add("walk");
    balls = new Map(); order = ""; here = null; isDown = false; knelt = 0; line = null; other = null; held = null; shown = [];
    round = way(P.T);
    for (const k of LAYERS) layers[k].replaceChildren();
    faces = [...room(P.T), ...table(P.T, P.variant)].map(face => {
      const e = svgEl(face.side ? null : layers[face.layer], "path");
      e.setAttribute("fill", face.fill);
      // A hair of its own colour closes the seams between neighbours.
      if (face.line || !face.opacity) e.setAttribute("stroke", face.line || face.fill);
      if (face.opacity) e.setAttribute("opacity", face.opacity);
      return { ...face, e, in: "" };
    });
  }

  function resize() {
    arrive();
    const w = svg.clientWidth, h = svg.clientHeight;
    if (w && h && (w !== size.w || h !== size.h)) { size = { w, h }; svg.setAttribute("viewBox", `${-w / 2} ${-h / 2} ${w} ${h}`); cam = null; }
    wake();
  }

  function drawFaces() {
    for (const face of faces) {
      const { e, side, from } = face;
      if (side) {
        const near = out(cam, side) > 0, to = `${near ? "near" : "far"}${face.layer}`;
        // Faces keep their order in a layer: when one changes sides, those after it are put back after it.
        if (face.in !== to) { face.in = to; face.stray = true; }
      }
      e.style.display = from && out(cam, from) <= 0 ? "none" : "";
      if (!e.style.display) { const pts = cam.clip(face.points, !!face.line); e.setAttribute("d", path(face.hull ? hull(pts) : pts, !!face.line)); }
    }
    if (faces.some(face => face.stray)) for (const face of faces) if (face.side) { face.stray = false; if (layers[face.in]) layers[face.in].append(face.e); else face.e.remove(); }
  }

  const upright = () => UPRIGHT;
  function show(n) {
    if (!balls.has(n.id)) {
      const b = { n, shadow: svgEl(layers.shadows, "path", "pl-shadow"), el: svgEl(layers.balls, "g") };
      b.paint = svgEl(b.el, "g"); svgEl(b.el, "g").innerHTML = shine(P.T.R);
      balls.set(n.id, b);
      order = "";
    } else balls.get(n.id).n = n;
    if (!moved.size) queueMicrotask(() => { if (cam) { for (const b of moved) drawBall(b); sort(); } moved.clear(); });
    moved.add(balls.get(n.id));
  }
  const drop = id => { const b = balls.get(id); if (b) { b.el.remove(); b.shadow.remove(); balls.delete(id); moved.delete(b); order = ""; } };
  function drawBall(b) {
    const { x, y, k, m, id } = b.n, { R } = P.T, gone = (1 - k) / .45, p = [x, y, R - gone * 3 * R], s = cam.see(p);
    b.el.style.display = b.shadow.style.display = s ? "" : "none";
    if (!s) return;
    b.far = s.far;
    b.el.setAttribute("transform", `translate(${s.x.toFixed(2)} ${s.y.toFixed(2)}) scale(${s.k.toFixed(3)})`);
    b.el.setAttribute("opacity", f(1 - gone * gone));
    b.paint.innerHTML = paint(P.variant, id, R, cam.turned(p, m));
    b.shadow.setAttribute("d", gone > 0 ? "" : path(cam.clip(ring(x + R * .2, y + R * .28, 0, R, 14))));
  }
  // Farthest first. The upright plane along the cue parts the balls behind it from those in front.
  function sort() {
    const list = [...balls.values()].sort((a, b) => b.far - a.far);
    let seq = list.map(b => b.el);
    if (held) {
      const { w, a } = held, side = (x, y) => (x - w.x) * a.dy - (y - w.y) * a.dx, mine = side(cam.x, cam.y), behind = (cam.x - w.x) * a.dx + (cam.y - w.y) * a.dy < 0;
      const before = ({ n }) => n.id === 0 || Math.abs(mine) < 3 ? behind : side(n.x, n.y) * mine < 0;
      seq = [...list.filter(before).map(b => b.el), cueIn, ...list.filter(b => !before(b)).map(b => b.el)];
    }
    const now = list.map(b => b.n.id).join() + "|" + seq.indexOf(cueIn);
    if (now !== order) { order = now; if (!held) cueIn.remove(); layers.balls.append(...seq); }
  }

  function cue(w, a, back, opacity) { held = w ? { w, a, back, opacity } : null; drawCue(); if (cam) sort(); wake(); }
  function drawCue() {
    let inside = "", outside = "";
    if (held && cam) {
      const { T } = P, { w, a, back } = held, h = top(T), reach = .5 * T.R, right = (a.side || 0) * reach, up = (a.spin || 0) * reach;
      const z = T.R + up, slope = lift(T, P.anim ? P.anim.prev.balls : P.G.balls, w, a, z, h), n = Math.hypot(1, slope), gap = T.R * 1.2 + back * T.L * .16;
      const at = s => [w.x - a.dy * right - a.dx * s / n, w.y + a.dx * right - a.dy * s / n, z + slope * s / n];
      // Where it leaves the table over a rail I'm behind, the cue is in front of that rail too.
      const edge = leaves(T, w, -a.dx, -a.dy, 0) * n, [ex, ey] = at(edge + 1), over = cam.x > T.L && ex > T.L || cam.x < 0 && ex < 0 || cam.y > T.W && ey > T.W || cam.y < 0 && ey < 0;
      const parts = stickParts(T.L * .56, T.R * 1.05).map(p => ({ ...p, a: p.a + gap, b: p.b + gap })).flatMap(p => {
        if (!over || p.b <= edge || p.a >= edge) return [p];
        const r = p.ra + (p.rb - p.ra) * (edge - p.a) / (p.b - p.a);
        return [{ ...p, b: edge, rb: r }, { ...p, a: edge, ra: r }];
      });
      const draw = ({ a, b, ra, rb, fill }) => {
        const v = cam.clip([at(a), at(b)], true);
        if (v.length < 2) return "";
        const [p, q] = v, d = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / d, ny = (q.x - p.x) / d, r = ra * p.k, s = rb * q.k, end = p.far < q.far ? { ...p, r } : { ...q, r: s };
        return `<path d="M${f(p.x + nx * r)} ${f(p.y + ny * r)}L${f(q.x + nx * s)} ${f(q.y + ny * s)}L${f(q.x - nx * s)} ${f(q.y - ny * s)}L${f(p.x - nx * r)} ${f(p.y - ny * r)}Z" fill="${fill}"/><circle cx="${f(end.x)}" cy="${f(end.y)}" r="${f(end.r)}" fill="${fill}"/>`;
      };
      const [tx, ty, tz] = at(gap), [bx, by, bz] = at(gap + T.L * .56), away = (x, y, z) => Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (away(tx, ty, tz) < away(bx, by, bz)) parts.reverse();
      for (const p of parts) if (over && p.a >= edge) outside += draw(p); else inside += draw(p);
    }
    cueIn.innerHTML = inside; layers.cue.innerHTML = outside;
    // Until I get down it only shows where I'd be aiming from here.
    const o = held ? held.opacity * (P.myShot() ? .4 + .6 * knelt : 1) : 0;
    for (const e of [cueIn, layers.cue]) e.setAttribute("opacity", o.toFixed(2));
  }

  function marks(list) { shown = list; drawMarks(); }
  function drawMarks() {
    if (!cam) return;
    const say = (over, h) => shown.filter(m => /pl-call/.test(m.cls) === over).map(({ cls = "", line: l, ring: r }) =>
      `<path class="${cls}" d="${l ? path(cam.clip([[l[0], l[1], h], [l[2], l[3], h]], true), true) : path(cam.clip(ring(r[0], r[1], h, r[2], 28)))}"/>`).join("");
    layers.guide.innerHTML = say(false, 0); layers.calls.innerHTML = say(true, top(P.T));
  }

  // Whoever else is at the table: on the far side of it, or on mine.
  function drawPerson() {
    layers.across.replaceChildren(); layers.beside.replaceChildren();
    if (!other || !cam) return;
    const p = round.at(other.u, 32), s = cam.see([p.x, p.y, 0]);
    if (!s || s.far < 110) return;
    const m = P.T.rail, inside = k => { const x = cam.x + (p.x - cam.x) * k, y = cam.y + (p.y - cam.y) * k; return x > -m && x < P.T.L + m && y > -m && y < P.T.W + m; };
    figure = figure || svgEl(null, "g");
    if (figure.color !== other.color) { figure.color = other.color; figure.innerHTML = person(other.color); }
    figure.setAttribute("transform", `translate(${f(s.x)} ${f(s.y)}) scale(${s.k.toFixed(3)})`);
    layers[[...Array(40).keys()].some(i => inside(i / 40)) ? "across" : "beside"].append(figure);
  }

  // ---- Standing, walking, getting down --------------------------------------------------------------

  const spot = () => P.white() || { x: P.T.L / 4, y: P.T.W / 2 };
  const middle = () => { const { L, W } = P.T; return { x: L / 2, y: W / 2 }; };
  // Where I am when the game opens: behind the white if I play, else where you see it all.
  function arrive() {
    if (here) return;
    const plays = P.playing(), how = plays ? HEAD : WATCH;
    here = { ...how, u: plays ? round.behind(spot(), { dx: 1, dy: 0 }, how.out) : round.behind(middle(), { dx: .8, dy: -.6 }, how.out) };
    goal = { ...here };
    focus = gaze();
  }
  const gaze = () => { const m = middle(), w = P.playing() && !P.anim ? spot() : m; return { x: (m.x + w.x) / 2, y: (m.y + w.y) / 2 }; };
  // Straight over the white from where I stand.
  const sight = () => { const p = round.at(goal.u, goal.out), w = spot(); return unit(w.x - p.x, w.y - p.y) || { dx: 1, dy: 0 }; };
  const walked = () => { if (P.myShot() && !isDown) P.point(sight()); wake(); };

  function kneel(yes) {
    if (yes === isDown || yes && !P.myShot()) return;
    if (yes) line = { w: spot(), a: P.aim };
    else here.u = goal.u = round.behind(line.w, line.a, goal.out);
    isDown = yes; low = LOW; drag = null;
    P.draw(); wake();
  }
  knee.addEventListener("click", () => { kneel(!isDown); box.focus({ preventScroll: true }); });

  function pose() {
    const p = round.at(here.u, here.out), dx = focus.x - p.x, dy = focus.y - p.y, a = { ...p, z: here.z, heading: Math.atan2(dy, dx), pitch: Math.atan2(here.z, Math.hypot(dx, dy)) };
    if (!knelt || !line) return a;
    const { w, a: d } = line, { T } = P, k = smooth(knelt), slope = lift(T, P.anim ? P.anim.prev.balls : P.G.balls, w, d, T.R, top(T)), z = Math.max(low, T.R + slope * DOWN + OVER);
    const b = { x: w.x - d.dx * DOWN, y: w.y - d.dy * DOWN, z, heading: Math.atan2(d.dy, d.dx), pitch: Math.atan2(z - T.R, DOWN + 60) };
    const mix = i => a[i] + (b[i] - a[i]) * k;
    return { x: mix("x"), y: mix("y"), z: mix("z"), heading: a.heading + angle(b.heading - a.heading) * k, pitch: mix("pitch") };
  }

  function wake() { if (!raf) { then = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    if (!box.isConnected || !P.G || !size.w) return;
    arrive();
    const dt = clamp(now - then, 0, 60), k = 1 - Math.exp(-dt / EASE);
    then = now;
    if (isDown && !P.shooting()) kneel(false);
    if (isDown && !P.anim && P.aim) line = { w: spot(), a: P.aim };
    const d = round.between(here.u, goal.u), look = gaze();
    here.u += clamp(d * k, -STRIDE * dt, STRIDE * dt);
    for (const i of ["z", "out"]) here[i] += (goal[i] - here[i]) * k;
    if (!P.anim) for (const i of ["x", "y"]) focus[i] += (look[i] - focus[i]) * k / 2;
    knelt = clamp(knelt + (isDown ? dt : -dt) / KNEEL, 0, 1);
    const { w, h } = size, to = { ...pose(), f: Math.min(h * 1.07, w * 1.15) * (1 + .3 * smooth(knelt)) };
    const still = cam && ["x", "y", "z"].every(i => Math.abs(cam[i] - to[i]) < .02) && Math.abs(cam.heading - to.heading) < 1e-5 && Math.abs(cam.pitch - to.pitch) < 1e-5 && cam.f === to.f;
    if (!still) {
      cam = camera(to);
      drawFaces();
      for (const b of balls.values()) drawBall(b);
      drawCue(); sort(); drawMarks();
    }
    const strolls = stroll(dt);
    if (!still || strolls) drawPerson();
    knee.hidden = !P.myShot();
    knee.textContent = isDown ? t("Stand up") : t("Get down");
    // A frame can be stamped before what woke it: with no time gone by, standing still says nothing.
    if (dt < 1 || !still || strolls || isDown && P.anim || Math.abs(d) > .1) wake();
  }

  // The other player waits across the table from me, then walks round to where they're shooting from; true
  // while there's something to see.
  function stroll(dt) {
    const o = P.other();
    if (!o) { const was = other; other = null; return !!was; }
    const to = o.from ? round.near(o.from, 32) : o.a && o.w ? round.behind(o.w, o.a, 32) : other ? other.to : here.u + round.length / 2;
    if (!other || other.seat !== o.seat) { other = { seat: o.seat, color: o.color, u: to, to }; return true; }
    const d = round.between(other.u, to);
    // Their shot is already being played: be there with the cue.
    const pace = Math.max(STRIDE * dt, P.anim ? Math.abs(d) * (1 - Math.exp(-dt / HURRY)) : 0);
    other.to = to; other.u += clamp(d, -pace, pace);
    return Math.abs(d) > .1;
  }

  // ---- Fingers and keys -----------------------------------------------------------------------------

  const fingers = new Map();               // two of them: closer or back
  let apart = 0;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
  svg.addEventListener("pointerdown", e => { fingers.set(e.pointerId, e); if (fingers.size === 2) { apart = spread(); if (drag) drag.how = "pinch"; } });
  svg.addEventListener("pointermove", e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e);
    if (fingers.size === 2) { const d = spread(); step((apart - d) * .6); apart = d; }
  });
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, e => fingers.delete(e.pointerId));
  svg.addEventListener("wheel", e => { if (!isDown) { e.preventDefault(); step(clamp(e.deltaY, -60, 60) * .25); } }, { passive: false });
  function step(cm) { if (isDown || !goal) return; goal.out = clamp(goal.out + cm, ...OUT); walked(); }

  onDrag(svg, svg, {
    start(p) {
      if (!cam) return false;
      box.focus({ preventScroll: true });
      const w = P.myShot() && P.G.inHand && spot(), s = w && cam.see([w.x, w.y, P.T.R]), g = s && Math.hypot(s.x - p.x, s.y - p.y) < P.T.R * s.k + THUMB && cam.ground(p.x, p.y, P.T.R);
      drag = g ? { how: "place", x: w.x - g.x, y: w.y - g.y } : { how: "look", last: p };
    },
    move(p, from) {
      if (!drag || drag.how === "pinch") return;
      if (drag.how === "place") {
        const g = P.myShot() && cam.ground(p.x, p.y, P.T.R);
        if (g) { P.place(g.x + drag.x, g.y + drag.y); walked(); }
        return;
      }
      if (!drag.moved && Math.hypot(p.x - from.x, p.y - from.y) < TAP) return;
      drag.moved = true;
      const x = p.x - drag.last.x, y = p.y - drag.last.y;
      drag.last = p;
      if (isDown) {
        low = clamp(low + y * .08, ...LOWS);
        if (P.myShot()) P.turn(-x / cam.f * 180 / Math.PI * TURN);
        return wake();
      }
      // The table follows the finger.
      goal.z = clamp(goal.z + y * .3, ...Z);
      if (x) { goal.u = here.u += x / cam.f * Math.hypot(focus.x - cam.x, focus.y - cam.y) * 1.3; walked(); } else wake();
    },
    end(p) {
      const was = drag;
      drag = null;
      if (p && was && was.how === "look" && !was.moved && P.myShot()) tap(p);
    },
  });

  function tap(p) {
    const { T } = P, w = spot(), reach = (q, r) => { const s = cam.see(q); return s ? Math.hypot(s.x - p.x, s.y - p.y) - Math.max(r * s.k, THUMB) : Infinity; };
    const pick = (list, r, z) => list.map((o, i) => ({ o, i, d: reach([o.x, o.y, z], r) })).filter(o => o.d < 0).sort((a, b) => a.d - b.d)[0];
    const hole = pick(geometry(T).pockets, T.R * 2, 0), b = pick(P.G.balls.filter(b => b.id !== 0), T.R, T.R);
    if (hole && P.calling() && !(b && b.d < hole.d)) P.call(hole.i);
    if (isDown) return;
    const to = b ? b.o : hole ? hole.o : cam.ground(p.x, p.y), m = deep(T);
    if (!to || to.x < -m || to.x > T.L + m || to.y < -m || to.y > T.W + m) return;
    const a = unit(to.x - w.x, to.y - w.y);
    if (!a) return;
    goal.u = round.behind(w, a, goal.out);
    P.point(a); wake();
  }

  const KEYS = { ArrowLeft: 12, ArrowRight: -12 }, STEPS = { ArrowUp: -8, ArrowDown: 8 };
  function key(e) {
    if (e.key === " ") { kneel(!isDown); return true; }
    if (isDown) { if (e.key !== "Escape" || P.pulled) return false; kneel(false); return true; }
    if (e.key === "Enter") kneel(true);
    else if (KEYS[e.key]) { goal.u += KEYS[e.key] * (e.shiftKey ? .1 : 1); walked(); }
    else if (STEPS[e.key]) step(STEPS[e.key]);
    else return false;
    return true;
  }

  return {
    el: box, build, resize, upright, show, drop, cue, marks, key,
    reset() { drag = null; wake(); },
    down: () => isDown,
    first() { arrive(); return isDown && line ? line.a : sight(); },
    from: () => cam && { x: Math.round(cam.x), y: Math.round(cam.y) },
  };
});
