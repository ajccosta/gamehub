// The land a race runs over, by the game's own sums (TrackHeightField.cs, over Unity's Perlin noise),
// so the lobby's map shows the hills that will be there. tools/highway packs what a track needs.

const PERM = [151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225, 140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6,
  148, 247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32, 57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68,
  175, 74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122, 60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102,
  143, 54, 65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169, 200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173,
  186, 3, 64, 52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212, 207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223,
  183, 170, 213, 119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9, 129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232,
  178, 185, 112, 104, 218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241, 81, 51, 145, 235, 249, 14, 239, 107, 49, 192,
  214, 31, 181, 199, 106, 157, 184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93, 222, 114, 67, 29, 24, 72, 243, 141, 128,
  195, 78, 66, 215, 61, 156, 180];
const P = [...PERM, ...PERM];
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;
const grad = (h, x, y) => {
  h &= 15;
  const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : 0;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};

// Mathf.PerlinNoise.
export function noise(x, y) {
  x = Math.abs(x); y = Math.abs(y);
  const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255, xf = x - Math.floor(x), yf = y - Math.floor(y);
  const u = fade(xf), v = fade(yf), a = P[xi] + yi, b = P[xi + 1] + yi;
  const n = mix(mix(grad(P[P[a]], xf, yf), grad(P[P[b]], xf - 1, yf), u), mix(grad(P[P[a + 1]], xf, yf - 1), grad(P[P[b + 1]], xf - 1, yf - 1), u), v);
  return (n + .69) / 1.483;
}

const CELL = 19.5, MOUNTAINS = 2;

// How high the land is at (x, z), in metres above the start, with the lobby's `hills` (0 to 100).
export function heightField(track, hills) {
  if (track.ground) return gridField(track);
  const amount = track.biome === MOUNTAINS && hills > 0 ? Math.max(hills, 60) : hills;
  const amplitude = 7 * Math.min(1, Math.max(0, amount / 100)), [ox, oz] = track.origin;
  const [from, span, height, dx, dz] = hills > 0 && track.slope || [0, 1, 0, 0, 0];
  const raw = (x, z) => {
    const u = x / 195 + ox, v = z / 195 + oz;
    const rolling = amplitude && ((noise(u, v) - .5) + (noise(u * 2.7 + 31.4, v * 2.7 + 17.9) - .5) * .35) / .675 * amplitude;
    return rolling + (height && height * (.5 + .5 * Math.tanh(2.2 * ((x * dx + z * dz - from) / span - .5)) / Math.tanh(1.1)));
  };
  const datum = raw(0, 0);
  return (x, z) => raw(x, z) - datum;
}

// A hill climb brings its own land, as a grid of heights over its map, joined by smooth curves
// (Catmull-Rom): straight pieces would show as tiles in the map's shading.
function gridField({ view: [left, bottom, side], ground: [low, unit, text] }) {
  const n = Math.sqrt(text.length / 2) - 1, edge = i => Math.min(n, Math.max(0, i));
  const grid = Float32Array.from({ length: text.length / 2 }, (_, k) => low + unit * ((text.charCodeAt(k * 2) - 35) * 90 + text.charCodeAt(k * 2 + 1) - 35));
  const place = v => { const t = Math.min(n, Math.max(0, v * n)), i = Math.min(n - 1, Math.floor(t)); return [i, t - i]; };
  const curve = (a, b, c, d, t) => b + t / 2 * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  return (x, z) => {
    const [i, u] = place((x - left) / side), [j, v] = place((z - bottom) / side);
    const along = k => { const r = edge(k) * (n + 1); return curve(grid[r + edge(i - 1)], grid[r + i], grid[r + i + 1], grid[r + edge(i + 2)], u); };
    return curve(along(j - 1), along(j), along(j + 1), along(j + 2), v);
  };
}

// The packed line as [[x, z]], a point every 5 m.
export function pointsOf({ line: [x0, z0, text] }) {
  const out = [[x0 / 4, z0 / 4]];
  for (let i = 0, x = x0, z = z0; i < text.length; i += 2) {
    x += text.charCodeAt(i) - 80; z += text.charCodeAt(i + 1) - 80;
    out.push([x / 4, z / 4]);
  }
  return out;
}

// How many metres the road climbs from its lowest point to its highest.
export function climbOf(track, hills) {
  if (track.climb !== undefined) return track.climb;
  const at = heightField(track, hills), h = pointsOf(track).map(([x, z]) => at(x, z));
  return Math.round(Math.max(...h) - Math.min(...h));
}
