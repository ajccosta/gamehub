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
  const out = [0, 2, 3.5, 5].map(v => play(served(0), { v: [v, 0, .3], until: s => s.tally[0].hit || s.dead }).ev.findLast(e => e.k === "hit").v);
  assert.ok(out[0] > 2 && out.every((v, i) => !i || v > out[i - 1] + .1), out.join(" "));
});

test("without help the angle decides: a flat face goes in, one that looks at the sky goes long", () => {
  const ball = { x: -1.5, y: 0, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, rubber = RUBBERS[1];
  const from = up => landing(R.returned(ball, 0, { v: [1.5, 0, 1.2], n: [Math.sqrt(1 - up * up), 0, up] }, rubber, NONE));
  const good = from(.12);
  assert.ok(good.x > 0 && good.x < TABLE.L / 2 && good.net > TABLE.NET, JSON.stringify(good));
  assert.ok(from(.6).x > TABLE.L / 2, JSON.stringify(from(.6)));
  assert.ok(landing(R.returned(ball, 0, { v: [1.5, 0, 1.2], n: [.92, .38, .1] }, rubber, NONE)).y > .3, "turned right, it goes right");
});

test("with lots of help even the hardest swing leaves the other player time to answer", () => {
  for (const v of [3, 6, 10, 16]) {
    const b = R.returned({ x: -1.4, y: .1, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, 0, { v: [v, 0, v * .4], n: [.97, 0, -.2] }, RUBBERS.find(r => r.def), R.HELPS.find(h => h.def));
    let ms = 0, up = false;
    while (ms < 2000 && !(up && b.vz <= 0)) { ms += R.DT; if (move(b, R.DT / 1000) === "table") { assert.ok(b.x > 0 && !up); up = true; } }
    assert.ok(up && ms > 600 && ms < 1300, `${v} m/s: ${ms} ms`);
  }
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
