import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/games/tabletennis/rules.js";
import { TABLE, RUBBERS, landing, step as move } from "../src/games/tabletennis/physics.js";

const NOW = 1e6, me = { name: "Ana" }, bo = { name: "Bo" };
const fresh = (o = {}, players = [me]) => ({ ...R.newGame(players, o, NOW), ready: [true, true] });
const NONE = R.HELPS.find(h => h.id === "none");
const FLAT = { v: [2.5, 0, .6], n: [1, 0, .1] }, key = s => R.flightKey(s);
// The paddle at the ball as it gets `deep` metres in front of where the hand rests, `off` from its middle.
function at(s, seat, { deep = .1, off = [0, 0], ...swing } = {}) {
  const d = R.dirOf(seat), x = R.place(seat, [deep, 0, 0])[0], to = R.flight(s, seat).find(p => (p.x - x) * d <= 0);
  if (!to) return null;
  const p = R.reach(seat, to), far = R.reach(seat, { x: 0, y: d, z: 0 })[1];
  return R.swung({ ...FLAT, ...swing, p: [p[0], p[1] + off[0] * far, p[2] + off[1] * far] }, to.t);
}
// The seat to serve throws the ball up at `when`, and swings as it falls past `up` metres above their paddle.
const REST = { p: [0, 0, 0], v: [0, 0, 1], n: [1, 0, 0] };
const throws = (s, seat, when, hand = REST) => R.act(s, seat, R.tossing(hand, when), when);
function serves(g, seat, when, { up = 0, hand = {} } = {}) {
  const s = throws(g, seat, when), p = hand.p || [.05, 0, 0], ball = R.flight(R.advance(s, when + 10), seat).find(b => b.z <= R.place(seat, p)[2] + up);
  return R.act(s, seat, R.swung({ p, v: [2.5, 0, .3], n: [1, 0, 0], ...hand }, ball.t), ball.t);
}
// Runs g on, with the paddles of `seats` taken to every ball.
function play(g, { seats = [0], until = s => s.done, max = 600000, ...how } = {}) {
  let s = g;
  const done = {};
  while (!until(s) && s.t < g.t + max) {
    s = R.advance(s, s.t + 10);
    for (const i of seats) {
      if (R.holding(s, i) && !s.log) { s = serves(s, i, s.t + 300); continue; }
      if (s.up !== 1 || s.by === i || s.dead || s.serve || s.log || done[i] === key(s)) continue;
      const a = at(s, i, how), next = a && a.at <= s.t + 400 ? R.act(s, i, a, s.t) : null;
      if (next) { s = next; done[i] = key(s); }
    }
  }
  return s;
}
const served = seat => {
  const g = fresh({ help: "lots" }, seat ? [bo, me] : [me, bo]);
  g.score = [seat ? 0 : 2, 0]; g.target = 21; g.by = 1 - seat; g.robot[g.by] = true; g.ball.x = -R.dirOf(g.by) * 1.55;
  return g;
};

test("alone, the computer takes the other side; two play each other", () => {
  assert.deepEqual(fresh().robot, [false, true]);
  assert.deepEqual(fresh({}, [me, bo]).robot, [false, false]);
  assert.deepEqual(fresh({}, [me, { name: "C", ai: { level: "pro" } }]).level, ["gentle", "pro"]);
});

test("the computer's serve bounces on both sides, whichever side it has, and a ball nobody meets is the server's point", () => {
  for (let n = 0; n < 4; n++) {
    const g = fresh({}, [me, bo]);
    g.score = [n * 2, 0]; g.target = 21; g.by = R.server(g); g.robot[g.by] = true; g.ball.x = -R.dirOf(g.by) * 1.55;
    const s = R.advance(g, NOW + 6000), tables = s.ev.filter(e => e.k === "table").map(e => e.seat);
    assert.deepEqual(tables.slice(0, 2), [g.by, 1 - g.by]);
    assert.equal(s.score[g.by], g.score[g.by] + 1, JSON.stringify(s.ev));
    assert.equal(s.tally[1 - g.by].none, 1);
  }
});

test("a paddle at the ball sends it back on to the table with help, at any sensible angle and depth", () => {
  let n = 0;
  for (const seat of [0, 1]) for (const deep of [-.1, .1, .35]) for (const up of [-.4, 0, .4]) for (const right of [-.4, 0, .4]) for (const v of [0, 1.4, 6]) {
    const s = play(served(seat), { seats: [seat], deep, v: [v, 0, .3], n: [Math.sqrt(1 - up * up - right * right), right, up], until: s => s.tally[seat].hit && s.up === 1 || s.dead });
    assert.ok(!s.dead && s.by === seat, JSON.stringify([seat, deep, up, right, v, s.ev]));
    n++;
  }
  assert.equal(n, 162);
});

test("the ball is only hit where the paddle is, and a miss says which way to reach", () => {
  for (const seat of [0, 1]) for (const help of R.HELPS) for (const way of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = { ...served(seat), help: help.id }, ends = { seats: [seat], until: s => s.tally[seat].hit || s.tally[seat].whiff || s.dead };
    const near = play(g, { ...ends, off: way.map(v => v * (help.reach - .03)) }), far = play(g, { ...ends, off: way.map(v => v * (help.reach + .03)) });
    assert.equal(near.tally[seat].hit, 1, JSON.stringify([seat, help.id, way]));
    const miss = far.ev.find(e => e.k === "whiff");
    assert.ok(miss && !far.tally[seat].hit, JSON.stringify([seat, help.id, way]));
    assert.ok(way[0] ? miss.right * way[0] < 0 && Math.abs(miss.up) < .05 : miss.up * way[1] < 0 && Math.abs(miss.right) < .05, JSON.stringify([way, miss]));
  }
});

test("the paddle leans towards the ball just before they meet, as much as the help says, without a jump", () => {
  for (const seat of [0, 1]) for (const help of R.HELPS) for (const off of [[.4, 0], [-.3, .3], [0, -.4]]) {
    const s = R.advance(served(seat), NOW + 300); let g = s;
    while (!R.flight(g, seat).length && g.t < NOW + 5000) g = R.advance(g, g.t + 10);
    const path = R.flight(g, seat), deep = R.place(seat, [.1, 0, 0])[0], to = path.find(p => (p.x - deep) * R.dirOf(seat) <= 0), ball = R.reach(seat, to);
    const hand = [.1, ball[1] - off[0], ball[2] - off[1]], is = { at: R.place(seat, hand) };
    let now = [0, 0], most = 0;
    for (let t = to.t - 1000; t < to.t - 2; t += 16) {
      const next = R.lean(now, path, seat, { ...is, t }, 16, help.lean);
      if (t < to.t - 450) assert.deepEqual(next.map(Math.abs), [0, 0], "not yet");
      most = Math.max(most, Math.hypot(...next.map((v, i) => v - now[i]))); now = next;
    }
    now.forEach((v, i) => assert.ok(Math.abs(v - off[i] * help.lean) < .02, `${seat} ${help.id} ${off}: ${now}`));
    assert.ok(most < .05, `${most} m at once`);
    for (let t = to.t + 1; t < to.t + 500; t += 16) now = R.lean(now, [], seat, { ...is, t }, 16, help.lean);
    assert.ok(Math.hypot(...now) < .01, "and back to the hand afterwards");
  }
});

test("a serve can be reached without leaning over the table, and the middle of the hand's place is near it", () => {
  for (const seat of [0, 1]) for (let k = 0; k < 12; k++) {
    const g = served(seat); g.t += k * 1234; g.serveAt += k * 1234;
    const s = R.advance(g, g.serveAt + 200), a = at(s, seat, { deep: 0 });
    assert.ok(a && Math.abs(a.pr) < .35 && Math.abs(a.pu) < .25, JSON.stringify(a));
  }
});

test("the ball meets a paddle between two places of the hand, or as it comes up if the paddle is already past it", () => {
  const path = Array.from({ length: 50 }, (_, i) => ({ t: 1000 + i * 8, x: -1 - i * .024, y: 0, z: .2 }));      // 3 m/s
  const still = R.meets(path, 0, { t: 1100, p: [-1.6, 0, 0] }, { t: 1300, p: [-1.6, 0, 0] });
  assert.ok(Math.abs(still - 1200) < 2, String(still));
  assert.equal(R.meets(path, 0, { t: 1000, p: [-1.6, 0, 0] }, { t: 1100, p: [-1.6, 0, 0] }), null, "not there yet");
  const swing = R.meets(path, 0, { t: 1100, p: [-1.7, 0, 0] }, { t: 1200, p: [-1.3, 0, 0] });
  assert.ok(swing > 1100 && swing < 1160, String(swing));
  assert.equal(R.meets(path, 0, { t: 990, p: [-.8, 0, 0] }, { t: 1010, p: [-.8, 0, 0] }), 1000);
  assert.equal(R.meets(path, 0, { t: 1300, p: [-1.2, 0, 0] }, { t: 1320, p: [-1.2, 0, 0] }), null, "gone by");
  assert.equal(R.meets([], 0, { t: 0, p: [0, 0, 0] }, { t: 9, p: [0, 0, 0] }), null);
});

test("the harder the arm swings the faster the ball leaves, and a still paddle blocks", () => {
  const out = [0, 2, 3.5, 5].map(v => play({ ...served(0), help: "some" }, { v: [v, 0, .3], until: s => s.tally[0].hit || s.dead }).ev.findLast(e => e.k === "hit").v);
  assert.ok(out[0] > 2 && out.every((v, i) => !i || v > out[i - 1] + .1), out.join(" "));
});

test("without help the angle decides: a flat face goes in, one that looks at the sky goes long", () => {
  const ball = { x: -1.5, y: 0, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, rubber = RUBBERS[1];
  const from = up => landing(R.returned(ball, 0, { v: [2.5, 0, .6], n: [Math.sqrt(1 - up * up), 0, up] }, rubber, NONE));
  const good = from(.12);
  assert.ok(good.x > 0 && good.x < TABLE.L / 2 && good.net > TABLE.NET, JSON.stringify(good));
  assert.ok(from(.6).x > TABLE.L / 2, JSON.stringify(from(.6)));
  assert.ok(landing(R.returned(ball, 0, { v: [2.5, 0, .6], n: [.92, .38, .1] }, rubber, NONE)).y > .3, "turned right, it goes right");
});

test("with lots of help even the hardest swing lands, and leaves the other player time to answer", () => {
  for (const v of [3, 6, 10, 16]) {
    const b = R.returned({ x: -1.4, y: .1, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, 0, { v: [v, 0, v * .4], n: [.97, 0, -.2] }, RUBBERS.find(r => r.def), R.HELPS.find(h => h.id === "lots"));
    let ms = 0, up = false;
    while (ms < 2000 && !(up && b.vz <= 0)) { ms += R.DT; if (move(b, R.DT / 1000) === "table") { assert.ok(b.x > 0 && !up); up = true; } }
    assert.ok(up && ms > 300 && ms < 1300, `${v} m/s: ${ms} ms`);
  }
});

// What comes of one swing at a middling ball with the default help: where it lands (as x), and the ball that left.
const DEF = R.HELPS.find(h => h.def), STILL = { x: -1.5, y: 0, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
const hits = (v, up = .12, { help = DEF, ball = STILL, off = 0 } = {}) => {
  const b = R.returned(ball, 0, { v, n: [Math.sqrt(1 - up * up), 0, up] }, RUBBERS.find(r => r.def), help, off);
  return { ...landing({ ...b }), b, fast: Math.hypot(b.vx, b.vy, b.vz) };
};
const lands = h => h.x > 0 && h.x < TABLE.L / 2 && h.net > TABLE.NET;

test("with the default help a sensible swing lands, one that is too hard goes long, and a face looking down nets a hard one", () => {
  for (const v of [2.5, 3, 4]) assert.ok(lands(hits([v, 0, .8])), JSON.stringify(hits([v, 0, .8])));
  assert.ok(hits([9, 0, 1]).x > TABLE.L / 2, "too hard");
  assert.ok(hits([5, 0, 1], -.5).net < TABLE.NET, "face down");
  assert.ok(lands(hits([9, 0, 1], .12, { help: R.HELPS[0] })), "lots of help takes care of both");
});

test("brushing up gives topspin, which lets a ball just as fast land; chopping down gives backspin", () => {
  const drive = hits([4.5, 0, 1]), loop = hits([3, 0, 5], 0), chop = hits([3, 0, -3]);
  assert.ok(loop.b.wy > drive.b.wy + 100 && chop.b.wy < -80, [drive, loop, chop].map(h => h.b.wy).join());
  assert.ok(lands(loop), JSON.stringify(loop));
});

test("spin bends the flight and changes the bounce", () => {
  const run = wy => {
    const b = { x: -1.3, y: 0, z: .4, vx: 6, vy: 0, vz: 1, wx: 0, wy, wz: 0 };
    let ms = 0;
    while (ms < 2000) { ms += R.DT; if (move(b, R.DT / 1000) === "table") break; }
    return { x: b.x, vx: b.vx };
  };
  const top = run(200), none = run(0), back = run(-150);
  assert.ok(top.x < none.x - .1 && back.x > none.x + .1, "topspin dips, backspin floats");
  assert.ok(top.vx > none.vx + .5 && top.vx > back.vx + .5, "topspin kicks on");
});

test("a ball met near the paddle's edge leaves duller", () => {
  assert.ok(hits([4, 0, 1], .12, { off: 1 }).fast < hits([4, 0, 1]).fast * .8);
});

test("a hand that goes up faster throws the serve higher, up to a point", () => {
  const top = vu => Math.max(...R.flight(R.advance(throws(fresh({}, [me, bo]), 0, NOW + 1000, { ...REST, v: [0, 0, vu] }), NOW + 1010), 0).map(p => p.z));
  const [low, mid, high, wild] = [.2, 1.2, 2.2, 9].map(top);
  assert.ok(mid > low + .2 && high > mid + .2 && wild < high + .3, [low, mid, high, wild].join());
});

test("serves differ with the swing: speed, spin and direction are the player's", () => {
  const of = (v, n = [1, 0, 0], help = "some") => serves(fresh({ help }, [me, bo]), 0, NOW + 1000, { up: .1, hand: { v, n } });
  const then = s => R.advance(s, s.log.at(-1).at + 10), hit = s => then(s).ev.findLast(e => e.k === "hit");
  const flat = hit(of([3, 0, .3])), brushed = hit(of([3, 0, 4])), chopped = hit(of([3, 0, -4]));
  assert.ok(brushed.top > flat.top + 60 && chopped.top < flat.top - 60, JSON.stringify([flat, brushed, chopped]));
  const left = of([3, -1.2, .3]), right = of([3, 1.2, .3]), vy = s => then(s).ball.vy;
  assert.ok(vy(right) - vy(left) > .3, `${vy(left)} ${vy(right)}`);
  assert.ok(new Set([flat.v, hit(of([6, 0, 3])).v, hit(of([1.5, 0, .3])).v]).size > 1);
});

test("a lot of spin on the ball makes the computer miss more", () => {
  const misses = w => Array.from({ length: 200 }, (_, i) => {
    const g = served(1);
    // Player 1's ball, up on the computer's side, just after a hit with this much spin on it.
    Object.assign(g, { t: NOW + i * 20, serve: false, serveAt: NOW - 10, by: 1, up: 1, robot: [true, false], ball: { ...STILL, x: -1.6, vx: -2 }, ev: [{ k: "hit", seat: 1, at: NOW - 10, v: 6, w, top: w }] });
    const s = R.advance(g, g.t + 40), e = s.ev.at(-1);
    if (e.seat !== 0 || e.k !== "hit") return null;
    const l = landing({ ...s.ball });
    return l.x > TABLE.L / 2 ? 1 : 0;
  }).filter(v => v !== null);
  const share = w => { const m = misses(w); assert.ok(m.length > 150, `${m.length} hits`); return m.reduce((a, b) => a + b, 0) / m.length; };
  assert.ok(share(40) < .2 && share(400) > .4, `${share(40)} ${share(400)}`);
});

test("a paddle with no ball to meet changes nothing", () => {
  const g = served(1), idle = R.swung({ p: [0, 0, 0], ...FLAT }, NOW + 500);
  const s = R.advance(R.act(g, 1, idle, NOW + 500), NOW + 1500), { log, ...plain } = s;
  assert.deepEqual(plain, R.advance(g, NOW + 1500));
});

test("hits make the same game whichever order they arrive in", () => {
  const g = R.advance(served(0), NOW + 2700); g.robot = [false, false];
  const first = g, a = at(first, 0), after = R.advance(R.act(first, 0, a, a.at - 80), a.at + 10), b = at(after, 1), now = b.at - 80;
  const one = R.act(R.act(g, 0, a, now), 1, b, now), two = R.act(R.act(g, 1, b, now), 0, a, now);
  assert.deepEqual(R.advance(one, now + 4000), R.advance(two, now + 4000));
  assert.deepEqual(R.advance(one, now + 4000), R.advance(R.advance(one, now + 31), now + 4000), "nor does stopping on the way");
  assert.ok(R.advance(one, now + 200).ev.filter(e => e.k === "hit").length === 2);
});

test("a match ends at the target, two points clear, and the host's folding changes nothing", () => {
  const s = play(fresh({ target: 5 }));
  assert.ok(s.done && s.score[s.winner] >= 5 && s.score[s.winner] - s.score[1 - s.winner] >= 2, JSON.stringify(s.score));
  assert.ok(s.tally[0].hit > 3);
  const g = fresh();
  g.score = [2, 0]; g.target = 21; g.by = 1; g.ball.x = 1.55;
  let folded = g;
  for (let t = NOW; t < NOW + 20000; t += 700) folded = R.tick(folded, t) || folded;
  assert.ok(folded.t > g.t);
  assert.deepEqual(R.advance(folded, NOW + 22000), R.advance(g, NOW + 22000));
});

test("a player who leaves is played on by the computer", () => {
  const s = R.removePlayer(fresh({}, [me, bo]), 0, NOW + 3000);
  assert.ok(s.robot[0] && s.players[0].out);
});

test("state stays plain JSON, and bad actions do nothing", () => {
  const s = R.advance(fresh(), NOW + 9000);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  for (const a of [null, {}, { t: "hit" }, { t: "hit", at: NOW, vf: "x" }, { ...R.swung({ p: [0, 0, 0], ...FLAT }, NOW - 9000) }]) assert.equal(R.act(s, 0, a, NOW + 9000), null);
});

test("the first serve waits until every player's phone is ready", () => {
  let g = R.newGame([me, { name: "B" }], {}, NOW);
  assert.equal(R.act(g, 0, { t: "ready" }, NOW + 5000).ready.join(), "true,false");
  g = R.act(g, 0, { t: "ready" }, NOW + 5000);
  assert.equal(R.act(g, 0, { t: "ready" }, NOW + 6000), null);
  g = R.advance(R.act(g, 0, R.swung({ p: [0, 0, 0], v: [5, 0, 1], n: [1, 0, 0] }, NOW + 9000), NOW + 9050), NOW + 60000);
  assert.deepEqual([g.score, g.tally[0].whiff, g.ev.length], [[0, 0], 0, 0], "swings before that are only practice");
  g = R.act(g, 1, { t: "ready" }, NOW + 60000);
  assert.ok(R.holding(g, 0) && !R.holding(g, 1));
  assert.equal(R.advance(throws(g, 0, NOW + 60500), NOW + 60510).ev[0].k, "toss");
});

test("the ball waits in the server's hand until they throw it, and only they can", () => {
  const g = R.advance(fresh({}, [me, bo]), NOW + 90000);
  assert.ok(R.holding(g, 0) && !g.ev.length && !g.score[0] && !g.score[1]);
  assert.deepEqual(R.advance(throws(g, 1, g.t + 100), g.t + 3000), R.advance(g, g.t + 3000), "the other player's throw is nothing");
  assert.deepEqual(R.advance(R.act(g, 0, R.swung({ p: [0, 0, 0], ...FLAT }, g.t + 100), g.t + 100), g.t + 3000), R.advance(g, g.t + 3000), "nor is a swing before it");
});

test("a serve a player hits as it falls bounces on both sides, at any sensible height, speed and tilt", () => {
  for (const help of ["lots", "some"]) for (const seat of [0, 1]) for (const up of [-.1, .1, .28]) for (const v of [1, 2.5, 6]) for (const tilt of [-.3, 0, .3]) for (const right of [-.3, .3]) {
    if (help === "some" && v > 5) continue;                  // with less help a wild one may go out
    const g = fresh({ help }, [me, bo]);
    g.score = [seat * 2, 0]; g.target = 21; g.by = seat; g.ball = { ...g.ball, x: -R.dirOf(seat) * 1.55 };
    if (help === "some" && v < 2) continue;                  // and a soft one may not get over the net
    const s = serves(g, seat, NOW + 1000, { up, hand: { p: [.05, 0, 0], v: [v, 0, .3], n: [Math.sqrt(1 - tilt * tilt - right * right), right, tilt] } }), end = R.advance(s, NOW + 5000);
    assert.deepEqual(end.ev.filter(e => e.k === "table").slice(0, 2).map(e => e.seat), [seat, 1 - seat], JSON.stringify([help, seat, up, v, tilt, right, end.ev]));
  }
});

test("a thrown ball nobody hits is caught, costs nothing and can be thrown again", () => {
  const g = fresh({}, [me, bo]), up = throws(g, 0, NOW + 1000), s = R.advance(up, NOW + 3000);
  assert.deepEqual(s.ev.map(e => e.k), ["toss", "caught"]);
  assert.ok(R.holding(s, 0) && !s.score[0] && !s.score[1] && !s.tally[0].none);
  assert.equal(R.advance(serves(s, 0, NOW + 3500), NOW + 5000).ev.filter(e => e.k === "hit").length, 1);
});

test("a swing too early or too late says so, leaves the ball in the air, and another can still hit it", () => {
  const g = throws(fresh({}, [me, bo]), 0, NOW + 1000), path = R.flight(R.advance(g, NOW + 1010), 0), z = R.place(0, [0, 0, 0])[2];
  const swing = p => R.swung({ p: [.05, 0, 0], ...FLAT }, p.t), high = path.find(b => b.z < z + .6), good = path.find(b => b.z < z + .1), low = path.at(-1), over = [.05, 0, .35];
  const early = R.act(g, 0, swing(high), high.t), air = R.advance(early, high.t + 20).ev.at(-1);
  assert.ok(air.k === "air" && air.up > .45);
  assert.equal(R.advance(R.act(early, 0, swing(good), good.t), good.t + 20).ev.at(-1).k, "hit");
  const late = R.advance(R.act(g, 0, R.swung({ p: over, ...FLAT }, low.t), low.t), low.t + 2).ev.at(-1);
  assert.ok(late.k === "air" && late.up < -.6, JSON.stringify(late));
  const rising = R.advance(R.act(g, 0, R.swung({ p: [.05, 0, .2], ...FLAT }, NOW + 1100), NOW + 1100), NOW + 1120);
  assert.equal(rising.ev.at(-1).k, "toss", "on its way up it can't be hit");
});

test("one swing serves once: through the ball, or from in front of it, once it is low enough", () => {
  const path = Array.from({ length: 60 }, (_, i) => ({ t: 1000 + i * 8, x: -1.5, y: 0, z: 1 - i * .02 })), run = list => {
    const sw = new R.ServeSwing(), out = [];
    for (const [t, x, v] of list) { const o = sw.see(path, 0, { t, at: [x, 0, .3], v: [v, 0, 0] }, .45); if (o) out.push(o.t); }
    return out;
  };
  const through = Array.from({ length: 30 }, (_, i) => [1000 + i * 16, -1.9 + i * .03, 2]);
  assert.deepEqual(run(through), [1224]);
  assert.deepEqual(run(through.map(([t, , v]) => [t, -1.2, v])), [1112], "already past it: as soon as it is low enough");
  assert.deepEqual(run([[1000, -1.2, 2], [1016, -1.2, 2], [1032, -1.2, .1], [1300, -1.2, 2], [1316, -1.2, 2]]), [1016, 1300], "too early, and again");
  assert.deepEqual(run(through.map(([t, x]) => [t, x, .2])), [], "carried, not swung");
});

test("a thrown ball is there for a natural swing: about a second later, forward or across, and even low", () => {
  for (const seat of [0, 1]) for (const [after, v] of [[950, [2.5, 0, .5]], [1050, [3.5, -1, 1]], [1050, [.1, 1.6, -1]], [1050, [0, -1.5, .5]]]) {
    const g = fresh({}, [me, bo]);
    g.by = seat; g.score = [seat * 2, 0]; g.target = 21; g.ball = { ...g.ball, x: -R.dirOf(seat) * 1.55 };
    const up = throws(g, seat, NOW + 1000), t = NOW + 1000 + after, s = R.advance(R.act(up, seat, R.swung({ p: [.1, .1, 0], v, n: [.8, .4, .4] }, t), t), t + 1500);
    assert.deepEqual(s.ev.map(e => e.k).filter(k => k !== "cord").slice(0, 4), ["toss", "hit", "table", "table"], JSON.stringify([seat, after, v, s.ev]));
    assert.ok(Object.values(s.ball).every(Number.isFinite));
  }
});

test("with lots of help any swing that meets the ball they threw is a good serve", () => {
  let met = 0;
  for (const p of [[-.2, -.5, -.15], [0, 0, 0], [.3, .4, .2]]) for (const v of [[1, 0, 0], [4, -2, 1], [0, -3, 2], [6, 0, 0]]) for (const n of [[1, 0, 0], [.6, .6, -.5], [-.9, -.3, .1]]) for (const after of [850, 1020, 1060]) {
    const g = fresh({ help: "lots" }, [me, bo]), up = R.act(g, 0, R.tossing({ p, v: [0, 0, 1], n }, NOW + 1000), NOW + 1000), t = NOW + 1000 + after, s = R.advance(R.act(up, 0, R.swung({ p, v, n }, t), t), t + 1500);
    if (!s.ev.some(e => e.k === "hit")) continue;
    met++;
    assert.deepEqual(s.ev.map(e => e.k).filter(k => k !== "cord").slice(0, 4), ["toss", "hit", "table", "table"], JSON.stringify([p, v, n, after, s.ev]));
  }
  assert.ok(met > 60, `${met} met the ball`);
});

test("a swing across counts, drawing back doesn't, and a low ball is hit as the swing slows", () => {
  assert.ok(R.swingOf([0, 2]) === 2 && R.swingOf([0, -2]) === 2 && R.swingOf([3, 0]) === 3 && R.swingOf([-2, .5]) === 0);
  const path = Array.from({ length: 60 }, (_, i) => ({ t: 1000 + i * 8, x: -1.5, y: 0, z: .4 - i * .01 })), sw = new R.ServeSwing();
  const at = [1, 2, 2.5, 2.2, 1.2].map((r, i) => sw.see(path, 0, { t: 1040 + i * 16, at: [-1.7, 0, .3], v: [0, r, 0] }, .45)).map(Boolean);
  assert.deepEqual(at, [false, false, false, false, true]);
});

test("the serve made for a player is good with any help, from either side", () => {
  for (const help of ["lots", "some", "none"]) for (const seat of [0, 1]) {
    const g = fresh({ help }, [me, bo]);
    g.by = seat; g.score = [seat * 2, 0]; g.target = 21; g.ball = { ...g.ball, x: -R.dirOf(seat) * 1.55 };
    const up = R.advance(throws(g, seat, NOW + 1000), NOW + 1010), b = R.flight(up, seat).find(p => p.z < .29), s = R.advance(R.act(up, seat, R.served(seat, b), b.t), b.t + 1500);
    assert.deepEqual(s.ev.map(e => e.k).slice(0, 4), ["toss", "hit", "table", "table"], JSON.stringify([help, seat, s.ev]));
  }
  const g = fresh({}, [me, bo]);
  assert.ok(R.holding(R.advance(R.act(g, 0, R.served(0, { t: NOW + 1000, x: -1.5, y: 0, z: .2 }), NOW + 1000), NOW + 1200), 0), "not without a throw");
});

test("a server whose phone goes quiet, or who leaves, mid-throw loses nothing", () => {
  const g = R.advance(throws(fresh({}, [me, bo]), 0, NOW + 1000), NOW + 1300);
  const off = R.act(g, 0, { t: "wait" }, NOW + 1300);
  assert.deepEqual(R.advance(off, NOW + 9000).score, [0, 0]);
  const back = R.act(off, 0, { t: "ready" }, NOW + 9000);
  assert.ok(R.holding(back, 0) && !back.tossed);
  assert.equal(R.advance(R.removePlayer(g, 0, NOW + 1300), NOW + 2500).ev.find(e => e.k === "serve").seat, 0);
});

test("a lost shot is said to be too hard, too soft, too low or too high, and spin has a name", () => {
  const says = (why, v, k = "hit") => (R.faultOf({ ev: [{ k, seat: 0, at: 5, v }] }, { k: "point", seat: 1, why, at: 9 }) || { name: {} }).name.k;
  assert.equal(says("out", 12), "Out: hit too hard");
  assert.equal(says("out", 5), "Out: too high or too wide");
  assert.equal(says("net", 3), "Net: hit too softly");
  assert.equal(says("net", 9), "Net: aimed too low");
  assert.equal(says("missed", 9), undefined);
  assert.equal(says("out", 9, "toss"), undefined);
  assert.deepEqual([200, 0, -200, undefined].map(top => R.spinName({ top }).k), ["topspin", "hardly any spin", "backspin", "hardly any spin"]);
});

test("the serve changes every two points, and every point once both are one short of the target", () => {
  const order = Array.from({ length: 11 }, (_, n) => R.server({ target: 5, score: [Math.ceil(n / 2), Math.floor(n / 2)] }));
  assert.deepEqual(order, [0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0]);
});

// Seat 0's shot has bounced on the other side and is about to reach the floor.
const falling = (score, players = [me, bo]) => Object.assign(fresh({ target: 5 }, players), {
  score, by: 0, serve: false, up: 1, serveAt: NOW - 1000,
  ball: { x: R.dirOf(0) * 2.5, y: 0, z: -.6, vx: 0, vy: 0, vz: -2, wx: 0, wy: 0, wz: 0 },
});

test("one point clear at the target plays on; two wins", () => {
  let s = R.advance(falling([4, 4]), NOW + 500);
  assert.deepEqual([s.score, s.done], [[5, 4], false]);
  s = R.advance(falling([5, 4]), NOW + 500);
  assert.deepEqual([s.score, s.done, s.winner], [[6, 4], true, 0]);
  assert.ok(R.advance(falling([4, 3]), NOW + 500).done);
});

test("a phone that goes quiet in a rally: the point is played again from the same server", () => {
  const g = Object.assign(falling([1, 0]), { by: 1, up: 0, rally: 3, ball: { x: 0, y: 0, z: .4, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 } });
  const s = R.act(g, 1, { t: "wait" }, NOW + 20);
  assert.deepEqual([s.score, s.by, s.serve, s.ready], [[1, 0], 0, true, [true, false]]);
  assert.ok(R.waiting(s));
  assert.deepEqual(R.advance(s, NOW + 20000).score, [1, 0], "nobody scores meanwhile");
  assert.ok(R.holding(R.act(s, 1, { t: "ready" }, NOW + 20000), 0), "the server has the ball again");
});
