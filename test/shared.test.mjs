// The netcode of the hockey games (src/shared.js): hits decided by when they were made, not by who heard them first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Timeline } from "../src/shared.js";
import * as air from "../src/games/airhockey/rules.js";
import * as touch from "../src/games/touchhockey/rules.js";
import airhockey from "../src/games/airhockey/index.js";
import touchhockey from "../src/games/touchhockey/index.js";

const GAMES = [["air hockey", airhockey, air], ["touch hockey", touchhockey, touch]];
const players = [{ name: "Ana", color: "#000" }, { name: "Inês", color: "#111" }];
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const copy = x => JSON.parse(JSON.stringify(x));

function live(game, puck) {
  const g = game.newGame(copy(players), {}, 0);
  g.serveAt = -1; g.puck = { vx: 0, vy: 0, ...puck };
  return g;
}

for (const [name, game, R] of GAMES) {
  const { W, H, PR, MR, DT, net, home, keepIn, moveMallet } = R;
  const reach = PR + MR;
  // Both players on a puck in the middle, one from each side.
  const middle = live(game, { x: W / 2, y: H / 2 });
  const from = (seat, at, v = .3) => ({ t: "hit", at, x: W / 2, y: H / 2 + (seat ? -1 : 1) * reach, vx: 0, vy: seat ? v : -v });
  const enter = (g, ...hits) => hits.reduce((s, [seat, at, now = at]) => game.act(s, seat, from(seat, at), now) || s, g);

  test(`${name}: the order hits arrive in changes nothing`, () => {
    const hits = [[0, 20 * DT], [1, 21 * DT], [0, 90 * DT], [1, 90 * DT]].map(h => [...h, 1000]), one = enter(middle, ...hits);
    for (const order of [[3, 2, 1, 0], [1, 3, 0, 2], [2, 0, 3, 1]]) {
      const other = enter(middle, ...order.map(i => hits[i]));
      assert.deepEqual(other, one);
      assert.deepEqual(R.advance(other, 3000), R.advance(one, 3000));
    }
  });

  test(`${name}: the earlier of two near hits goes first, though heard last`, () => {
    const first = R.advance(enter(middle, [1, 50 * DT, 600], [0, 49 * DT, 600]), 49 * DT);
    assert.ok(first.puck.vy < 0, "side 0 was first");
    const other = R.advance(enter(middle, [0, 50 * DT, 600], [1, 49 * DT, 600]), 49 * DT);
    assert.ok(other.puck.vy > 0, "side 1 was first");
  });

  test(`${name}: hits in the very same step favour neither side`, () => {
    const ways = [50, 51].map(n => {
      const a = enter(middle, [0, n * DT], [1, n * DT]), b = enter(middle, [1, n * DT], [0, n * DT]);
      assert.deepEqual(a, b);
      return a.log[0].seat;
    });
    assert.deepEqual([...ways].sort(), [0, 1]);
  });

  test(`${name}: a hit heard twice counts once, and one too late, too early or broken not at all`, () => {
    const g = enter(middle, [0, 100 * DT]);
    assert.equal(game.act(g, 0, from(0, 100 * DT), 100 * DT), null);
    assert.equal(game.act(middle, 0, from(0, 1000), 60000), null);
    assert.equal(game.act(middle, 0, from(0, 60000), 1000), null);
    for (const bad of [{}, { at: NaN }, { x: "1" }, { vy: null }]) assert.equal(game.act(middle, 0, Object.keys(bad).length ? { ...from(0, 1000), ...bad } : { t: "hit" }, 1000), null);
    assert.deepEqual(net.acts({ h: [5, null, "x"] }), []);
    assert.deepEqual(net.acts({ h: "x" }).concat(net.acts(null), net.acts({})), []);
    const [a] = net.acts({ h: net.pack([net.hit(0, from(0, 96))]) });
    assert.deepEqual(net.hit(0, a), net.hit(0, from(0, 96)), "the live lane carries the same hit");
  });

  test(`${name}: a version without the log gets the same game`, () => {
    const g = enter(middle, [0, 40 * DT], [1, 200 * DT]), plain = net.plain(g);
    assert.equal(plain.log, undefined);
    assert.deepEqual(R.advance(plain, 4000), R.advance(g, 4000));
    assert.equal(net.plain(middle), middle);
    // And an older host's states, which have none, still take this device's hits.
    const line = new Timeline(net);
    line.rebase(copy(middle), 0); line.open(400, 400);
    assert.ok(line.hit(0, from(0, 400), 400));
    assert.ok(line.show(400, 0).puck.vy < 0);
  });

  test(`${name}: an own hit shows at once, however late the other player is drawn`, () => {
    const line = new Timeline(net);
    line.rebase(copy(middle), 0);
    for (let t = 0; t <= 1000; t += 16) { line.open(t, t); line.show(t, 200); }
    assert.ok(line.lag > 190);
    const at = net.snap(1016);
    line.open(at, 1016);
    assert.ok(line.hit(0, from(0, at), 1016));
    const s = line.show(1016, 200);
    assert.equal(s.t, at);
    assert.ok(s.puck.vy < 0);
  });

  test(`${name}: a hit the host never took in is dropped after a while`, () => {
    const line = new Timeline(net);
    line.rebase(copy(middle), 0); line.open(400, 400);
    line.hit(0, from(0, 400), 400);
    line.open(2400, 2400);
    assert.deepEqual([line.show(2400, 0).puck.x, line.shown.puck.y], [W / 2, H / 2]);
  });

  // A whole match between two devices, over a link that delays, shuffles and loses. Each plays what it sees.
  function match(seed, { delay, jitter, loss, rejoin }, ms = 40000) {
    const rnd = random(seed), queue = [], reliable = [0, 0];
    const post = (t, f) => queue.push({ t, f });
    let host = game.newGame(copy(players), { target: 10 }, 0), refused = 0;
    host.target = 1e9;
    const dev = [0, 1].map(side => ({ side, line: new Timeline(net, () => { dev[side].fixes++; }), m: { ...home(side), tx: home(side).x, ty: home(side).y }, last: 0, hit: -99, hits: 0, fixes: 0, taken: 0, goals: 0, heard: 0 }));
    const way = () => delay - jitter * Math.log(1 - rnd());
    // The reliable lane: in order, and a lost message holds up the next ones.
    const sure = (to, now, f) => { let at = now + way(); while (rnd() < loss) at += Math.max(120, delay * 3); reliable[to] = at = Math.max(at, reliable[to]); post(at, f); };
    const spread = now => { const g = copy(host); dev[0].line.rebase(g, now); sure(1, now, t => dev[1].line.rebase(copy(g), t)); };
    const take = (seat, a, now) => { const s = game.act(host, seat, a, now); if (s) { host = s; spread(now); } else if (!(host.log || []).some(h => net.same(h, net.hit(seat, a)))) refused++; };
    spread(0);
    for (let now = 4; now <= ms; now += 4) {
      for (;;) { const i = queue.reduce((b, q, i) => q.t <= now && (b < 0 || q.t < queue[b].t) ? i : b, -1); if (i < 0) break; queue.splice(i, 1)[0].f(now); }
      if (now % 100 === 0) { const s = game.tick(host, now); if (s) { host = s; spread(now); } }
      if (rejoin && now === 20000) { dev[1].line = new Timeline(net); const g = copy(host); dev[1].line.rebase(g, now); }
      for (const d of dev) {
        if (now % 16 !== d.side * 8 || !d.line.base) continue;
        const { side, line, m } = d, to = net.snap(now), other = dev[1 - side];
        line.open(d.last, now);
        d.last = to;
        const b = line.shown.puck, mineHalf = side === 0 ? b.y > H / 2 : b.y < H / 2, dir = side ? -1 : 1, T = now / 1000 + seed;
        const k = mineHalf ? keepIn(side, b.x + W * .06 * Math.sin(T * 5), (m.y - b.y) * dir > 0 ? b.y - dir * H * .02 : b.y + dir * H * .15) : home(side);
        m.tx += (k.x - m.tx) * .3; m.ty += (k.y - m.ty) * .3;
        while (line.present.t + DT <= to) {
          net.stepTo(line.present, line.present.t + DT);
          const s = line.present;
          if (!moveMallet(m, side, s.puck) || s.t <= s.serveAt || now - d.hit < 50) continue;
          const h = line.hit(side, { at: s.t, x: m.x, y: m.y, vx: m.vx, vy: m.vy }, now);
          if (!h) continue;
          d.hit = now; d.hits++;
          const { seat, ...a } = h;
          if (side === 0) take(0, { t: "hit", ...a }, now); else sure(0, now, t => take(1, { t: "hit", ...a }, t));
        }
        const h = net.pack(line.recent(side, now));
        if (rnd() >= loss) post(now + way(), t => {
          other.heard = Math.max(other.heard, now);
          for (const a of net.acts({ h })) { other.line.add(net.hit(side, a), t); if (side === 1) take(1, a, t); }
        });
        const goals = line.shown.score[0] + line.shown.score[1];
        line.show(now, mineHalf ? 0 : delay + 40, (was, is) => is.score[0] + is.score[1] === was.score[0] + was.score[1] || is.last.side === 1 - side || d.heard >= is.last.at || now - is.last.at > delay + 400);
        const after = line.shown.score[0] + line.shown.score[1];
        if (after < goals) d.taken++;
        d.goals = after;
      }
    }
    for (const q of queue.sort((a, b) => a.t - b.t)) q.f(Math.max(ms, q.t));
    const end = [host, ...dev.map(d => d.line.build(ms))].map(s => R.advance(s, ms + 2000));
    return { dev, end, refused, host };
  }

  for (const [label, link] of [["50 ms", { delay: 25, jitter: 3, loss: .01 }], ["100 ms", { delay: 50, jitter: 5, loss: .02 }], ["200 ms", { delay: 100, jitter: 10, loss: .02 }], ["200 ms, a tenth lost and a rejoin", { delay: 100, jitter: 20, loss: .1, rejoin: true }]]) {
    test(`${name}: both players end with the same score and puck at ${label}`, () => {
      let goals = 0, taken = 0, hits = [0, 0];
      for (let seed = 1; seed <= 3; seed++) {
        const { dev, end, refused } = match(seed, link);
        assert.deepEqual(end[1], end[0], `host's screen, seed ${seed}`);
        assert.deepEqual(end[2], end[0], `guest's screen, seed ${seed}`);
        assert.equal(refused, 0, "no hit is turned down");
        goals += end[0].score[0] + end[0].score[1];
        dev.forEach((d, i) => { taken += d.taken; hits[i] += d.hits; });
      }
      assert.ok(goals > 0 && Math.min(...hits) > 20, `a real match: ${goals} goals, ${hits} hits`);
      assert.ok(taken <= 1, `${taken} of ${goals} goals taken back`);
    });
  }
}
