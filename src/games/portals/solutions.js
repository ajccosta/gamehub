// Plays the way out that every chamber carries, with one small robot for each player. The tests use it to
// prove that each chamber can be solved; the home screen's preview shows it.
import { CHAMBERS } from "./chambers.js";
import { DT, enterChamber, stepTo } from "./physics.js";

/** The robots for a chamber: call the result before every step, and it hands `press` what each one does. */
export function robots(way) {
  const state = way.map(plan => ({ plan, i: 0, n: 0 }));
  return (g, press) => state.forEach((r, s) => {
    const b = g.bodies[s];
    // A step that is over at once hands on to the next one in the same moment.
    for (let hops = 0; r.i < r.plan.length && hops < 4; hops++) {
      const over = r.plan[r.i]({ b, g, n: r.n, press: a => press(s, a) });
      if (!over) { r.n++; return; }
      r.i++;
      r.n = 0;
    }
  });
}

/** Steps everyone stands still for first, so where they stand doesn't depend on when they start. */
export const SETTLE = 40;
const LIMIT = 6000;
const tracks = new Map();

/** What the robots of a chamber press: `{ k, s, do, ... }`, k steps after they start. */
export function track(chamber) {
  if (tracks.has(chamber)) return tracks.get(chamber);
  const { way } = CHAMBERS[chamber], g = {
    players: way.map(() => ({})), chambers: [chamber], chamber: 0, cleared: [], t: 0, k: 0,
    inputs: [], ids: way.map(() => 0), fx: [], shots: 0, transits: 0, done: false,
  };
  enterChamber(g);
  stepTo(g, SETTLE * DT);
  const run = robots(way), out = [];
  for (let k = 0; k < LIMIT && !g.done; k++) {
    run(g, (s, a) => { out.push({ k, s, ...a }); g.inputs.push({ s, id: out.length, at: g.t + DT, ...a }); });
    stepTo(g, g.t + DT);
  }
  const res = { solved: g.done, inputs: out, end: g };
  tracks.set(chamber, res);
  return res;
}
