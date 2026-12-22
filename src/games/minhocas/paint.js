// Paints Minhocas' land mask on a canvas, one pixel a cell, in its theme's colours: a green (or snowy, or
// sandy) crust where the first surface was, bare earth where it has been blown open, a dark line round it.
import { W, H } from "./land.js";

const CRUST = 7, EDGE = 2;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

// The cells x0..x1, y0..y1 of mask m, `base` being the land before any craters.
export function paint(cx, m, base, colors, x0 = 0, y0 = 0, x1 = W, y1 = H) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  const img = cx.createImageData(w, h), px = img.data, top = rgb(colors.top), soil = rgb(colors.soil), dot = rgb(colors.dot), edge = rgb(colors.edge);
  const open = (x, y) => y >= 0 && y < H && x >= 0 && x < W && !m[y * W + x];
  for (let x = x0; x < x1; x++) {
    let deep = 0;   // earth above this cell before any craters
    for (let y = Math.max(0, y0 - CRUST - 1); y < y0; y++) deep = base[y * W + x] ? deep + 1 : 0;
    for (let y = y0; y < y1; y++) {
      const i = y * W + x;
      deep = base[i] ? deep + 1 : 0;
      if (!m[i]) continue;
      const rim = open(x - EDGE, y) || open(x + EDGE, y) || open(x, y - EDGE) || open(x, y + EDGE);
      const c = deep <= CRUST ? top : rim ? edge : ((x >> 2) * 7 + (y >> 2) * 13 + (x >> 4) * (y >> 4) * 5) % 29 === 0 ? dot : soil;
      const o = ((y - y0) * w + x - x0) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
  }
  cx.putImageData(img, x0, y0);
}
