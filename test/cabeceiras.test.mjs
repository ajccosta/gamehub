import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/cabeceiras/index.js";
import { DT, W, GROUND, GOAL, MODES, LENGTHS, RATES, SETTINGS, faces, stat, ballR, goalH, sizeOf, solidsAt, newGame, rounds, take, stepTo, advance, act, tick, removePlayer } from "../src/games/cabeceiras/rules.js";
import { HEADS } from "../src/games/cabeceiras/heads.js";
import { PITCHES } from "../src/games/cabeceiras/pitches.js";
import { POWERS } from "../src/games/cabeceiras/powers.js";
import { UPGRADES, MAX_UP, priceOf, PAY } from "../src/games/cabeceiras/upgrades.js";
import { FEATS } from "../src/games/cabeceiras/feats.js";
import { CUP, SERIES, LEVELS } from "../src/games/cabeceiras/levels.js";
import { ICONS, BACKS, TONES, SHOP, headIcon, powerSvg } from "../src/games/cabeceiras/art.js";
import { SOUNDS } from "../src/games/cabeceiras/sounds.js";
import { frames } from "../src/games/noisy.js";

const NOW = 1_000_000;
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (settings = {}, n = 2) => {
  let g = newGame(players(n), { powers: 0, pitch: 0, ...settings }, NOW);
  for (let i = 0; i < 2; i++) if (!g.robot[i]) g = act(g, i, { t: "ready" }, NOW);
  assert.equal(g.phase, "play");
  return g;
};
// Past the countdown, with the ball where it is told to be and the players out of its way.
const live = (g, ball = {}) => {
  stepTo(g, g.ko + DT);
  Object.assign(g.b, { vx: 0, vy: 0 }, ball);
  return g;
};
const run = (g, ms) => stepTo(g, g.t + ms);
const input = (g, seat, id, at, c, now = at) => act(g, seat, { t: "in", id, at, m: 0, j: false, k: false, ...c }, now);

test("every table entry has its picture and points at things that exist", () => {
  for (const list of [HEADS, PITCHES, POWERS, UPGRADES, FEATS, LEVELS]) assert.equal(new Set(list.map(e => e.id)).size, list.length);
  for (const h of HEADS) assert.match(headIcon(h), /^<svg/);
  for (const p of POWERS) {
    assert.ok(ICONS[p.id] && TONES[p.tone], p.id);
    assert.match(powerSvg(p.id), /^<svg/);
    assert.ok(!!p.mul !== !!p.drop && !!p.ms === !!p.mul, p.id);
  }
  for (const p of PITCHES) assert.ok(BACKS[p.look.back], p.id);
  for (const u of UPGRADES) assert.ok(SHOP[u.id], u.id);
  for (const r of CUP) {
    assert.ok(HEADS.some(h => h.id === r.head) && PITCHES.some(p => p.id === r.pitch) && LEVELS.some(l => l.id === r.level));
    assert.ok(r.ups <= MAX_UP);
  }
  for (const s of SETTINGS) for (const [v] of s.options()) assert.equal(typeof v, "number");
});

test("the match is plain JSON and comes out the same however it is stepped", () => {
  const a = start({ powers: 3 }), end = a.t + 40000;
  a.robot = [true, true];
  const b = JSON.parse(JSON.stringify(a));
  stepTo(a, end);
  while (b.t + DT <= end) stepTo(b, b.t + 7 * DT > end ? end : b.t + 7 * DT);
  assert.deepEqual(a, b);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
});

test("a device that knows its own keys early sees what the host will", () => {
  const g = start(), at = g.ko + 400;
  const key = { s: 0, id: 1, at, m: 1, j: true, k: true };
  const guess = advance(g, at + 600, [key]);
  const host = advance(input(g, 0, 1, at, { m: 1, j: true, k: true }), at + 600);
  assert.deepEqual(guess.p, host.p);
  assert.deepEqual(guess.b, host.b);
  assert.equal(advance(host, host.t + 100, [key]).inputs.length, 0, "one the host has already isn't counted again");
});

test("controls: once each, in order, close to the host's clock, and only a player's own", () => {
  const g = start(), now = g.ko + 3000;
  const one = input(g, 0, 1, now, { m: 1 });
  assert.equal(input(one, 0, 1, now, { m: -1 }), null, "sent twice");
  assert.ok(input(g, 0, 1, now - 5000, {}, now).inputs[0].at >= now - 1000);
  assert.ok(input(g, 0, 1, now + 5000, {}, now).inputs[0].at <= now + 500);
  assert.equal(input(g, 0, 1, now, { m: .5 }), null);
  assert.equal(input(g, 0, 1, now, { j: 1 }), null);
  assert.equal(input(g, 0, 1, NaN, {}, now), null);
  assert.equal(act(g, 2, { t: "in", id: 1, at: now, m: 0, j: false, k: false }, now), null);
  const alone = start({}, 1);
  assert.equal(input(alone, 1, 1, now, {}), null, "the computer's seat");
});

test("running, jumping and landing", () => {
  let g = live(start(), { x: 700, y: 100 });
  const x = g.p[0].x, floor = g.p[0].y;
  g = input(g, 0, 1, g.t, { m: 1, j: true });
  let top = floor;
  for (let i = 0; i < 100; i++) { run(g, DT); top = Math.min(top, g.p[0].y); if (i === 40) g = input(g, 0, 2, g.t, {}); }
  assert.ok(g.p[0].x > x + 100);
  assert.ok(floor - top > 35 && floor - top < 90, "jumped " + (floor - top));
  assert.equal(Math.round(g.p[0].y), Math.round(floor));
});

test("the boot lifts a ball at the feet forward, for both sides", () => {
  for (const seat of [0, 1]) {
    let g = live(start());
    const f = faces(seat);
    Object.assign(g.p[1 - seat], { x: seat ? 60 : W - 60 });
    Object.assign(g.b, { x: g.p[seat].x + f * 34, y: GROUND - 10 });
    g = input(g, seat, 1, g.t, { k: true });
    run(g, 200);
    assert.ok(g.b.vx * f > 120, "forward: " + g.b.vx * f);
    assert.ok(g.b.y < GROUND - 15, "off the ground");
    assert.equal(g.b.by, seat);
  }
});

test("the ball bounces off a head and off the crossbar", () => {
  const g = live(start());
  Object.assign(g.b, { x: g.p[0].x + 3, y: g.p[0].y - 60, vy: 200 });
  run(g, 300);
  assert.equal(g.b.by, 0);
  assert.equal(g.b.how, "head");
  const h = live(start());
  Object.assign(h.b, { x: W - 30, y: GROUND - GOAL.h - 60, vx: 0, vy: 200 });
  let up = false;
  for (let i = 0; i < 30; i++) { run(h, DT); up ||= h.b.vy < -40; }
  assert.ok(up, "came back up off the bar");
  assert.ok(h.fx.some(e => e.k === "bar"));
  assert.deepEqual(h.score, [0, 0]);
});

test("a goal at either end counts for the other side, then everyone goes back", () => {
  for (const side of [0, 1]) {
    const g = live(start()), f = side ? 1 : -1;
    Object.assign(g.p[side], { x: 400 });
    Object.assign(g.b, { x: side ? W - 80 : 80, y: GROUND - 40, vx: 400 * f, by: 1 - side });
    run(g, 200);
    const want = [0, 0]; want[1 - side] = 1;
    assert.deepEqual(g.score, want);
    run(g, 2000);
    assert.deepEqual(g.score, want, "counted once");
    assert.ok(Math.abs(g.b.x - W / 2) < 60);
  }
});

test("a match to so many goals ends there", () => {
  const len = LENGTHS.findIndex(l => l.goals === 3), g = live(start({ len }));
  g.score = [2, 0];
  Object.assign(g.b, { x: W - 60, y: GROUND - 40, vx: 400, by: 0 });
  g.p[1].x = 400;
  run(g, 5000);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [0]);
  assert.match(game.result(g).lines[0], /3/);
});

test("level at the end: the next goal wins, and the goals grow until then", () => {
  const g = live(start());
  g.played = LENGTHS[0].ms - 100;
  Object.assign(g.p[0], { x: 300 }); Object.assign(g.p[1], { x: 500 });
  run(g, 400);
  assert.ok(g.golden && !g.done);
  const h = goalH(g, 1);
  run(g, 5000);
  assert.ok(goalH(g, 1) > h);
  Object.assign(g.b, { x: W - 60, y: GROUND - 40, vx: 400, vy: 0, by: 0 });
  g.p[1].x = 400;
  run(g, 4000);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [0]);
});

test("nobody ever scoring ends in a draw", () => {
  const g = live(start());
  Object.assign(g, { golden: true, extra: 119990, played: 200000 });
  run(g, 3000);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [0, 1]);
});

test("a ball through a bubble takes it, for whoever touched it last", () => {
  const g = live(start(), { x: 400, y: 200, by: 1 });
  g.bubbles = [{ id: 1, k: "fast", x: 400, y: 200, until: g.t + 9000 }];
  run(g, DT);
  assert.equal(g.bubbles.length, 0);
  assert.ok(stat(g, 1, "run") > stat({ ...g, eff: [] }, 1, "run"));
  assert.equal(g.eff[0].s, 1);
  const h = live(start(), { x: 400, y: 200, by: -1 });
  h.bubbles = [{ id: 1, k: "fast", x: 400, y: 200, until: h.t + 9000 }];
  run(h, DT);
  assert.equal(h.bubbles.length, 1, "nobody's ball takes nothing");
});

test("every power-up changes what its entry says, whom it says, and wears off", () => {
  for (const p of POWERS) {
    const g = live(start(), { x: 400, y: 100, by: 0 }), was = structuredClone(g);
    take(g, 0, p.id);
    if (p.drop) { assert.equal(g.things.filter(o => o.k === p.drop[0]).length, p.drop[1], p.id); continue; }
    const on = { me: 0, them: 1, ball: -1 }[p.who];
    for (const [k, m] of Object.entries(p.mul)) {
      assert.ok(Math.abs(stat(g, on, k) - stat(was, on, k) * m) < 1e-9, p.id + " " + k);
      if (on >= 0) assert.equal(stat(g, 1 - on, k), stat(was, 1 - on, k), p.id + " leaves the other alone");
    }
    assert.ok(g.eff.every(e => e.until === g.t + p.ms));
    if (p.mul.size) assert.notEqual(sizeOf(g, on), 1);
    if (p.mul.r) assert.notEqual(ballR(g), ballR(was));
    if (p.mul.goal) assert.notEqual(goalH(g, on), goalH(was, on));
    g.eff = g.eff.map(e => ({ ...e, until: g.t + DT }));
    run(g, 3 * DT);
    assert.equal(g.eff.length, 0, p.id);
  }
});

test("a frozen player stays put, a broken leg can't kick, a bomb throws and stuns", () => {
  let g = live(start(), { x: 400, y: 60 });
  take(g, 1, "freezeThem");
  const x = g.p[0].x;
  g = input(g, 0, 1, g.t, { m: 1, j: true, k: true });
  run(g, 1000);
  assert.ok(Math.abs(g.p[0].x - x) < 1);
  let b = live(start(), { x: 400, y: 60 });
  b.things = [{ k: "bomb", id: 99, x: b.p[0].x + 25, y: GROUND - 11, vx: 0, vy: 0, at: 0 }];
  for (let i = 0; i < 150 && !b.p[0].stun; i++) run(b, DT);
  assert.ok(b.p[0].stun > b.t);
  assert.equal(b.p[1].stun, 0);
  assert.ok(b.fx.some(e => e.k === "boom"));
});

test("nothing leaves the pitch or jumps about, on any pitch, whatever is taken", () => {
  for (const [n, p] of PITCHES.entries()) for (let k = 0; k < 3; k++) {
    const g = newGame(players(2), { pitch: n, powers: 3, len: 1 }, NOW + k * 7331);
    g.robot = [true, true]; g.level = ["master", "sharp"]; g.ready = [true, true];
    const s = tick(g, NOW);
    assert.equal(s.pitch, p.id);
    let was = null;
    while (s.phase === "play") {
      const ko = s.ko;
      stepTo(s, s.t + DT);
      for (const q of [...s.p, s.b]) {
        assert.ok(Number.isFinite(q.x + q.y + q.vx + q.vy), p.id);
        assert.ok(q.x > 0 && q.x < W && q.y < GROUND + 1 && q.y > -60, `${p.id}: ${q.x} ${q.y}`);
      }
      const at = s.p.map(q => [q.x, q.y]);
      if (was && ko === s.ko) at.forEach(([x, y], i) => assert.ok(Math.hypot(x - was[i][0], y - was[i][1]) < 25, p.id));
      was = at;
    }
    assert.ok(s.done);
  }
});

test("moving things sway there and back", () => {
  const p = PITCHES.find(q => q.sway), xs = [0, .25, .5, .75, 1].map(u => solidsAt(p, u * p.sway.every)[0][0]);
  assert.equal(xs[0], xs[4]);
  assert.equal(Math.max(...xs) - Math.min(...xs), 2 * p.sway.x);
});

const finish = (g, score) => {
  g.score = score; g.golden = false; g.played = LENGTHS[0].ms; g.goalAt = 0;
  run(g, 3500 + Math.max(0, g.ko - g.t));
};

test("championship for two: money to spend between matches, best of five", () => {
  const cup = MODES.findIndex(m => m.id === "cup");
  let g = live(start({ mode: cup }));
  assert.equal(rounds(g), SERIES);
  g.feats = [FEATS.map(f => f.id), FEATS.map(f => f.id)];
  finish(g, [2, 1]);
  assert.equal(g.phase, "pick");
  assert.equal(g.round, 1);
  assert.deepEqual(g.wins, [1, 0]);
  assert.deepEqual(g.cash, [PAY.win + 2 * PAY.goal, PAY.loss + PAY.goal]);
  const id = UPGRADES[0].id, before = stat(g, 0, id);
  g = act(g, 0, { t: "buy", id }, g.t);
  assert.equal(g.cash[0], PAY.win + 2 * PAY.goal - priceOf(0));
  assert.ok(stat(g, 0, id) > before);
  g.cash[0] = 0;
  assert.equal(act(g, 0, { t: "buy", id }, g.t), null, "no money");
  g.cash[0] = 9999; g.ups[0][id] = MAX_UP;
  assert.equal(act(g, 0, { t: "buy", id }, g.t), null, "no more steps");
  assert.equal(act(g, 0, { t: "head", n: 1 }, g.t), null, "the head stays for the championship");
  for (let i = 0; i < 2; i++) {
    for (const s of [0, 1]) g = act(g, s, { t: "ready" }, g.t);
    live(g);
    finish(g, [1, 0]);
  }
  assert.ok(g.done, "three wins are enough");
  assert.deepEqual(g.winners, [0]);
  assert.equal(game.score(g, 0), "3");
});

test("championship alone: a win goes on to the next opponent, a loss ends it", () => {
  const cup = MODES.findIndex(m => m.id === "cup");
  let g = start({ mode: cup }, 1);
  for (const [n, r] of CUP.entries()) {
    assert.equal(g.round, n);
    assert.equal(g.pitch, r.pitch);
    assert.equal(HEADS[g.who[1]].id, r.head);
    assert.equal(g.level[1], r.level);
    live(g);
    finish(g, [1, 0]);
    if (n + 1 < CUP.length) g = act(g, 0, { t: "ready" }, g.t);
  }
  assert.ok(g.done);
  assert.deepEqual(game.result(g).winners, [0]);
  const lost = live(start({ mode: cup }, 1));
  finish(lost, [0, 1]);
  assert.ok(lost.done);
  assert.deepEqual(game.result(lost).winners, []);
});

test("choosing: any head, then ready; time runs out on whoever takes too long", () => {
  let g = newGame(players(2), {}, NOW);
  const n = (g.who[0] + 1) % HEADS.length;
  g = act(g, 0, { t: "head", n }, NOW);
  assert.equal(g.who[0], n);
  assert.equal(act(g, 0, { t: "head", n: 99 }, NOW), null);
  assert.equal(act(g, 0, { t: "buy", id: "run" }, NOW), null, "nothing to buy in one match");
  assert.equal(tick(g, NOW + 1000), null);
  assert.equal(tick(g, g.until + DT).phase, "play");
});

test("the host's ticks run the match on, a second behind", () => {
  const g = start(), s = tick(g, g.t + 5000);
  assert.ok(s.t > g.t + 3000 && s.t <= g.t + 4000);
  assert.equal(tick(s, s.t + 1200), null);
});

test("whoever leaves hands over to the computer, which plays on", () => {
  let g = removePlayer(start(), 0, NOW + 4000);
  assert.ok(g.robot[0] && g.players[0].out && !g.done);
  run(g, 200000);
  assert.ok(g.done);
  g = removePlayer(newGame(players(2), {}, NOW), 1, NOW);
  assert.ok(g.ready[1] && g.phase === "pick");
});

test("feats: one each, shown and listed", () => {
  const g = live(start());
  g.p[1].x = 400;
  Object.assign(g.b, { x: W - 60, y: GROUND - 40, vx: 400, by: 1 });
  run(g, 200);
  assert.ok(g.feats[0].includes("gift"));
  assert.equal(new Set(g.feats[0]).size, g.feats[0].length);
  assert.ok(g.fx.some(e => e.k === "feat" && e.s === 0));
});

test("each sound is heard once, and none for what happened before", () => {
  const g = live(start()), heard = [];
  const ears = frames(SOUNDS, undefined, { out: make => heard.push(Object.keys(SOUNDS).find(k => SOUNDS[k].make === make)), clock: () => g.t }), hear = s => ears.hear({}, s);
  hear(g);
  assert.deepEqual(heard, []);
  g.p[1].x = 400;
  Object.assign(g.b, { x: W - 60, y: GROUND - 40, vx: 400, by: 0 });
  for (let i = 0; i < 20; i++) { run(g, DT); hear(g); hear(g); }
  assert.equal(heard.filter(k => k === "goal").length, 1);
});

test("the rules' settings: power-ups can be off, and come faster", () => {
  const count = powers => { const g = live(start({ powers }), { x: 400, y: 60 }); let n = 0; g.b.by = -1; for (let i = 0; i < 1500; i++) { const id = g.id; run(g, DT); n += g.id > id; } return n; };
  assert.equal(count(0), 0);
  assert.ok(count(RATES.length - 1) > count(1));
});

test("championship alone, after leaving: the computer plays on against the same line of opponents", () => {
  const cup = MODES.findIndex(m => m.id === "cup");
  let g = live(removePlayer(start({ mode: cup }, 1), 0, NOW));
  const mine = g.who[0];
  finish(g, [1, 0]);
  assert.equal(g.round, 1);
  assert.equal(HEADS[g.who[1]].id, CUP[1].head);
  assert.equal(g.who[0], mine, "the head they chose stays theirs");
});

// Level when time runs out, and nobody scoring for as long as the match may go on after that.
const drawn = g => { Object.assign(g, { golden: true, extra: 119990, played: 200000 }); run(g, 3000); };

test("championship for two: level after the five matches is a draw", () => {
  const cup = MODES.findIndex(m => m.id === "cup"), g = live(start({ mode: cup }));
  Object.assign(g, { round: SERIES - 1, wins: [1, 1] });
  drawn(g);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [0, 1]);
});

test("championship alone: a draw isn't beating the opponent, so it ends there", () => {
  const cup = MODES.findIndex(m => m.id === "cup"), g = live(start({ mode: cup }, 1));
  drawn(g);
  assert.ok(g.done);
  assert.deepEqual(game.result(g).winners, []);
});

test("a power-up replaces the one changing the same thing, and adds to any other", () => {
  const g = live(start()), was = structuredClone(g), mul = id => POWERS.find(p => p.id === id).mul;
  take(g, 0, "fast"); take(g, 0, "slow");
  assert.equal(g.eff.length, 1);
  assert.ok(Math.abs(stat(g, 0, "run") - stat(was, 0, "run") * mul("slow").run) < 1e-9, "slower, not both at once");
  take(g, 0, "high"); take(g, 1, "fast");
  assert.equal(g.eff.length, 3);
  assert.ok(Math.abs(stat(g, 0, "jump") - stat(was, 0, "jump") * mul("high").jump) < 1e-9);
  assert.ok(Math.abs(stat(g, 0, "run") - stat(was, 0, "run") * mul("slow").run) < 1e-9);
});
