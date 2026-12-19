// The pitch on screen, for both soccer views: an SVG whose layer is in pitch units, standing up on a
// tall stage and lying down on a wide one, turned so that `flip` puts team 1's goal nearest.
import { W, H } from "./pitch.js";
import { pitch } from "./art.js";

const NS = "http://www.w3.org/2000/svg";
const PAD_X = 7, PAD_Y = 11; // room round the pitch for the goals

export const group = (parent, inner = "") => { const g = document.createElementNS(NS, "g"); g.innerHTML = inner; parent.append(g); return g; };
export const put = (node, x, y) => node.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);

export function makePitch(cls) {
  const svg = document.createElementNS(NS, "svg");
  svg.classList.add(cls);
  const layer = group(svg, pitch());
  return { svg, layer };
}

export function orient({ svg, layer }, box, flip) {
  const wide = box.clientWidth > box.clientHeight * 1.1;
  const m = wide ? (flip ? [0, -1, 1, 0, 0, W] : [0, 1, -1, 0, H, 0]) : (flip ? [-1, 0, 0, -1, W, H] : [1, 0, 0, 1, 0, 0]);
  layer.setAttribute("transform", `matrix(${m.join(" ")})`);
  svg.setAttribute("viewBox", wide ? `${-PAD_Y} ${-PAD_X} ${H + 2 * PAD_Y} ${W + 2 * PAD_X}` : `${-PAD_X} ${-PAD_Y} ${W + 2 * PAD_X} ${H + 2 * PAD_Y}`);
}

// Where a pointer event is, in pitch units (null before the pitch is laid out).
export function toPitch({ layer }, e) {
  const ctm = layer.getScreenCTM();
  return ctm && new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
}
// A direction on screen (arrow keys: x right, y down) in pitch units.
export function screenDir({ layer }, x, y) {
  const ctm = layer.getScreenCTM();
  if (!ctm) return { x, y };
  const i = ctm.inverse();
  return { x: i.a * x + i.c * y, y: i.b * x + i.d * y };
}
