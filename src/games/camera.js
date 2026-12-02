// A map to drag and pinch: an SVG whose viewBox follows a camera. One finger drags, two pinch, a wheel
// zooms, and −, + and Fit buttons go in `buttons`. Until the player moves it, the camera keeps the
// whole map in view. Games share it: Lissabonne's tiles and Cascais's landscapes.
import { el } from "../utils.js";

// map: the <svg>. show(bounds) after each render, with bounds {x0, y0, x1, y1} in map units.
export function camera(map, buttons, { min = 0.16, max = 2.2, fitMax = 1.3 } = {}) {
  let cam = null, auto = true, bounds = null;
  const size = () => [map.clientWidth || 300, map.clientHeight || 300];
  const fit = () => {
    const [w, h] = size(), { x0, y0, x1, y1 } = bounds;
    cam = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.max(min, Math.min(fitMax, w / (x1 - x0), h / (y1 - y0))) };
  };
  const apply = () => {
    if (!cam) return;
    const [w, h] = size();
    map.setAttribute("viewBox", `${cam.x - w / 2 / cam.s} ${cam.y - h / 2 / cam.s} ${w / cam.s} ${h / cam.s}`);
    fitBtn.hidden = auto;
  };
  const manual = () => { auto = false; apply(); };
  // Zoom by f keeping the map point under (px, py) (client pixels) where it is.
  const zoomAt = (px, py, f) => {
    const b = map.getBoundingClientRect(), dx = px - b.left - b.width / 2, dy = py - b.top - b.height / 2;
    const mx = cam.x + dx / cam.s, my = cam.y + dy / cam.s;
    cam.s = Math.max(min, Math.min(max, cam.s * f));
    cam.x = mx - dx / cam.s; cam.y = my - dy / cam.s;
  };
  const zoomBy = f => { if (!cam) return; const b = map.getBoundingClientRect(); zoomAt(b.left + b.width / 2, b.top + b.height / 2, f); manual(); };
  const zb = (label, title, fn) => { const b = el("button", "ghost small", label); b.type = "button"; b.title = title; b.addEventListener("click", fn); buttons.append(b); return b; };
  zb("−", "Zoom out", () => zoomBy(1 / 1.3));
  zb("+", "Zoom in", () => zoomBy(1.3));
  const fitBtn = zb("Fit", "Show the whole map", () => { auto = true; if (bounds) fit(); apply(); });

  // A tap that turned into a drag isn't a tap.
  const pts = new Map();
  let start = null, moved = false;
  map.addEventListener("pointerdown", e => {
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { start = [e.clientX, e.clientY]; moved = false; }
  });
  const move = e => {
    if (!map.isConnected) return removeEventListener("pointermove", move);
    if (!pts.has(e.pointerId) || !cam) return;
    const prev = pts.get(e.pointerId), now = [e.clientX, e.clientY];
    if (pts.size === 1) {
      if (!moved && Math.hypot(now[0] - start[0], now[1] - start[1]) < 8) return;
      cam.x -= (now[0] - prev[0]) / cam.s; cam.y -= (now[1] - prev[1]) / cam.s;
    } else {
      const o = [...pts].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev[0] - o[0], prev[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]);
      cam.x -= (now[0] - prev[0]) / 2 / cam.s; cam.y -= (now[1] - prev[1]) / 2 / cam.s;
      if (d0 > 0) zoomAt((now[0] + o[0]) / 2, (now[1] + o[1]) / 2, d1 / d0);
    }
    moved = true;
    pts.set(e.pointerId, now);
    manual();
  };
  addEventListener("pointermove", move);
  const up = e => pts.delete(e.pointerId);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  map.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  map.addEventListener("wheel", e => { if (!cam) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); manual(); }, { passive: false });
  new ResizeObserver(() => { if (bounds) { if (auto) fit(); apply(); } }).observe(map);

  return {
    show(b) { bounds = b; if (auto || !cam) fit(); apply(); },
    // Back to fitting the whole map (a new board to look at).
    reset() { auto = true; },
  };
}
