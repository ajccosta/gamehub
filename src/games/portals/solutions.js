// One way through every chamber, as steps for a small robot player. The tests use them to prove that
// each chamber can be solved, alone and by two; the home screen's preview plays them.
import { CHAMBERS } from "./chambers.js";
import { DT, enterChamber, stepTo } from "./physics.js";

// A step looks at the robot's body and the game, does things through `press`, and says when it is over.
// `n` counts the DT steps it has run for.
const heading = b => (b.flip ? -b.input : b.input);
const steer = (b, m, press) => { if (heading(b) !== m) press({ do: "move", m }); };

const wait = ticks => ({ n }) => n >= ticks;
const fire = (slot, x, y) => ({ n, press }) => { if (!n) press({ do: "portal", slot, x, y }); return n >= 25; };
const tap = what => ({ n, press }) => { if (!n) press({ do: what }); return n >= 8; };
const jump = tap("jump"), grab = tap("grab");
/** Walk to x and stop there. */
const go = (x, near = 2) => ({ b, press }) => {
  const close = Math.abs(b.x - x) <= near;
  steer(b, close ? 0 : Math.sign(x - b.x), press);
  return close && b.grounded;
};
/** Keep heading one way until something is true. */
const head = (m, until) => ({ b, g, press }) => { if (until(b, g)) return true; steer(b, m, press); return false; };
/** Drift towards x until something is true. */
const drift = (x, until) => ({ b, g, press }) => {
  if (until(b, g)) return true;
  steer(b, Math.abs(b.x - x) <= 2 ? 0 : Math.sign(x - b.x), press);
  return false;
};
/** Let go of the keys and come to a stop. */
const rest = ({ b, n, press }) => { steer(b, 0, press); return n >= 15; };
const until = fn => ({ b, g }) => fn(b, g);
const on = id => until((b, g) => g.on.includes(id));
const past = x => b => b.x > x;
const landed = b => b.grounded;

// `solo` is what one player does; with two, the first player does `solo` and the second does `mate`,
// or the same as the first when there is no `mate`.
export const SOLUTIONS = {
  1: { solo: [fire(0, 16, 130), fire(1, 304, 130), head(-1, past(200)), go(284)], mate: [wait(50), head(-1, past(200)), go(284)] },
  2: {
    solo: [go(204), fire(0, 16, 40), fire(1, 16, 132), head(-1, b => b.y < 70), rest, grab,
      head(1, b => b.y > 130), go(206), rest, grab, on("b1"), go(284)],
    mate: [go(284)],
  },
  3: {
    solo: [go(72, 1), fire(0, 128, 164), fire(1, 196, 144), head(1, past(81)), drift(112, b => b.vy < 0),
      drift(270, b => landed(b) && b.y < 60), go(280)],
    mate: [wait(100), go(72, 1), head(1, past(81)), drift(112, b => b.vy < 0), drift(270, b => landed(b) && b.y < 60), go(280)],
  },
  4: {
    solo: [fire(0, 144, 58), fire(1, 266, 148), on("r1"), head(1, past(180)),
      drift(188, b => b.y < 70), drift(284, landed), go(284)],
    mate: [on("r1"), head(1, past(180)), drift(188, b => b.y < 70), drift(284, landed), go(284)],
  },
  5: {
    solo: [fire(0, 16, 130), head(1, past(80)), drift(94, b => b.y < 56 && b.vy > -0.1), fire(1, 304, 44),
      drift(40, landed), head(-1, past(200)), go(280)],
    mate: [until((b, g) => g.portals[0][1]), head(-1, past(200)), go(280)],
  },
  6: {
    solo: [go(120), jump, head(1, past(140)), go(150), wait(20), fire(1, 204, 136), go(28), fire(0, 144, 135),
      head(1, past(170)), head(1, b => landed(b) && b.x > 243), go(280)],
    mate: [until((b, g) => g.portals[0][0]), go(28), head(1, past(170)), head(1, b => landed(b) && b.x > 243), go(280)],
  },
  7: {
    solo: [fire(0, 240, 16), go(62), rest, grab, fire(1, 115, 148), go(94, 1), rest, grab, on("b1"), go(84), jump, head(1, past(200)), go(284)],
    mate: [on("b1"), wait(70), go(84), jump, head(1, past(200)), go(284)],
  },
  8: {
    solo: [go(196), fire(0, 16, 44), fire(1, 16, 130), head(-1, b => b.y < 76), rest, grab,
      head(1, b => b.y > 130), go(129), rest, grab, on("b1"), fire(0, 140, 30), fire(1, 187, 148), on("r1"),
      go(150), jump, head(1, past(214)), drift(228, b => b.y < 74), drift(284, landed), go(284)],
    mate: [on("r1"), go(150), jump, head(1, past(214)), drift(228, b => b.y < 74), drift(284, landed), go(284)],
  },
};

/** The robots for a chamber: call the result before every step, and it hands `press` what each one does. */
export function robots(id, count) {
  const { solo, mate = solo } = SOLUTIONS[id];
  const state = Array.from({ length: count }, (_, s) => ({ plan: s ? mate : solo, i: 0, n: 0 }));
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

/** What the robots press in a chamber: `{ k, s, do, ... }`, k steps after they start. */
export function track(chamber, count) {
  const key = `${chamber}:${count}`;
  if (tracks.has(key)) return tracks.get(key);
  const g = {
    players: Array.from({ length: count }, () => ({})), chambers: [chamber], chamber: 0, t: 0, k: 0,
    inputs: [], ids: Array(count).fill(0), fx: [], shots: 0, transits: 0, done: false,
  };
  enterChamber(g);
  stepTo(g, SETTLE * DT);
  const run = robots(CHAMBERS[chamber].id, count), out = [];
  for (let k = 0; k < LIMIT && !g.done; k++) {
    run(g, (s, a) => { out.push({ k, s, ...a }); g.inputs.push({ s, id: out.length, at: g.t + DT, ...a }); });
    stepTo(g, g.t + DT);
  }
  const res = { solved: g.done, inputs: out, end: g };
  tracks.set(key, res);
  return res;
}
