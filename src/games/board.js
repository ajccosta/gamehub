// A table seen from above, on screen: an SVG whose layer is in the game's own units (w × h, standing
// tall), standing up on a tall stage and lying down on a wide one, and turned round when `flip`.
// Shared by the games played on one (Soccer, Button Soccer, Mini Golf).
const NS = "http://www.w3.org/2000/svg";

export const group = (parent, inner = "") => { const g = document.createElementNS(NS, "g"); g.innerHTML = inner; parent.append(g); return g; };
export const put = (node, x, y) => node.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);

// size: {w, h, padX, padY}, padding the room round the table (goals, a frame).
export function makeBoard(cls, inner, size) {
  const svg = document.createElementNS(NS, "svg");
  svg.classList.add(cls);
  const layer = group(svg, inner);
  return { svg, layer, size };
}

export function orient({ svg, layer, size: { w: W, h: H, padX, padY } }, box, flip) {
  const wide = box.clientWidth > box.clientHeight * 1.1;
  const m = wide ? (flip ? [0, -1, 1, 0, 0, W] : [0, 1, -1, 0, H, 0]) : (flip ? [-1, 0, 0, -1, W, H] : [1, 0, 0, 1, 0, 0]);
  layer.setAttribute("transform", `matrix(${m.join(" ")})`);
  svg.setAttribute("viewBox", wide ? `${-padY} ${-padX} ${H + 2 * padY} ${W + 2 * padX}` : `${-padX} ${-padY} ${W + 2 * padX} ${H + 2 * padY}`);
}

// Where a pointer event is, in table units (null before the table is laid out).
export function toBoard({ layer }, e) {
  const ctm = layer.getScreenCTM();
  return ctm && new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
}
// A direction on screen (arrow keys: x right, y down) in table units.
export function screenDir({ layer }, x, y) {
  const ctm = layer.getScreenCTM();
  if (!ctm) return { x, y };
  const i = ctm.inverse();
  return { x: i.a * x + i.c * y, y: i.b * x + i.d * y };
}
