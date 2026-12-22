// The picture of a track, drawn as the game's own track picker draws it: shaded land with contour
// lines, the road between its kerbs, bridges, chicanes and the start.
import { heightField, pointsOf } from "./land.js";

// Biomes in the game's order: the ground's colour, and the road's where it isn't asphalt with kerbs.
const BIOMES = [
  { ground: [.36, .62, .25] },
  { ground: [.86, .70, .46] },
  { ground: [.34, .52, .28] },
  { ground: [.52, .56, .30], road: "rgb(159 122 86)" },
  { ground: [.90, .93, .97], road: "rgb(118 122 131)" },
];
const ASPHALT = "rgb(58 60 68)", RED = "rgb(204 34 40)", WHITE = "rgb(232 232 236)", YELLOW = "rgb(245 200 40)";
const KERB = 8.125, ROAD = 6.5, STRIPE = 3; // metres from the middle, and a kerb stripe's length

// Where the sun comes from, over the relief.
const SUN = [-.6, .7, .4].map(v => v / Math.hypot(.6, .7, .4));

function drawLand(c, size, track, hills) {
  const at = heightField(track, hills), [left, bottom, side] = track.view, m = side / size;
  const h = new Float32Array((size + 1) * (size + 1));
  let low = Infinity, high = -Infinity;
  for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) {
    const v = h[j * (size + 1) + i] = at(left + i * m, bottom + (size - j) * m);
    if (v < low) low = v;
    if (v > high) high = v;
  }
  const range = high - low, step = range > .2 ? niceStep(range / 8) : 0;
  const base = BIOMES[track.biome].ground, img = c.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = j * (size + 1) + i, v = h[k], e = h[k + 1], s = h[k + size + 1];
    // The slope, eight times steeper than it is so the hills read; z runs up the picture.
    const nx = (v - e) / m * 8, nz = (s - v) / m * 8, len = Math.hypot(nx, 1, nz);
    let light = (range > .2 ? .45 + .45 * (v - low) / range : .675) * (.62 + .38 * (nx * SUN[0] + SUN[1] + nz * SUN[2]) / len);
    if (step && (Math.floor(v / step) !== Math.floor(e / step) || Math.floor(v / step) !== Math.floor(s / step))) light *= .72;
    for (let q = 0; q < 3; q++) img.data[(j * size + i) * 4 + q] = base[q] * light * 255;
    img.data[(j * size + i) * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

const niceStep = v => { const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return p * (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10); };

export function drawTrack(canvas, track, hills) {
  const size = canvas.width, c = canvas.getContext("2d"), [left, bottom, side] = track.view, px = size / side;
  drawLand(c, size, track, hills);
  const X = x => (x - left) * px, Y = z => size - (z - bottom) * px;
  const points = pointsOf(track), { road } = BIOMES[track.biome];
  const half = Math.max(ROAD * px, size / 190), kerb = Math.max(KERB * px, half + size / 280);
  const trace = (from, to) => {
    c.beginPath();
    for (let i = from; i <= to; i++) c.lineTo(X(points[i][0]), Y(points[i][1]));
    if (!track.finish && to - from === points.length - 1) c.closePath();
  };
  const stroke = (width, style, dash = []) => { c.lineWidth = width * 2; c.strokeStyle = style; c.setLineDash(dash); c.stroke(); };
  c.lineJoin = "round"; c.lineCap = "butt";

  trace(0, points.length - 1);
  // An unpaved road has no kerbs to stand out by, so it gets a dark edge (the game's has none, and is lost on snow).
  if (road) { stroke(kerb + size / 280, "rgb(40 38 40)"); stroke(kerb, road); }
  else {
    const stripe = Math.max(STRIPE * px, size / 200);
    stroke(kerb, WHITE);
    stroke(kerb, RED, [stripe, stripe]);
    stroke(half, ASPHALT);
  }
  for (const [from, to] of track.bridges || []) {
    trace(from, to);
    stroke(kerb + Math.max(size / 280, kerb * .25), "rgb(18 20 26)");
    stroke(kerb, "rgb(200 204 212)");
    stroke(half, road || ASPHALT);
  }

  // The chequered line, two squares deep, and an arrow the way the race goes.
  const line = (x, z, dx, dz, arrow) => {
    const h = Math.max(half, size / 90), q = h / 3;
    c.save();
    c.translate(X(x), Y(z)); c.rotate(Math.atan2(dx, dz));
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? "rgb(20 20 20)" : "rgb(245 245 245)";
      c.fillRect(-h + i * q, -j * q, q, -q);
    }
    if (arrow) {
      c.beginPath(); c.moveTo(-h * .8, -q * 2 - h * .35); c.lineTo(h * .8, -q * 2 - h * .35); c.lineTo(0, -q * 2 - h * 1.7);
      c.fillStyle = YELLOW; c.fill();
    }
    c.restore();
  };
  line(0, 0, 0, 1, true);
  if (track.finish) line(...track.finish, false);
  c.fillStyle = YELLOW;
  for (let i = 0; i < (track.chicanes || []).length; i += 2) {
    c.beginPath(); c.arc(X(track.chicanes[i]), Y(track.chicanes[i + 1]), Math.max(size / 130, half * .8), 0, 7); c.fill();
  }
}
