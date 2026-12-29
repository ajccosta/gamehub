// Corroios' rules: every track can be run, runners hold and block each other, and all devices agree.
import test from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/corroios/index.js";
import { STRETCHES, T, ROWS, THICK, columns, deal, trackOf, colAt } from "../src/games/corroios/tracks.js";
import { W, H, way, along, fall, inside, outside } from "../src/games/corroios/run.js";
import { LEVELS } from "../src/games/corroios/ai.js";
import { SOUNDS, heard } from "../src/games/corroios/sounds.js";
import { frames } from "../src/games/noisy.js";
import { LOOKS, scene, icon } from "../src/games/corroios/art.js";
import pt from "../src/games/corroios/lang/pt-PT.js";
import { DT, LATE, EARLY, LINE, READY_MS, SETTINGS, net, seedOf, running, metres } from "../src/games/corroios/rules.js";

const NOW = 1766500000000;
const people = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: "#123456" }));
const robots = (n, level) => people(n).map(p => ({ ...p, ai: { level } }));
const sync = (g, now) => game.act(g, 0, { t: "sync" }, now) || g;
const FLOOR = { x: 0, y: (ROWS - THICK) * T - H, g: 1, on: true }, CEILING = { x: 0, y: THICK * T, g: -1, on: true };
// A track of given columns, plain after them.
const laid = cols => ({ cols: [...cols, ...Array.from({ length: 30 }, () => columns({ plan: "1 2/2" })[0])] });

// A runner's steps are as long as they are fast: from the slowest at the start to a boosted one at full pace.
const PACES = [4, 5, 8, 11, 15];
const ROOM = .9 * T;    // every flip works over at least this much ground
for (const hard of [1, 2, 3, 4]) test(`every stretch of difficulty ${hard} can be run cleanly, with room for each flip`, () => {
  for (const s of STRETCHES.filter(s => s.hard === hard)) for (const turned of [false, true]) {
    const cols = columns(s, turned), tr = laid(cols);
    for (const from of [FLOOR, CEILING]) for (const step of PACES) {
      const every = step * Math.ceil(8 / step);
      assert.ok(way(tr, from, cols.length * T, { step, every, ease: Math.ceil(ROOM / every) }), `${s.id}${turned ? " turned" : ""} from the ${from.g > 0 ? "floor" : "ceiling"} at ${step} a step`);
    }
  }
});

test("the stretches are well formed, begin and end plain, and nobody gets through by doing nothing", () => {
  assert.equal(new Set(STRETCHES.map(s => s.id)).size, STRETCHES.length);
  const plain = JSON.stringify(columns({ plan: "1 2/2" })[0]);
  for (const s of STRETCHES) {
    const cols = columns(s);
    assert.ok(cols.every(c => c.length === ROWS && c.every(v => v >= 0 && v <= 3)), s.id);
    for (const c of [cols[0], cols[1], cols[2], cols[3], cols.at(-1), cols.at(-2)]) assert.equal(JSON.stringify(c), plain, s.id);
    if (!/[v^]/.test(s.plan)) assert.ok([FLOOR, CEILING].some(p => { const w = way(laid(cols), p, cols.length * T); return w && w.length; }), `${s.id} asks for a flip`);
  }
});

test("a track follows from its seed, gets harder, and never deals a stretch twice running", () => {
  for (let seed = 1; seed < 40; seed++) {
    let was = null;
    for (let k = 0; k < 40; k++) {
      const d = deal(seed, k, was);
      assert.notEqual(d.s, was);
      if (k < 2) assert.equal(d.s.hard, 1);
      if (k > 20) assert.ok(d.s.hard >= 3);
      was = d.s;
    }
  }
  const all = tr => Array.from({ length: 300 }, (_, i) => colAt(tr, i));
  const first = JSON.stringify(all(trackOf(5)));
  for (let i = 100; i < 120; i++) trackOf(i);    // pushed out of the memo
  assert.equal(JSON.stringify(all(trackOf(5))), first);
  assert.notEqual(JSON.stringify(all(trackOf(6))), first);
});

test("a whole track can be run at speed, stretch after stretch", () => {
  for (let seed = 1; seed <= 4; seed++) {
    // As the computer would with perfect timing: always the middle of the ground a flip works from.
    const tr = trackOf(seed), p = { ...FLOOR, x: 0 };
    let flips = 0;
    while (p.x < 220 * T) {
      const w = p.on ? way(tr, p, p.x + 26 * T) : [];
      assert.ok(w, `seed ${seed} at ${p.x / T}`);
      if (w.length && p.x >= (w[0] + w[1]) / 2 - 10) { p.g = -p.g; p.on = false; flips++; }
      assert.equal(along(tr, p, 10), false, `a wall at ${p.x / T}`);
      fall(tr, p, 14.2);
      assert.ok(!outside(p));
    }
    assert.ok(flips > 8, `${flips} flips`);
  }
});

test("newGame lines runners up on the floor and the ceiling, and settings are numbers", () => {
  for (let n = 1; n <= 6; n++) {
    const g = game.newGame(people(n), {}, NOW);
    assert.equal(g.p.length, n);
    assert.equal(g.target, 3);
    assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
    for (const p of g.p) assert.ok(p.on && !inside(trackOf(seedOf(g)), p));
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(g.p[i].x - g.p[j].x) >= W || Math.abs(g.p[i].y - g.p[j].y) >= H);
  }
  for (const s of SETTINGS) for (const [v] of s.options(2)) assert.equal(typeof s.summary(v), "string");
  assert.equal(game.newGame(people(2), { wins: 0 }, NOW).target, 1);
});

// A game of one's own on a chosen track: runners as given, running now.
function on(plan, ps, extra = {}) {
  const g = game.newGame(people(ps.length), {}, NOW), tr = trackOf(seedOf(g));
  g.startAt = g.t - DT;
  tr.cols = plan ? laid([...Array.from({ length: 12 }, () => columns({ plan: "1 2/2" })[0]), ...columns({ plan })]).cols : Array.from({ length: 200 }, () => columns({ plan: "1 2/2" })[0]);
  ps.forEach((p, i) => Object.assign(g.p[i], { x: LINE, y: FLOOR.y, g: 1, on: true }, p));
  return Object.assign(g, extra);
}
const run = (g, ms) => net.advance(g, g.t + ms);

test("a flip works standing, at once; in the air it waits for a landing, but not for long", () => {
  const g = on(null, [{}, { x: 200 }]);
  let s = game.act(g, 0, { t: "hit", at: g.t + DT }, g.t + DT);
  s = run(s, DT);
  assert.equal(s.p[0].g, -1);
  assert.equal(s.p[0].on, false);
  s = run(s, 1500);
  assert.equal(s.p[0].y, CEILING.y);
  // How long the crossing takes.
  const cross = r => { let k = 0; for (let q = r; !q.p[0].on || !k; k++) q = run(q, DT); return k * DT; };
  const up = run(game.act(g, 0, { t: "hit", at: g.t + DT }, g.t + DT), DT), ms = cross(up);
  const soon = up.t + ms - 200, early = up.t + 40;
  assert.ok(ms > 600);
  assert.equal(run(game.act(up, 0, { t: "hit", at: soon }, soon), ms + 200).p[0].g, 1, "pressed just before landing");
  assert.equal(run(game.act(up, 0, { t: "hit", at: early }, early), ms + 200).p[0].g, -1, "pressed too early");
});

test("a wall holds a runner back until the drone has them; a hole drops them", () => {
  let g = on("60 2/6", [{ y: FLOOR.y }, { x: 280, y: CEILING.y, g: -1 }]);
  g = run(g, 5000);
  assert.equal(g.p[1].out, 0);
  assert.ok(g.p[0].out && !outside(g.p[0]));
  assert.deepEqual([g.end.winner, g.wins], [1, [0, 1]]);
  g = run(on("60 2/0", [{}, { x: 280, y: CEILING.y, g: -1 }]), 4000);
  assert.ok(g.p[0].out && outside(g.p[0]));
  assert.equal(g.end.winner, 1);
});

test("the one ahead blocks the one behind, who never pushes", () => {
  const g = on(null, [{ x: LINE }, { x: LINE - W - 4, fast: NOW + 5000 }]), alone = on(null, [{ x: LINE }, { x: 100 }]);
  const a = run(g, 400), b = run(alone, 400);
  assert.equal(a.p[0].x, b.p[0].x);
  assert.ok(Math.abs(a.p[0].x - W - a.p[1].x) < 1e-6);
});

test("runners stand on one another and can turn over from there; against each other they hold still", () => {
  let g = on(null, [{}, { y: FLOOR.y - 100, on: false }]);
  g = run(g, 600);
  assert.equal(g.p[1].y, FLOOR.y - H);
  assert.ok(g.p[1].on);
  const s = run(game.act(g, 1, { t: "hit", at: g.t + DT }, g.t + DT), 1200);
  assert.equal(s.p[1].y, CEILING.y);
  // One falling down and one falling up meet halfway, over a hole.
  g = run(on("40 0/0", [{ y: 200, g: 1, on: false }, { y: 200 + H, g: -1, on: false }]), 5000);
  assert.deepEqual(g.p.map(p => [p.on, !!p.out]), [[true, false], [true, false]]);
});

test("a boost strip quickens whoever runs over it, on its side only", () => {
  const far = (plan, p) => run(on(plan, [p, { x: 100, y: CEILING.y, g: -1 }]), 2400).p[0].x;
  assert.ok(far("3 2/2 v", {}) > far("3 2/2", {}) + 40);
  assert.equal(far("3 2/2 ^", {}), far("3 2/2", {}));
});

test("the simulation is the same however it's cut up, whoever plays", () => {
  const g = game.newGame(robots(5, "medium"), { wins: 1 }, NOW), end = NOW + 40000;
  const once = net.advance(g, end);
  let bits = g;
  for (let t = NOW; t <= end; t += 330) bits = net.advance(bits, Math.min(t, end));
  assert.deepEqual(net.advance(bits, end), once);
});

test("who fell first doesn't depend on the order in which flips arrive", () => {
  const g = game.newGame(people(4), {}, NOW), t0 = g.startAt;
  const flips = [];
  for (let k = 0; k < 9; k++) flips.push([k % 4, t0 + 200 + k * 260]);
  const play = order => net.advance(order.reduce((s, [seat, at]) => game.act(s, seat, { t: "hit", at }, at) || assert.fail("refused"), g), t0 + 20000);
  const a = play(flips), b = play([...flips].reverse());
  assert.deepEqual(a, b);
});

test("flips from too long ago, too far ahead or twice are refused", () => {
  const g = net.advance(game.newGame(people(2), {}, NOW), NOW + READY_MS + 100), now = g.t + 1500;
  assert.equal(game.act(g, 0, { t: "hit", at: now - LATE - DT }, now), null);
  assert.equal(game.act(g, 0, { t: "hit", at: now + EARLY + DT }, now), null);
  assert.equal(game.act(g, 0, { t: "hit" }, now), null);
  const s = game.act(g, 0, { t: "hit", at: now }, now);
  assert.equal(game.act(s, 0, { t: "hit", at: now }, now), null);
  assert.equal(game.act(g, 7, { t: "hit", at: now }, now), null);
});

test("the host's folding keeps every flip that can still arrive", () => {
  let g = game.newGame(people(2), {}, NOW), told = 0;
  for (let now = NOW; now < NOW + 9000; now += 250) {
    const s = game.tick(g, now);
    if (s) { g = s; told++; assert.ok(g.t <= now - LATE); }
  }
  assert.ok(told >= 4 && told < 12);
});

test("rounds go on until somebody has enough, with a new track each time", () => {
  let g = game.newGame(robots(3, "easy"), { wins: 1 }, NOW), seeds = new Set(), now = NOW;
  while (!g.done && now < NOW + 1500000) { seeds.add(seedOf(g)); now += 1000; g = sync(g, now); }
  assert.ok(g.done);
  assert.equal(Math.max(...g.wins), 2);
  assert.ok(seeds.size >= 2);
  assert.equal(g.wins.reduce((a, b) => a + b), g.round);
  assert.deepEqual(game.result(g).winners, g.winners);
  assert.equal(game.tick(g, now + 9000), null);
});

test("alone, it's how far you get", () => {
  let g = game.newGame(people(1), {}, NOW);
  g = net.advance(g, NOW + 60000);
  assert.ok(g.done && metres(g.p[0]) > 3);
  assert.deepEqual(game.result(g).winners, []);
  assert.match(game.result(g).title, new RegExp(`${metres(g.p[0])}`));
});

test("whoever leaves is out for good, and the last one there wins", () => {
  let g = net.advance(game.newGame(people(3), {}, NOW), NOW + READY_MS + 200);
  g = game.removePlayer(g, 1, g.t + 20);
  assert.ok(g.players[1].out && !g.done);
  assert.deepEqual(running(g), [0, 2]);
  assert.equal(game.act(g, 1, { t: "hit", at: g.t + 40 }, g.t + 40), null);
  const later = net.advance(g, g.t + 60000);
  assert.ok(later.round > 1 || later.done);
  assert.ok(later.done || later.p[1].out);
  g = game.removePlayer(g, 0, g.t + 40);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [2]);
  assert.ok(game.removePlayer(game.newGame(people(1), {}, NOW), 0, NOW + 100).done);
});

test("a better computer runs further", () => {
  const mean = level => { let sum = 0; for (let k = 0; k < 12; k++) { const g = net.advance(game.newGame(robots(1, level), {}, NOW + k * 1237), NOW + k * 1237 + 150000); sum += metres(g.p[0]); } return sum / 12; };
  const far = LEVELS.map(l => mean(l.id));
  assert.ok(far[0] > 60 && far[1] > far[0] && far[2] > far[1] && far[3] > far[2], far.join(" "));
});

test("a round is heard: the count, the start, flips, boosts and landings, each runner out once, the winner", () => {
  let s = game.newGame(robots(3, "easy"), {}, NOW);
  const n = {}, id = make => Object.keys(SOUNDS).find(k => SOUNDS[k].make === make);
  const ears = frames(SOUNDS, heard, { gap: 0, clock: () => s.t, out: make => { const k = id(make); n[k] = (n[k] || 0) + 1; } });
  for (let i = 0; i < 60000 && !s.end; i++) { s = net.advance(s, s.t + DT); ears.hear({}, s); ears.hear({}, s); }
  assert.ok(s.end);
  assert.deepEqual([n.count, n.go, n.out, n.won], [2, 1, s.p.filter(p => p.out).length, 1]);   // the first frame is silent
  for (const k of ["flip", "land", "boost"]) assert.ok(n[k] > 0, k);
});

test("every look has every picture, and only its own", () => {
  const { classic } = LOOKS, blank = Array(ROWS).fill(0), first = Object.values(LOOKS)[0];
  const shown = L => [L.sky, L.stars, L.far, L.near, L.streaks, L.drone, scene(L, "x"), ...["a", "b", "air", undefined].map(l => L.runner("#123456", l)),
    ...[1, 2, 3].map(k => L.column(blank.with(5, k), 0))];
  for (const [id, L] of Object.entries(LOOKS)) {
    assert.deepEqual(Object.keys(L).sort(), Object.keys(classic).sort(), id);
    assert.ok(pt[L.name.k], `${id} has no Portuguese name`);
    for (const s of shown(L)) assert.doesNotMatch(s, /undefined|NaN/, id);
    // The three steps differ, the player's colour shows, and so does each kind of tile.
    assert.equal(new Set(["a", "b", "air"].map(l => L.runner("#123456", l))).size, 3);
    for (const l of ["a", "b", "air"]) assert.ok(L.runner("#123456").includes(`class="cr-${l}"`) && L.runner("#123456", l).includes("#123456"));
    assert.equal(new Set([0, 1, 2, 3].map(k => L.column(blank.with(5, k), 0))).size, 4);
  }
  assert.equal(icon, scene(first, "cr-icon"));    // the card shows what the game will
});

test("the last two out in the same moment: whoever got further wins the round", () => {
  for (const far of [0, 1]) {
    const gone = { y: FLOOR.y + 5000, on: false }, g = on(null, [0, 1].map(i => ({ ...gone, x: i === far ? 280 : 200 })));
    const s = run(g, DT);
    assert.deepEqual(running(s), []);
    assert.equal(s.end.winner, far);
    assert.deepEqual(s.wins, [0, 1].map(i => i === far ? 1 : 0));
  }
});

test("nobody turns over during the count", () => {
  const g = game.newGame(people(2), {}, NOW), at = NOW + 10 * DT;
  const s = net.advance(game.act(g, 0, { t: "hit", at }, at) || g, g.startAt + 5 * DT);
  assert.ok(s.p[0].x > g.p[0].x, "running by now");
  assert.deepEqual(s.p.map(p => p.g), g.p.map(p => p.g));
});

test("handing over to the computer happens once, and then one's own flips don't count", () => {
  const g = on(null, [{}, { x: 280 }]), s = game.act(g, 0, { t: "robot" }, g.t + DT);
  assert.ok(s.robot[0] && !s.robot[1]);
  assert.equal(game.act(s, 0, { t: "robot" }, s.t + DT), null);
  assert.equal(game.act(s, 0, { t: "hit", at: s.t + DT }, s.t + DT), null);
  assert.ok(game.act(s, 1, { t: "hit", at: s.t + DT }, s.t + DT));
});
