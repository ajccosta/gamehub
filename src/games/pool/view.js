// Pool's table from above.
//
// Aiming and striking are two things, so neither disturbs the other. Drag anywhere on the table and the
// cue swings round the white with your finger (a tap points it there); the wheel, the mouse's wheel and
// the arrow keys turn it by a hair. Then pull the cue back, in the power bar or by the cue itself, and
// let go. The small white ball opens a big one to choose where the tip hits it, and with ball in hand
// you drag the white. Where a shot must name its pocket, a tap on the pocket does. The table lies along a
// wide stage and stands up, head end nearest, on a tall one.
import { geometry } from "./physics.js";
import { table, paint, shine, stick, UPRIGHT } from "./art.js";
import { onDrag, svgEl } from "./controls.js";
import { makeView, unit } from "./play.js";

const PULL = .28;             // of the table's length: a full pull on the cue itself
const TILTED = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];   // upright, on a table standing up
const TAP = 1.6, NEAR = 3.2, CALL = 5;     // in balls: a finger that hasn't moved, one on the white or the cue, and on a pocket
const f = v => v.toFixed(2);

export const view = makeView(P => {
  const svg = svgEl(null, "svg"), layer = svgEl(svg, "g"), nodes = new Map();
  let root, tall, shadows, ballsEl, guideEl, cueEl, drag = null;
  onDrag(svg, { getScreenCTM: () => layer.getScreenCTM() }, { start: down, move, end: up });

  function build(r) {
    root = r; tall = undefined; nodes.clear();
    layer.innerHTML = table(P.T, P.variant);
    shadows = svgEl(layer, "g");
    ballsEl = svgEl(layer, "g");
    guideEl = svgEl(layer, "g", "pl-guide");
    cueEl = svgEl(layer, "g", "pl-stick");
    cueEl.innerHTML = stick(P.T.L * .56, P.T.R * 1.05);
  }

  const upright = () => tall ? TILTED : UPRIGHT;
  function dress(e, n) {
    e.paint.innerHTML = paint(P.variant, n.id, P.T.R, n.m);
    e.shine.setAttribute("transform", tall ? "rotate(90)" : "");
  }
  function show(n, painted) {
    let e = nodes.get(n.id);
    if (!e) {
      nodes.set(n.id, e = { n, shadow: svgEl(shadows, "circle", "pl-shadow"), el: svgEl(ballsEl, "g") });
      e.shadow.setAttribute("r", P.T.R);
      e.paint = svgEl(e.el, "g"); e.shine = svgEl(e.el, "g");
      e.shine.innerHTML = shine(P.T.R);
      painted = true;
    }
    if (painted) dress(e, n);
    const { x, y, k } = n, s = P.T.R * .28, gone = (1 - k) / .45;
    e.el.setAttribute("transform", `translate(${f(x)} ${f(y)})${k < 1 ? ` scale(${f(k)})` : ""}`);
    e.el.setAttribute("opacity", f(1 - gone * gone));
    // The light comes from the top left of the screen, whichever way the table lies.
    e.shadow.setAttribute("cx", f(tall ? x - s : x + s * .7));
    e.shadow.setAttribute("cy", f(tall ? y + s * .7 : y + s));
    e.shadow.setAttribute("opacity", k < 1 ? 0 : 1);
  }
  const drop = id => { const e = nodes.get(id); if (e) { e.el.remove(); e.shadow.remove(); nodes.delete(id); } };

  // Lying on a wide stage, standing with the head end down on a tall one.
  function resize() {
    const stands = root.clientWidth < root.clientHeight, { L, W, rail } = P.T, r = rail + 1;
    if (stands === tall) return;
    tall = stands;
    layer.setAttribute("transform", tall ? `matrix(0 -1 1 0 0 ${L})` : "");
    const [w, h] = tall ? [W, L] : [L, W];
    svg.setAttribute("viewBox", `${-r} ${-r} ${w + 2 * r} ${h + 2 * r}`);
    root.style.setProperty("--ratio", (w + 2 * r) / (h + 2 * r));
    root.classList.toggle("tall", tall);
    for (const { n } of nodes.values()) { n.m = upright(); show(n, true); }
  }

  function cue(w, a, back, opacity) {
    cueEl.style.display = w ? "" : "none";
    if (!w) return;
    const deg = Math.atan2(a.dy, a.dx) * 180 / Math.PI;
    cueEl.setAttribute("opacity", f(opacity));
    cueEl.setAttribute("transform", `translate(${f(w.x)} ${f(w.y)}) rotate(${deg.toFixed(3)}) translate(${f(-P.T.R * 1.35 - back * P.T.L * .16)} 0)`);
  }
  const marks = list => {
    guideEl.innerHTML = list.map(({ cls = "", line, ring }) => line ? `<path class="${cls}" d="M${f(line[0])} ${f(line[1])}L${f(line[2])} ${f(line[3])}"/>`
      : `<circle class="${cls}" cx="${f(ring[0])}" cy="${f(ring[1])}" r="${f(ring[2])}"/>`).join("");
  };

  // ---- Lining up ------------------------------------------------------------------------------------

  function down(p) {
    if (!P.myShot()) return false;
    svg.focus({ preventScroll: true });
    const { aim, T } = P, w = P.white(), x = p.x - w.x, y = p.y - w.y, d = Math.hypot(x, y);
    const along = -(x * aim.dx + y * aim.dy), off = Math.abs(x * aim.dy - y * aim.dx);
    if (P.G.inHand && d < T.R * NEAR) drag = { how: "place", x: w.x - p.x, y: w.y - p.y };
    // A finger on the cue might mean to pull it or to swing it: its first movement tells.
    else drag = { how: along > 0 && along < T.L * .6 && off < T.R * 2 ? "cue?" : "turn", last: p, moved: false };
    P.draw();
  }
  function move(p, from) {
    if (!drag || !P.myShot()) return;
    if (drag.how === "place") return P.place(p.x + drag.x, p.y + drag.y);
    const { aim, T } = P, w = P.white(), mx = p.x - from.x, my = p.y - from.y;
    if (!drag.moved) {
      if (Math.hypot(mx, my) < T.R * TAP / 2) return;
      drag.moved = true; drag.last = from;
      if (drag.how === "cue?") drag.how = -(mx * aim.dx + my * aim.dy) > Math.abs(mx * aim.dy - my * aim.dx) ? "pull" : "turn";
    }
    if (drag.how === "pull") return P.pull(-(mx * aim.dx + my * aim.dy) / (T.L * PULL));
    const a = unit(drag.last.x - w.x, drag.last.y - w.y), b = unit(p.x - w.x, p.y - w.y);
    drag.last = p;
    if (a && b) P.turn(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy) * 180 / Math.PI);
  }
  function up(p) {
    const was = drag;
    drag = null;
    if (!was || !P.myShot()) return;
    if (was.how === "pull") return p ? P.strike() : P.relax();
    if (!p || was.how === "place" || was.moved) return P.draw();
    const k = P.calling() ? pocketAt(p) : -1, w = P.white(), a = unit(p.x - w.x, p.y - w.y);
    if (k >= 0) P.call(k);
    else if (a) P.point(a);
  }
  const pocketAt = p => geometry(P.T).pockets.findIndex(o => Math.hypot(o.x - p.x, o.y - p.y) < P.T.R * CALL);

  const way = (x, y) => tall ? { x: -y, y: x } : { x, y };

  return { el: svg, build, resize, upright, show, drop, cue, marks, way, reset() { drag = null; } };
});
