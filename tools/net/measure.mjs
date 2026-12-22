// What two players saw of the same hockey game, compared: used by tools/netplay.mjs (virtual time) and
// tools/netlab.mjs (real browsers). Pure functions over what each device recorded:
//
//   frames  [{t, puck: {x, y}, mal: [{x, y}, {x, y}], score: "0:0"}]   what it drew, t on one common clock (ms)
//   flicks  [{t, dx, dy}]                                              sudden moves of its own finger
//
// Distances are in table widths (%), times in ms. For each device:
//   input   from its own finger moving to its own paddle moving on its screen (median, 95th percentile)
//   hits    how many of its own hits it saw; `shown` how long until the puck turned that way on the other screen
//           (median, 95th percentile), and `gap` how far from the hitter's paddle it did (mean): 0 looks like a hit,
//           more looks like a puck turning in the air
//   takenBack  goals it showed that weren't
//   jumps   frames a minute where the puck moved 5% of the table further than it can fly, and the biggest excess
export const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
export const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Where a device's puck was at time t, between its frames.
function reader(frames) {
  let i = 0;
  return t => {
    if (i && frames[i].t > t) i = 0;
    while (i < frames.length - 2 && frames[i + 1].t <= t) i++;
    const a = frames[i], b = frames[i + 1], k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
    return dist(a.puck, b.puck) > 40 ? a.puck : { x: a.puck.x + (b.puck.x - a.puck.x) * k, y: a.puck.y + (b.puck.y - a.puck.y) * k };
  };
}

// `rules`: {W, PR, MR, maxV}, maxV the puck's top speed (units per ms). `side`: whose device this is.
export function compare(rules, me, other, side, from) {
  const { W, PR, MR, maxV } = rules, pct = 100 / W, mine = me.frames.filter(f => f.t >= from), theirs = other.frames;
  const minutes = (mine[mine.length - 1].t - mine[0].t) / 60000, last = Math.min(mine[mine.length - 1].t, theirs[theirs.length - 1].t);

  const input = [];
  for (const f of me.flicks) {
    if (f.t < from) continue;
    const i = me.frames.findIndex(x => x.t >= f.t), d = Math.hypot(f.dx, f.dy);
    for (let j = Math.max(1, i); j < i + 60 && j < me.frames.length; j++) {
      const a = me.frames[j - 1].mal[side], b = me.frames[j].mal[side];
      if (((b.x - a.x) * f.dx + (b.y - a.y) * f.dy) / d > W * .004) { input.push(me.frames[j].t - f.t); break; }
    }
  }

  // A hit on this screen: the puck turns while its own paddle touches it.
  const hits = [];
  for (let i = 2; i < mine.length; i++) {
    const [a, b, c] = [mine[i - 2], mine[i - 1], mine[i]], u = b.t - a.t || 1, v = c.t - b.t || 1;
    const turn = Math.hypot((c.puck.x - b.puck.x) / v - (b.puck.x - a.puck.x) / u, (c.puck.y - b.puck.y) / v - (b.puck.y - a.puck.y) / u);
    const near = Math.min(dist(b.puck, b.mal[side]), dist(c.puck, c.mal[side])) < (PR + MR) * 1.15;
    if (near && turn > maxV * .15 && dist(b.puck, c.puck) < W * .3 && (!hits.length || c.t - hits[hits.length - 1] > 120)) hits.push(c.t);
  }
  const at = reader(theirs), own = reader(me.frames);
  const shown = [], gaps = [], v = (f, t) => { const a = f(t), b = f(t + 40); return { x: b.x - a.x, y: b.y - a.y }; };
  const along = (a, b) => (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || 1);
  for (const [k, h] of hits.entries()) {
    const until = Math.min(h + 1000, (hits[k + 1] || Infinity) - 20, last - 60);
    const before = v(own, h - 60), after = v(own, h);
    if (along(before, after) > .8 || Math.hypot(after.x, after.y) * pct < .5) continue;   // too slight a turn to time
    for (let t = h - 40; t < until; t += 4) {
      const w = v(at, t);
      if (along(w, after) < .95 || Math.hypot(w.x, w.y) * pct < .2) continue;
      shown.push(Math.max(0, t - h));
      const near = theirs.filter(f => f.t > t - 60 && f.t < t + 60).map(f => dist(f.puck, f.mal[side]) - PR - MR);
      gaps.push(Math.max(0, Math.min(...near)) * pct);
      break;
    }
  }

  const jumps = [];
  for (let i = 1; i < mine.length; i++) {
    const a = mine[i - 1], b = mine[i];
    if (a.score !== b.score || Math.abs(b.puck.x - W / 2) < .01) continue;      // back to the middle after a goal
    const over = dist(a.puck, b.puck) - maxV * (b.t - a.t) * 1.05;
    if (over * pct > 5) jumps.push(over * pct);
  }
  const scores = []; for (const f of mine) if (scores[scores.length - 1] !== f.score) scores.push(f.score);
  const sum = s => s.split(":").reduce((a, b) => a + +b, 0);
  return {
    input: quantile(input, .5), input95: quantile(input, .95), hits: hits.length / minutes,
    shown: quantile(shown, .5), shown95: quantile(shown, .95), gap: mean(gaps),
    jumps: jumps.length / minutes, biggest: Math.max(0, ...jumps),
    takenBack: scores.filter((s, i) => i && sum(s) < sum(scores[i - 1]) && sum(s) > 0).length,
    score: scores[scores.length - 1], fps: mine.length / minutes / 60,
  };
}
const n = (x, d = 0) => (+x).toFixed(d).padStart(d ? 5 : 4);
export const line = r => `input→paddle ${n(r.input)} (${n(r.input95)}) ms   hit→other screen ${n(r.shown)} (${n(r.shown95)}) ms   off the paddle ${n(r.gap, 1)}%   jumps ${n(r.jumps, 1)}/min, biggest ${n(r.biggest)}%   goals taken back ${r.takenBack}`;
