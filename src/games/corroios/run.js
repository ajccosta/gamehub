// How one runner moves among the tiles, by themselves: what the rules, the computer's looking ahead
// (ai.js) and the proof that every stretch can be run (test/corroios.test.mjs) all share.
import { T, ROWS, SOLID, BOOST_DOWN, BOOST_UP, colAt } from "./tracks.js";

export const W = 32, H = 46;    // a runner
export const FALL = 1.42;       // px up or down for each px run, so a flip covers the same ground at any speed
export const OUT = 60;          // this far off the track there's no coming back
const E = 1e-6;                 // touching isn't being inside

const solidAt = (tr, x, y) => {
  const r = Math.floor(y / T);
  return r >= 0 && r < ROWS && colAt(tr, Math.floor(x / T))[r] === SOLID;
};
const anyAt = (tr, x, y) => solidAt(tr, x, y + 1) || solidAt(tr, x, y + T) || solidAt(tr, x, y + H - 1);
// Whether runner p is inside a tile.
export const inside = (tr, p) => anyAt(tr, p.x + 1, p.y) || anyAt(tr, p.x + W - 1, p.y);

// Runner p on by dx (in place); whether a wall stopped it.
export function along(tr, p, dx) {
  const front = p.x + W + dx;
  if (!anyAt(tr, front, p.y)) { p.x += dx; return false; }
  p.x = Math.max(p.x, Math.floor(front / T) * T - W - E);
  return true;
}
// Runner p on by dy the way its gravity goes (in place), landing on what's there.
export function fall(tr, p, dy) {
  const to = p.y + p.g * dy, edge = p.g > 0 ? to + H - E : to;
  p.on = solidAt(tr, p.x + 1, edge) || solidAt(tr, p.x + W - 1, edge);
  if (!p.on) { p.y = to; return; }
  const r = Math.floor(edge / T);
  p.y = p.g > 0 ? r * T - H : (r + 1) * T;
}
// Whether p runs on a boost strip.
export function onBoost(tr, p) {
  if (!p.on) return false;
  const r = Math.floor((p.g > 0 ? p.y + H - 2 : p.y + 2) / T);
  return r >= 0 && r < ROWS && colAt(tr, Math.floor((p.x + W / 2) / T))[r] === (p.g > 0 ? BOOST_DOWN : BOOST_UP);
}
export const outside = p => p.y > ROWS * T + OUT - H || p.y < -OUT;


// Looking ahead from runner `from`, `step` px at a time: where the next flip has to come from to get to
// x = goal without ever touching a wall or falling out. [first, last] is the last run of places that do,
// [] says no flip is needed, null that there is no way. Flips are tried every `every` px. With `ease`,
// each flip has to work at that many more places in a row after it too, and the runner to stand at the end.
export function way(tr, from, goal, { step = 10, every = 20, ease = 0 } = {}) {
  const known = new Map();
  // On to the next place to try, always standing; false if that ends in a wall or outside.
  const on = p => {
    let left = every;
    do {
      if (along(tr, p, step)) return false;
      fall(tr, p, step * FALL);
      if (outside(p)) return false;
      left -= step;
    } while (p.x < goal && (left > 0 || !p.on));
    return true;
  };
  const turned = p => ({ ...p, g: -p.g, on: false });
  // Whether turning over at p, and at the next `more` places, leads on.
  const turn = (p, more = ease) => {
    const q = turned(p), r = { ...p };
    return p.on && on(q) && open(q) && (!more || on(r) && r.x < goal && turn(r, more - 1));
  };
  const open = p => {
    if (p.x >= goal) return p.on || !ease;
    const k = `${Math.round(p.x / step)},${Math.round(p.y)},${p.g}`;
    if (!known.has(k)) { const q = { ...p }; known.set(k, on(q) && open(q) || turn(p)); }
    return known.get(k);
  };
  const p = { x: from.x, y: from.y, g: from.g, on: from.on }, places = [];
  do {
    places.push([p.x, turn(p)]);
    if (!on(p)) {
      let b = places.length - 1;
      while (b >= 0 && !places[b][1]) b--;
      if (b < 0) return null;
      let a = b;
      while (a > 0 && places[a - 1][1]) a--;
      return [places[a][0], places[b][0]];
    }
  } while (p.x < goal);
  return [];
}
