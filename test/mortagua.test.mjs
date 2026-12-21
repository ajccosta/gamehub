import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/mortagua/index.js";
import { MAPS } from "../src/games/mortagua/maps.js";
import { ITEMS } from "../src/games/mortagua/art.js";
import { DT, FLOW_MS, DIRS, WEAPONS, WEAPON_KEYS, LEVELS, gridOf, advance, stepTo, dirOf } from "../src/games/mortagua/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const input = (at, id, d, f = false, w = null) => ({ t: "in", at, id, d, f, w });

test("every arena is a closed rectangle with gaps to come in by and room for four", () => {
  for (const m of MAPS) {
    const w = m.rows[0].length;
    m.rows.forEach((r, y) => assert.equal(r.length, w, `${m.id} row ${y}`));
    assert.match(m.rows.join(""), /^[#.SP]+$/);
    const g = gridOf(m.id);
    assert.ok(g.spawns.length >= 2 && g.starts.length >= 1, m.id);
    for (const [y, r] of m.rows.entries()) for (const [x, c] of [...r].entries())
      if (x === 0 || y === 0 || x === w - 1 || y === m.rows.length - 1) assert.ok("#S".includes(c), `${m.id} edge ${x},${y}`);
  }
});

test("every weapon and pickup has a picture", () => {
  for (const k of [...WEAPON_KEYS, "health", "ammo"]) assert.ok(ITEMS[k], k);
});

test("a new game: everyone up with a pistol and crates, the first wave on its way", () => {
  const g = game.newGame(players(3), { map: 1 }, 12345);
  assert.equal(g.map, "town");
  assert.equal(g.mode, "coop");
  assert.equal(g.t % FLOW_MS, 0);
  assert.deepEqual(g.robot, [false, false, false]);
  for (const p of g.p) { assert.ok(p.alive); assert.equal(p.w, "pistol"); assert.deepEqual(Object.keys(p.ammo).sort(), ["crate", "pistol"]); }
  assert.equal(game.turnOf(g), -1);
  assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
  // The lobby stores every setting as a number.
  for (const d of game.settings) for (const [v] of d.options(2)) assert.equal(typeof v, "number", d.key);
  const one = game.newGame(players(1), { mode: 1 }, 0);
  assert.equal(one.players.length, 2);
  assert.deepEqual(one.robot, [false, true]);
});

test("a control change waits in the queue and moves the player from its time", () => {
  const g = game.newGame(players(1), {}, 0), x0 = g.p[0].x;
  assert.equal(game.act(g, 0, input(g.t - 20, 1, 0), g.t), null, "before the state's time");
  assert.equal(game.act(g, 0, input(g.t + 5000, 1, 0), g.t), null, "too far ahead");
  const g2 = game.act(g, 0, input(g.t + 200, 1, 0), g.t + 100);
  assert.equal(g2.t, g.t, "acting doesn't run the arena on");
  assert.equal(g2.inputs.length, 1);
  assert.equal(game.act(g2, 0, input(g.t + 220, 1, 4), g.t + 100), null, "ids count up");
  const s = advance(g2, g.t + 1200);
  assert.ok(s.p[0].x > x0 + 50, "ran east");
  assert.equal(s.p[0].dir, 0);
  assert.equal(advance(g2, g.t + 200).p[0].x, x0, "not before its time");
  assert.equal(s.inputs.length, 0);
});

test("the same state runs on the same on every device", () => {
  let g = game.newGame(players(2), {}, 777);
  g.robot = [true, true];
  const a = advance(g, g.t + 30000), b = stepTo(advance(g, g.t + 11000), g.t + 30000);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test("tick folds in every couple of seconds, behind the clock", () => {
  const g = game.newGame(players(1), {}, 0);
  assert.equal(game.tick(g, g.t + 1500), null);
  const f = game.tick(g, g.t + 5100);
  assert.ok(f && f.t > g.t && f.t <= g.t + 4100 && f.t % FLOW_MS === 0);
});

test("a held trigger keeps the facing while running back", () => {
  const g = game.newGame(players(1), {}, 0);
  let s = game.act(g, 0, input(g.t, 1, 0, true), g.t);
  s = game.act(s, 0, input(g.t + 100, 2, 4, true), g.t);
  const r = advance(s, g.t + 600);
  assert.equal(r.p[0].dir, 0);
  assert.ok(r.p[0].x < g.p[0].x);
});

test("the pistol kills a zombie in front, scores, and a run of kills earns the uzi", () => {
  const g = game.newGame(players(1), {}, 0), p = g.p[0];
  g.wave.nextAt = 1e12;
  for (let k = 0; k < 6; k++) g.foes.push({ k: "zombie", id: k + 1, x: p.x + 60 + k * 2, y: p.y, hp: 1, cool: 0 });
  const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 2500);
  assert.equal(s.foes.length, 0);
  assert.equal(s.p[0].kills, 6);
  assert.ok(s.p[0].score > 60, "the multiplier counts");
  assert.ok("uzi" in s.p[0].ammo);
});

test("zombies find their way round walls to the players and hurt them", () => {
  const g = game.newGame(players(1), { map: 2 }, 0), grid = gridOf("maze");
  g.wave.nextAt = 1e12;
  g.p[0].inv = 0;
  const at = grid.spawns[0];
  g.foes.push({ k: "zombie", id: 1, x: at.x, y: at.y, hp: 1000, cool: 0 });
  const s = advance(g, g.t + 40000);
  assert.ok(s.p[0].deaths > 0 || s.p[0].hp < 100, "it got there");
});

test("crates block the way and barrels burst", () => {
  const g = game.newGame(players(1), {}, 0);
  g.wave.nextAt = 1e12;
  let s = advance(game.act(g, 0, input(g.t, 1, -1, true, "crate"), g.t), g.t + 100);
  assert.equal(s.props.length, 1);
  assert.equal(s.p[0].ammo.crate, WEAPONS.crate.ammo - 1);
  const b = game.newGame(players(1), {}, 0), p = b.p[0];
  b.wave.nextAt = 1e12;
  b.props.push({ k: "barrel", tx: Math.floor(p.x / 16) + 4, ty: Math.floor(p.y / 16), hp: 1, o: 0 });
  b.foes.push({ k: "zombie", id: 1, x: b.props[0].tx * 16 + 8, y: p.y + 14, hp: 50, cool: 0 });
  s = advance(game.act(b, 0, input(b.t, 1, -1, true), b.t), b.t + 300);
  assert.equal(s.props.length, 0);
  assert.equal(s.foes.length, 0, "the blast got the zombie behind");
  assert.ok(s.fx.some(e => e.k === "boom"));
});

test("together, the fallen come back; the game ends when all are down at once", () => {
  const g = game.newGame(players(2), {}, 0);
  g.wave.nextAt = 1e12;
  g.p[0].hp = 0; g.p[0].alive = false; g.p[0].backAt = g.t + 1000;
  const s = advance(g, g.t + 1500);
  assert.ok(s.p[0].alive && !s.done);
  g.p[1].hp = 0; g.p[1].alive = false; g.p[1].backAt = g.t + 1000;
  const e = advance(g, g.t + 100);
  assert.ok(e.done);
  assert.deepEqual(game.result(e).winners, []);
  assert.match(game.result(e).title, /wave/);
});

test("against each other, bullets hit players and the knockout target wins", () => {
  const g = game.newGame(players(2), { mode: 1, frags: 5 }, 0);
  assert.equal(g.frags, 5);
  g.wave.nextAt = 1e12;
  g.p[1].frags = 4; g.p[0].inv = 0; g.p[0].hp = 10;
  Object.assign(g.p[1], { x: g.p[0].x + 40, y: g.p[0].y, dir: 4, inv: 0 });
  const s = advance(game.act(g, 1, input(g.t, 1, -1, true), g.t), g.t + 500);
  assert.ok(s.done);
  assert.deepEqual(game.result(s).winners, [1]);
});

test("a player who leaves hands over to the computer, who plays on", () => {
  const g = game.newGame(players(2), {}, 0);
  const s = game.removePlayer(g, 1, g.t + 3000);
  assert.ok(s.robot[1] && s.players[1].out);
  assert.equal(game.act(s, 1, input(s.t + 20, 1, 0), s.t), null);
  assert.deepEqual(game.ai.levels.map(l => l.id), LEVELS.map(l => l.id));
});

test("eight ways without trigonometry", () => {
  DIRS.forEach(([x, y], i) => assert.equal(dirOf(x, y), i));
  assert.equal(DT * 10, FLOW_MS);
});
