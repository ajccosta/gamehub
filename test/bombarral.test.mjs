import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/bombarral/index.js";
import { MAPS } from "../src/games/bombarral/maps.js";
import { PICS } from "../src/games/bombarral/art.js";
import {
  DT, CELL, GW, GH, FUSE_MS, FLAME_MS, START_MS, OVER_MS, FREE, STONE, SOFT, BREAKING, POWERS, POWER_KEYS, BASE, SPAWNS, LEVELS, SPIRAL,
  centre, cellOf, blast, fallAt, speedOf, advance, stepTo,
} from "../src/games/bombarral/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const cell = (x, y) => y * GW + x;
const input = (at, id, d, b = false, e = -1) => ({ t: "in", at, id, d, e, b });
// A round under way with no blocks to break and nobody walking, players at the given cells.
function arena(places, settings = {}) {
  const g = stepTo(game.newGame(players(places.length), { rounds: 1, ...settings }, 0), START_MS);
  g.cells = g.cells.map(v => v === SOFT ? FREE : v);
  g.hidden = {};
  places.forEach(([x, y], i) => Object.assign(g.p[i], { x: centre(x), y: centre(y) }));
  return g;
}
const bombIn = (x, y, o, r, at) => ({ x: centre(x), y: centre(y), to: cell(x, y), d: -1, o, r, at });
const run = (g, ms) => stepTo(g, g.t + ms);

test("a new game: pillars on odd cells, blocks elsewhere, room at every start", () => {
  for (let map = 0; map < MAPS.length; map++) {
    const g = game.newGame(players(SPAWNS.length), { map }, 12345 + map);
    assert.equal(g.map, MAPS[map].id);
    assert.equal(g.cells.length, GW * GH);
    g.cells.forEach((v, c) => assert.equal(v === STONE, c % GW % 2 === 1 && Math.floor(c / GW) % 2 === 1));
    assert.ok(g.cells.includes(SOFT));
    for (const c of Object.keys(g.hidden)) assert.equal(g.cells[c], SOFT);
    for (const p of g.p) {
      const c = cellOf(p), x = c % GW;
      assert.equal(g.cells[c], FREE);
      assert.ok([x > 0 && c - 1, x < GW - 1 && c + 1].some(n => n !== false && g.cells[n] === FREE), "a way to step aside");
      assert.ok([c - GW, c + GW].some(n => g.cells[n] === FREE), "and one to turn");
    }
    assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
  }
  // The lobby stores every setting as a number.
  for (const d of game.settings) for (const [v] of d.options(2)) assert.equal(typeof v, "number", d.key);
  const one = game.newGame(players(1), {}, 0);
  assert.equal(one.players.length, 2);
  assert.deepEqual(one.robot, [false, true]);
});

test("every power-up and arena block has a picture", () => {
  for (const k of [...POWER_KEYS, ...MAPS.map(m => m.crate), "stone", "pear"]) assert.ok(PICS[k], k);
});

test("the same inputs give the same match, however it's folded", () => {
  const start = () => game.newGame([...players(2), { name: "C", ai: { level: "hard" } }], { secs: 60 }, 777);
  let a = start(), b = start();
  const moves = [input(2100, 1, 0), input(2600, 2, 1, true), input(3400, 3, 2, false, 3), input(4000, 4, -1)];
  for (const m of moves) { a = game.act(a, 0, m, m.at); }
  for (const m of [moves[2], moves[0]]) assert.equal(game.act(a, 0, m, m.at), null, "an input counts once and in order");
  a = advance(a, 20000);
  // b folds as it goes, and gets each input 300 ms late.
  for (let now = 0; now < 24000; now += 100) {
    for (const m of moves) if (m.at + 300 === now) b = game.act(b, 0, m, now) || assert.fail("input refused");
    b = game.tick(b, now) || b;
  }
  assert.deepEqual(advance(b, b.t), b);
  assert.deepEqual(advance(a, 24000), advance(b, 24000));
  // This device's own inputs on top give what the host will get.
  assert.deepEqual(advance(start(), 20000, moves.map(m => ({ s: 0, id: m.id, at: m.at, d: m.d, e: m.e, b: m.b }))), a);
});

test("inputs that make no sense are refused", () => {
  const g = game.newGame(players(2), {}, 0);
  for (const a of [input(0, 1, 4), input(0, 1, 0.5), input(0, 1, 0, 1), input(NaN, 1, 0), input(0, "1", 0), input(5000, 1, 0), { t: "win" }, null])
    assert.equal(game.act(g, 0, a, 0), null);
  assert.ok(game.act(g, 0, input(0, 1, 0), 0));
});

test("a blast is a cross that stone stops and that ends in the block it breaks", () => {
  const g = arena([[0, 0], [12, 10]]);
  const at = (x, y, r) => blast(g.cells, cell(x, y), r).map(f => f.c).sort((a, b) => a - b);
  assert.deepEqual(at(4, 4, 2), [cell(4, 2), cell(4, 3), cell(2, 4), cell(3, 4), cell(4, 4), cell(5, 4), cell(6, 4), cell(4, 5), cell(4, 6)]);
  assert.deepEqual(at(4, 3, 2), [cell(4, 1), cell(4, 2), cell(4, 3), cell(4, 4), cell(4, 5)], "pillars either side");
  assert.deepEqual(at(0, 0, 1), [cell(0, 0), cell(1, 0), cell(0, 1)], "the rim");
  g.cells[cell(5, 4)] = SOFT;
  assert.ok(!at(4, 4, 3).includes(cell(6, 4)));
  g.hidden[cell(5, 4)] = "kick";
  g.bombs.push(bombIn(4, 4, 0, 3, g.t));
  run(g, DT);
  assert.equal(g.cells[cell(5, 4)], BREAKING);
  assert.equal(g.items.length, 0);
  run(g, FLAME_MS + DT);
  assert.equal(g.cells[cell(5, 4)], FREE);
  assert.deepEqual(g.items, [{ c: cell(5, 4), k: "kick" }]);
  assert.equal(g.flames.length, 0);
});

test("a bomb laid goes off when its fuse is out, and only so many at once", () => {
  let g = arena([[4, 4], [12, 10]]);
  const t0 = g.t;
  g = game.act(g, 0, input(t0, 1, -1, true), t0);
  run(g, DT);
  assert.equal(g.bombs.length, 1);
  g = game.act(g, 0, input(g.t, 2, 0, false), g.t);
  run(g, 1000);
  assert.ok(cellOf(g.p[0]) > cell(5, 4), "walked off it");
  g = game.act(g, 0, input(g.t, 3, 0, true), g.t);
  run(g, DT * 2);
  assert.equal(g.bombs.length, 1, "one bomb to start with");
  stepTo(g, t0 + FUSE_MS);
  assert.equal(g.bombs.length, 1);
  run(g, DT * 2);
  assert.equal(g.bombs.length, 0);
  assert.ok(g.flames.length);
});

test("a blast sets off the bombs it reaches", () => {
  const g = arena([[0, 0], [12, 10]]);
  g.bombs.push(bombIn(4, 4, 0, 2, g.t), bombIn(6, 4, 1, 2, g.t + 2000), bombIn(6, 6, 1, 2, g.t + 2000), bombIn(10, 6, 1, 2, g.t + 2000));
  run(g, DT);
  assert.deepEqual(g.bombs.map(b => b.to), [cell(10, 6)]);
  assert.ok(g.flames.some(f => f.c === cell(6, 8)));
});

test("a bomb is solid once you've stepped off it", () => {
  let g = arena([[4, 4], [12, 10]]);
  g.bombs.push(bombIn(4, 4, 0, 1, g.t + 60000));
  g = game.act(g, 0, input(g.t, 1, 0), g.t);
  run(g, 600);
  assert.ok(g.p[0].x > centre(5), "off it freely");
  g = game.act(g, 0, input(g.t, 2, 2), g.t);
  run(g, 1500);
  assert.equal(g.p[0].x, centre(5), "and not back in");
});

test("a kicked bomb slides until something stops it", () => {
  let g = arena([[2, 4], [12, 10]]);
  g.p[0].kick = 1;
  g.cells[cell(9, 4)] = SOFT;
  g.bombs.push(bombIn(4, 4, 1, 1, g.t + 60000));
  g = game.act(g, 0, input(g.t, 1, 0), g.t);
  run(g, 2500);
  assert.equal(g.bombs[0].to, cell(8, 4));
  assert.equal(g.bombs[0].d, -1);
  assert.equal(g.bombs[0].x, centre(8));
});

test("turning is forgiving: a little past the corner, or holding both ways", () => {
  // Walking down from (3.7, 4), where the way down is column 4.
  let g = arena([[4, 4], [12, 10]]);
  g.p[0].x = centre(4) - CELL * 0.4;
  g = game.act(g, 0, input(g.t, 1, 1), g.t);
  run(g, 800);
  assert.equal(g.p[0].x, centre(4));
  assert.ok(g.p[0].y > centre(5));
  // Right along row 0 with down held first: takes the first column that goes down.
  g = arena([[1, 0], [12, 10]]);
  g = game.act(g, 0, input(g.t, 1, 1, false, 0), g.t);
  run(g, 1200);
  assert.equal(g.p[0].x, centre(2));
  assert.ok(g.p[0].y > centre(0));
});

test("power-ups: each adds to its stat up to the most, and flames burn those lying about", () => {
  for (const k of POWER_KEYS) {
    const w = POWERS[k], g = arena([[4, 4], [12, 10]]);
    assert.equal(g.p[0][w.stat], BASE[w.stat]);
    for (let n = 0; n < w.max + 2; n++) { g.items.push({ c: cell(4, 4), k }); run(g, DT); }
    assert.equal(g.p[0][w.stat], w.max, k);
    assert.equal(g.items.length, 0);
  }
  assert.ok(speedOf({ speed: 1 }) > speedOf({ speed: 0 }));
  const g = arena([[0, 0], [12, 10]]);
  g.items.push({ c: cell(5, 4), k: "bomb" });
  g.bombs.push(bombIn(4, 4, 0, 2, g.t));
  run(g, DT);
  assert.equal(g.items.length, 0);
});

test("the last one standing takes the round; going together is a draw", () => {
  let g = arena([[4, 4], [12, 10]], { rounds: 2 });
  g.bombs.push(bombIn(4, 4, 0, 1, g.t));
  run(g, DT);
  assert.equal(g.won, 1);
  assert.deepEqual(g.wins, [0, 1]);
  assert.equal(game.result(g), null);
  run(g, OVER_MS + DT);
  assert.equal(g.round, 2);
  assert.ok(g.p.every(p => p.alive) && !g.done);

  g = arena([[4, 4], [5, 4]]);
  g.bombs.push(bombIn(4, 4, 0, 1, g.t));
  run(g, DT);
  assert.equal(g.won, -1);
  assert.deepEqual(g.wins, [0, 0]);
  run(g, OVER_MS + DT);
  assert.ok(!g.done && g.round === 2, "another round decides it");
});

test("the match ends with the rounds won, and nothing moves after it", () => {
  const g = arena([[4, 4], [12, 10]]);
  g.bombs.push(bombIn(4, 4, 0, 1, g.t));
  run(g, OVER_MS + 100);
  assert.ok(g.done);
  assert.equal(g.winner, 1);
  assert.deepEqual(game.result(g).winners, [1]);
  assert.equal(game.tick(g, g.t + 60000), null);
  assert.equal(game.act(g, 0, input(g.t, 9, 0), g.t), null);
});

test("sudden death: blocks fall in from the rim and settle the round", () => {
  assert.equal(new Set(SPIRAL).size, SPIRAL.length);
  const g = arena([[4, 4], [0, 0]], { secs: 60 });
  stepTo(g, fallAt(g, 0));
  assert.ok(g.p[1].alive);
  run(g, DT * 2);
  assert.equal(g.cells[SPIRAL[0]], STONE);
  assert.ok(!g.p[1].alive);
  assert.equal(g.won, 0);
  // Two who never move still get a decided round.
  const h = arena([[4, 4], [6, 6]], { secs: 60 });
  stepTo(h, fallAt(h, SPIRAL.length));
  assert.ok(h.overAt || h.done || h.round > 1);
});

test("a player who leaves hands over to the computer and can't win", () => {
  let g = game.newGame(players(2), { rounds: 1, secs: 60 }, 5);
  g = game.removePlayer(g, 1, 3000);
  assert.ok(g.robot[1] && g.players[1].out);
  assert.equal(game.act(g, 1, input(3000, 1, 0), 3000), null);
  g.p[0].alive = false; g.p[0].deadAt = g.t;
  g = advance(g, 60000);
  assert.ok(g.done);
  assert.deepEqual(game.result(g).winners, []);
  assert.match(game.result(g).lines[1], /left/);
});

// Matches of one round between computers of the given levels; how many each seat's level won.
function matches(levels, n, look = () => {}) {
  const wins = {};
  for (let k = 0; k < n; k++) {
    // Seats swap from match to match, so neither level keeps the better corner.
    const seats = levels.map((_, i) => levels[(i + k) % levels.length]);
    const g = game.newGame(seats.map((level, i) => ({ name: "C" + i, ai: { level } })), { map: k % MAPS.length, rounds: 1, secs: 60 }, 1000 + k * 7919);
    for (let t = g.t; !g.done; t += 1000) { stepTo(g, t); look(g); assert.ok(t < 3e6, "match never ended"); }
    wins[seats[g.winner]] = (wins[seats[g.winner]] || 0) + 1;
  }
  return wins;
}

test("computers don't blow themselves up at once", () => {
  matches(LEVELS.map(l => l.id), 12, g => {
    for (const p of g.p) assert.ok(p.alive || p.deadAt - (g.suddenAt - g.secs * 1000) > 6000, "out within 6 s");
  });
});

test("the levels are in order of strength", () => {
  const easy = matches(["easy", "medium"], 24), hard = matches(["medium", "hard"], 40);
  assert.ok(easy.medium > (easy.easy || 0) * 2, JSON.stringify(easy));
  assert.ok(hard.hard > hard.medium, JSON.stringify(hard));
});

test("the round is won once the others are out: a blast after that takes nothing back", () => {
  const g = arena([[4, 4], [12, 10]]);
  g.bombs.push(bombIn(4, 4, 0, 1, g.t + 100), bombIn(12, 10, 1, 1, g.t + 600));
  run(g, 700);
  assert.ok(!g.p[0].alive);
  assert.ok(g.flames.some(f => f.c === cell(12, 10)));
  assert.ok(g.p[1].alive, "no longer burned");
  assert.equal(g.won, 1);
  run(g, OVER_MS);
  assert.ok(g.done);
  assert.deepEqual(game.result(g).winners, [1]);
});

test("a block that falls takes the power-up, the hidden one and the bomb under it", () => {
  const g = arena([[4, 4], [6, 6]], { secs: 60 }), [a, b, c] = SPIRAL;
  stepTo(g, fallAt(g, 0) - DT);
  g.items = [{ c: a, k: "bomb" }, { c: cell(6, 2), k: "bomb" }];
  g.cells[b] = SOFT; g.hidden = { [b]: "kick" };
  g.bombs.push(bombIn(c % GW, Math.floor(c / GW), 0, 1, g.t + 60000));
  stepTo(g, fallAt(g, 2) + 2 * DT);
  assert.deepEqual([a, b, c].map(i => g.cells[i]), [STONE, STONE, STONE]);
  assert.deepEqual(g.items, [{ c: cell(6, 2), k: "bomb" }]);
  assert.deepEqual(g.hidden, {});
  assert.equal(g.bombs.length, 0);
  assert.equal(g.flames.length, 0, "without going off");
});

test("no bomb before the round starts", () => {
  const laid = at => {
    let g = game.newGame(players(2), { rounds: 1 }, 0);
    g = game.act(g, 0, input(at, 1, -1, true), at);
    return stepTo(g, START_MS + 200).bombs.length;
  };
  assert.equal(laid(START_MS - 50), 0);
  assert.equal(laid(START_MS + 50), 1);
});

test("no bomb once the round is won", () => {
  const laid = rival => {
    let g = arena([[4, 4], [12, 10]]);
    g.p[0].alive = rival;
    run(g, 100);
    assert.equal(!!g.overAt, !rival);
    g = game.act(g, 1, input(g.t, 1, -1, true), g.t);
    return stepTo(g, g.t + 200).bombs.length;
  };
  assert.deepEqual([laid(true), laid(false)], [1, 0]);
});
