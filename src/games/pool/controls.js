// Pool's three controls beside the table, each an SVG with its own drag, knowing nothing of the game:
//   power(on)  pull the cue down and let go to strike; let go near the top to think again
//   wheel(on)  a ribbed wheel that turns the aim a hair at a time
//   tip(on)    the white from behind: drag the dot to where the cue's tip should touch it
// Each returns {el, set(…)}; `on` holds what to call as the player moves it. Points are read through the
// SVG's own matrix, so they're right even when the hub has turned the screen.
import { COLORS, stick, ball } from "./art.js";

const NS = "http://www.w3.org/2000/svg";
export const svgEl = (parent, tag, cls) => { const n = document.createElementNS(NS, tag); if (cls) n.setAttribute("class", cls); if (parent) parent.append(n); return n; };
export const pointIn = (node, e) => { const m = node.getScreenCTM(); return m && new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One finger's drag on el: start(p) may return false to refuse it, then move(p, from) and end(p | null),
// null when the browser took the finger away. Points are in `frame`'s units.
export function onDrag(el, frame, { start, move, end }) {
  let id = null, from = null, at = null;
  el.addEventListener("pointerdown", e => {
    if (id !== null || e.button > 0) return;
    const p = pointIn(frame, e);
    if (!p || start(p, e) === false) return;
    e.preventDefault();
    id = e.pointerId; from = at = p;
    el.setPointerCapture(id);
  });
  el.addEventListener("pointermove", e => { if (e.pointerId === id && (at = pointIn(frame, e))) move(at, from); });
  const stop = done => e => { if (e.pointerId !== id) return; id = null; end(done ? at : null); };
  el.addEventListener("pointerup", stop(true));
  el.addEventListener("pointercancel", stop(false));
}

// An SVG as big as its box, in pixels, redrawn when that changes.
function panel(cls, label, draw) {
  const el = svgEl(null, "svg", cls);
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
  const size = { w: 0, h: 0 };
  new ResizeObserver(() => {
    size.w = el.clientWidth; size.h = el.clientHeight;
    if (!size.w || !size.h) return;
    el.setAttribute("viewBox", `0 0 ${size.w} ${size.h}`);
    draw(size);
  }).observe(el);
  return { el, size };
}

export const LEAST = .03;                  // a pull under this is a change of mind
const LIGHTS = 14, LOW = [46, 139, 79], MID = [242, 193, 46], HIGH = [214, 58, 47];
const mix = k => { const [a, b, u] = k < .5 ? [LOW, MID, k * 2] : [MID, HIGH, k * 2 - 1]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u))})`; };

export function power(label, on) {
  let value = 0, cue, lights;
  const travel = s => s.h * .62;
  const { el, size } = panel("pl-power", label, ({ w, h }) => {
    const gap = h / LIGHTS;
    el.innerHTML = `<rect width="${w}" height="${h}" rx="${w * .22}" class="pl-groove"/>`
      + [...Array(LIGHTS).keys()].map(i => `<rect x="${w * .14}" y="${i * gap + gap * .18}" width="${w * .72}" height="${gap * .64}" rx="2" class="pl-light" fill="${mix(i / (LIGHTS - 1))}"/>`).join("")
      + `<g class="pl-cue"><g transform="translate(${w / 2} ${h * .03}) rotate(-90)">${stick(h * .94, w * .3)}</g></g>`;
    cue = el.lastChild; lights = [...el.querySelectorAll(".pl-light")];
    set(value);
  });
  function set(v) {
    value = v;
    if (!cue) return;
    cue.setAttribute("transform", `translate(0 ${(v * travel(size)).toFixed(1)})`);
    lights.forEach((l, i) => l.classList.toggle("lit", v > 0 && i / LIGHTS < v));
  }
  onDrag(el, el, {
    start: () => on.start(),
    move: (p, from) => on.pull(clamp((p.y - from.y) / travel(size), 0, 1)),
    end: p => on.release(!!p),
  });
  return { el, set };
}

const RIB = 9, DEGREES = .04;              // pixels between ribs, and how far a pixel turns the aim
export function wheel(label, on) {
  let turned = 0, last = 0;
  const { el, size } = panel("pl-wheel", label, () => draw());
  // Ribs on a drum: closer together, and fainter, toward its two ends.
  function draw() {
    const { w, h } = size, n = Math.ceil(Math.PI * h / 2 / RIB), off = (turned / RIB % 1 + 1) % 1;
    let s = `<rect width="${w}" height="${h}" rx="${w * .22}" class="pl-groove"/>`;
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n - .5) * Math.PI, y = h / 2 + Math.sin(a) * h / 2;
      s += `<path d="M${w * .16} ${y.toFixed(1)}H${w * .84}" stroke="${COLORS.stick}" stroke-width="2" stroke-opacity="${(.15 + .75 * Math.cos(a)).toFixed(2)}"/>`;
    }
    el.innerHTML = s;
  }
  const turn = d => { turned += d; draw(); on.turn(d * DEGREES); };
  onDrag(el, el, { start: p => { last = p.y; return on.start(); }, move: p => { turn(p.y - last); last = p.y; }, end: () => on.end() });
  return { el };
}

const REACH = .6;                          // how far out on the white the tip may go before it miscues
export function tip(label, variant, on) {
  const el = svgEl(null, "svg", "pl-tip");
  el.setAttribute("viewBox", "-12 -12 24 24");
  el.setAttribute("aria-label", label);
  const at = 10 * REACH;
  function set(side, spin) {
    el.innerHTML = `${ball(variant, 0, 10)}<circle r="${at + 1.4}" class="pl-reach"/><path d="M-1.2 0H1.2M0 -1.2V1.2" class="pl-reach"/>
      <circle cx="${side * at}" cy="${-spin * at}" r="1.4" fill="${COLORS.mark}"/>`;
  }
  const put = p => {
    let x = p.x / at, y = -p.y / at;
    const d = Math.sqrt(x * x + y * y);
    if (d > 1) { x /= d; y /= d; } else if (d < .1) x = y = 0;
    on.set(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
  };
  if (on) onDrag(el, el, { start: put, move: put, end: () => on.end && on.end() });
  return { el, set };
}
