// Where people sit round the device in pass-and-play, as pure functions. The table is round, seen from
// above, with the device in the middle the way its screen reads now. A spot is one number: the degrees
// round the table, clockwise from the middle of the screen's bottom edge (90 left, 180 top, 270 right).
// So a spot says where someone is from the screen's own bottom edge. When a phone turns its picture as
// it's turned round, only the shape of the device changes and everyone's spot stays right.
// facing.js remembers the spots, seating.js draws them.

// The hub's layout turns in quarter turns, so everyone is faced from one of four edges.
export const SIDES = [
  { id: "bottom", deg: 0, faces: "The screen turns to its bottom edge" },
  { id: "left", deg: 90, faces: "The screen turns to its left edge" },
  { id: "top", deg: 180, faces: "The screen turns to its top edge" },
  { id: "right", deg: 270, faces: "The screen turns to its right edge" },
];
// The places offered to whoever would rather tap than drag, and the words for a spot near them.
export const PLACES = [
  { deg: 0, label: "Bottom edge", sits: "{name}, sits at the bottom" },
  { deg: 45, label: "Bottom left corner", sits: "{name}, sits at the bottom left corner" },
  { deg: 90, label: "Left edge", sits: "{name}, sits at the left" },
  { deg: 135, label: "Top left corner", sits: "{name}, sits at the top left corner" },
  { deg: 180, label: "Top edge", sits: "{name}, sits at the top" },
  { deg: 225, label: "Top right corner", sits: "{name}, sits at the top right corner" },
  { deg: 270, label: "Right edge", sits: "{name}, sits at the right" },
  { deg: 315, label: "Bottom right corner", sits: "{name}, sits at the bottom right corner" },
];

export const norm = deg => ((Math.round(deg) % 360) + 360) % 360;
// How far to go from `a` to `b` the short way, -180..179; clockwise is positive.
export const turnTo = (a, b) => norm(b - a + 180) - 180;
const apart = (a, b) => Math.abs(turnTo(a, b));
const nearest = (table, deg) => table[Math.round(norm(deg) / (360 / table.length)) % table.length];
export const sideAt = deg => nearest(SIDES, deg);
export const placeNear = deg => nearest(PLACES, deg);

// Elbow room, in degrees: the most there's space for, down to the least at a crowded table.
const GAPS = [26, 21, 16, 12];
export const isFree = (deg, taken, gap = GAPS[0]) => taken.every(t => apart(t, deg) >= gap);
// The free spot closest to the one asked for. `sameSide` keeps it on the edge that was asked for.
export function freeSpot(want, taken, sameSide = false) {
  const ok = d => apart(d, want) <= 45 && (!sameSide || sideAt(d) === sideAt(want));
  for (const gap of GAPS) {
    const free = [want, ...taken.flatMap(t => [t + gap, t - gap])].map(norm).filter(d => ok(d) && isFree(d, taken, gap));
    if (free.length) return free.reduce((a, b) => apart(b, want) < apart(a, want) ? b : a);
  }
  return norm(want);
}
// The middle of the widest gap: opposite one person, between two.
export function widestGap(taken) {
  if (!taken.length) return 0;
  const at = [...taken].sort((a, b) => a - b), gap = i => (norm(at[(i + 1) % at.length] - at[i]) || (at.length === 1 ? 360 : 0));
  let best = 0;
  for (let i = 1; i < at.length; i++) if (gap(i) > gap(best)) best = i;
  return norm(at[best] + gap(best) / 2);
}
// One step (an arrow key) round the table toward `target`, past anyone in the way.
export function stepToward(spot, target, taken, step = 15) {
  const left = turnTo(spot, target);
  for (let k = step; k < Math.abs(left) + step; k += step) {
    const to = norm(spot + Math.sign(left) * Math.min(k, Math.abs(left)));
    if (isFree(to, taken, 16)) return to;
  }
  return spot;
}

// What each player is remembered by: their name, and a number for the second one with the same name.
export function keysOf(names) {
  const seen = new Map();
  return names.map(n => { const k = (seen.get(n) || 0) + 1; seen.set(n, k); return k > 1 ? `${n}\n${k}` : n; });
}

// Everyone's spot, in the players' order. `placed` ({key: deg}) holds the spots people chose and `given`
// the ones they were given to start with. A chosen spot only moves aside for another chosen one, on
// the same edge; a given one is dealt again if somebody has taken it. Returns both as they now are.
export function seatEveryone(keys, placed, given) {
  const spots = Array(keys.length), taken = [], here = {}, dealt = {}, least = GAPS.at(-1);
  const sit = (i, deg) => { taken.push(spots[i] = deg); return deg; };
  keys.forEach((k, i) => { if (Number.isFinite(placed[k])) here[k] = sit(i, isFree(placed[k], taken, least) ? norm(placed[k]) : freeSpot(placed[k], taken, true)); });
  keys.forEach((k, i) => { if (!(k in here) && Number.isFinite(given[k]) && isFree(given[k], taken, GAPS[1])) dealt[k] = sit(i, norm(given[k])); });
  keys.forEach((k, i) => { if (spots[i] == null) dealt[k] = sit(i, widestGap(taken)); });
  return { spots, placed: { ...placed, ...here }, given: dealt };
}

// The players' indices going clockwise round the table, from the first player.
export const clockwise = spots => spots.map((_, i) => i).sort((a, b) => norm(spots[a] - spots[0]) - norm(spots[b] - spots[0]) || a - b);

// --- the drawing, 100 units a side ---
export const TABLE = 28, CHAIR = 36.5, DEVICE = 19.5;   // radii: the table, where people sit, the device's corners
export const at = (deg, r) => { const a = deg * Math.PI / 180; return { x: 50 - r * Math.sin(a), y: 50 + r * Math.cos(a) }; };
export const spotOf = (x, y) => norm(Math.atan2(50 - x, y - 50) * 180 / Math.PI);

// The device's size on the table, from its screen's. `landscape` is how it's held, since some phones
// give the same width and height both ways up; null when the browser doesn't say.
export function deviceOn(width, height, landscape = null) {
  let w = width > 0 ? width : 9, h = height > 0 ? height : 16;
  if (landscape != null && w !== h && landscape !== w > h) [w, h] = [h, w];
  const k = 2 * DEVICE / Math.hypot(w, h);
  return { w: w * k, h: h * k };
}

// The stretch of the device's edge that faces each person, side by side where several share an edge:
// {deg, x, y, w}, to be drawn from (x, y) rightwards after turning the drawing by `deg` round its middle.
export function edgeMarks(spots, device) {
  const marks = [];
  for (const side of SIDES) {
    const here = spots.map((_, i) => i).filter(i => sideAt(spots[i]) === side).sort((a, b) => turnTo(side.deg, spots[b]) - turnTo(side.deg, spots[a]));
    const across = side.deg % 180 !== 0, long = (across ? device.h : device.w) - 3, w = long / here.length;
    here.forEach((i, k) => { marks[i] = { deg: side.deg, x: 50 - long / 2 + k * w + .4, y: 50 + (across ? device.w : device.h) / 2, w: w - .8 }; });
  }
  return marks;
}

// Where each name goes: {above, x, w}, over the heads of those at the top and under everyone else, nudged
// outward at the corners, and as wide as fits between the drawing's sides, the people and the other names.
export function nameTags(spots) {
  const people = spots.map(s => at(s, CHAIR));
  const tags = people.map((p, i) => {
    const a = spots[i] * Math.PI / 180, above = p.y < 34;
    return { above, x: p.x - 8 * Math.sin(a) * Math.abs(Math.cos(a)), y: p.y + (above ? -10 : 10) };
  });
  return tags.map((a, i) => {
    let w = Math.min(44, 2 * a.x, 200 - 2 * a.x);
    tags.forEach((b, j) => {
      if (i === j) return;
      if (Math.abs(a.y - b.y) < 6) w = Math.min(w, Math.abs(a.x - b.x) - 1);
      if (Math.abs(a.y - people[j].y) < 9) w = Math.min(w, 2 * (Math.abs(a.x - people[j].x) - 6.5));
    });
    return { above: a.above, x: a.x, w: Math.max(15, w) };
  });
}
