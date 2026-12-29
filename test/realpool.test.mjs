import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import pool from "../src/games/pool/index.js";
import real from "../src/games/realpool/index.js";
import * as poolAI from "../src/games/pool/ai.js";
import * as realAI from "../src/games/realpool/ai.js";
import { camera, way, leaves, lift } from "../src/games/pool/eye.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} is not ${b}`);
const TABLE = { L: 224, W: 112, R: 2.86, rail: 13 };

test("Real Pool stands beside Pool, which keeps its own view and settings", () => {
  const ids = GAMES.map(g => g.id);
  assert.equal(ids.indexOf("realpool"), ids.indexOf("pool") + 1);
  assert.notEqual(real.view, pool.view);
  assert.equal(pool.id, "pool");
  const def = (game, key) => game.settings.find(s => s.key === key).def;
  assert.notEqual(def(pool, "aim"), "off");
  assert.equal(def(real, "aim"), "off");
  assert.deepEqual(real.settings.map(s => s.key), pool.settings.map(s => s.key));
});

test("Real Pool is Pool by the same rules, only without the lines unless asked for", () => {
  assert.equal(real.act, pool.act);
  assert.equal(real.result, pool.result);
  assert.deepEqual(real.newGame(players(2), {}, 7), pool.newGame(players(2), { aim: "off" }, 7));
  assert.deepEqual(real.newGame(players(4), { variant: "nine", aim: "full" }, 7), pool.newGame(players(4), { variant: "nine", aim: "full" }, 7));
  assert.deepEqual({ ...realAI }, { ...poolAI });
});

test("Real Pool's demo plays every variant to the end", () => {
  for (const variant of ["eight", "nine", "snooker"]) {
    let g = real.newGame(players(2), { variant }, 31), shots = 0;
    while (!g.done) {
      assert.ok(++shots < 600, `${variant} never ended`);
      const m = real.demo(g, Math.random);
      g = real.act(g, m.seat, m.action, 0);
      assert.ok(g, "the demo's move was refused");
    }
    assert.equal(real.result(g).winners.length, 1);
  }
});

test("a point of the cloth is seen where the line of sight meets it", () => {
  const cam = camera({ x: -80, y: 30, z: 90, heading: .3, pitch: .5, f: 700 });
  for (const p of [[40, 60, 0], [112, 10, 0], [200, 100, 0]]) {
    const s = cam.see(p), g = cam.ground(s.x, s.y);
    near(g.x, p[0], 1e-6, "x"); near(g.y, p[1], 1e-6, "y");
  }
  assert.equal(cam.see([-200, 0, 0]), null, "behind the eye");
  assert.equal(cam.ground(0, -2000), null, "above the horizon");
  // Looking along x, y is to the right, up is up, and near things are bigger.
  const c = camera({ x: 0, y: 0, z: 50, heading: 0, pitch: 0, f: 700 });
  assert.ok(c.see([100, 10, 50]).x > 0 && c.see([100, 0, 60]).y < 0 && c.see([50, 0, 50]).k > c.see([100, 0, 50]).k);
});

test("a polygon across the eye is cut to what's in front of it", () => {
  const cam = camera({ x: 0, y: 0, z: 10, heading: 0, pitch: 0, f: 500 });
  const cut = cam.clip([[-50, -20, 0], [100, -20, 0], [100, 20, 0], [-50, 20, 0]]);
  assert.equal(cut.length, 4);
  assert.ok(cut.every(p => p.far > 0 && Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.deepEqual(cam.clip([[-50, 0, 0], [-60, 9, 0], [-70, 0, 0]]), []);
});

test("a ball turned to the eye keeps its shape", () => {
  const cam = camera({ x: -60, y: -40, z: 80, heading: .7, pitch: .4, f: 700 });
  const m = cam.turned([90, 50, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  m.forEach((a, i) => m.forEach((b, j) => near(dot(a, b), i === j ? 1 : 0, 1e-9, `${i}${j}`)));
});

test("the way round the table closes, stays off it, and takes the shorter side", () => {
  const w = way(TABLE), out = 40;
  let last = w.at(0, out);
  for (let i = 1; i <= 400; i++) {
    const p = w.at(w.length * i / 400, out);
    assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 6, `a jump at ${i}`);
    assert.ok(p.x < -TABLE.rail - 1 || p.x > TABLE.L + TABLE.rail + 1 || p.y < -TABLE.rail - 1 || p.y > TABLE.W + TABLE.rail + 1, `on the table at ${i}`);
    last = p;
  }
  near(w.between(5, w.length - 5), -10, 1e-9, "over the start");
});

test("lining up puts the white between you and the ball, from every side", () => {
  const w = way(TABLE), white = { x: 70, y: 40 };
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12, dir = { dx: Math.cos(a), dy: Math.sin(a) }, p = w.at(w.behind(white, dir, 50), 50);
    const x = white.x - p.x, y = white.y - p.y, d = Math.hypot(x, y);
    near(x / d * dir.dx + y / d * dir.dy, 1, 1e-4, `at ${k * 15} degrees`);
  }
});

test("the cue is level in the open, and lifted over a cushion or a ball behind the white", () => {
  const a = { dx: 1, dy: 0 }, slope = (white, balls = []) => lift(TABLE, balls, white, a, TABLE.R, 4);
  near(leaves(TABLE, { x: 100, y: 50 }, -1, 0, 0), 100, 1e-9, "to the cushion");
  const open = slope({ x: 150, y: 56 });
  assert.ok(slope({ x: 5, y: 56 }) > open, "near the cushion");
  assert.ok(slope({ x: 150, y: 56 }, [{ id: 3, x: 142, y: 56 }]) > open, "a ball behind");
  assert.equal(slope({ x: 150, y: 56 }, [{ id: 3, x: 160, y: 56 }]), open, "a ball ahead");
  assert.equal(slope({ x: 150, y: 56 }, [{ id: 3, x: 142, y: 80 }]), open, "a ball to the side");
});

test("Real Pool's status says what to do with the cue: place the white, line it up, or pick a pocket first", () => {
  const g = real.newGame(players(2), { variant: "eight", call: "all" }, 7), me = { mine: [g.turn], you: i => i === g.turn };
  const says = extra => real.status({ ...g, ...extra }, me);
  assert.match(says({ shots: 0, inHand: "table" }), /: place the white, get down behind it, then pull the cue back and let go$/);
  assert.match(says({ shots: 0, inHand: null }), /: walk round to line it up, get down, then pull the cue back and let go$/);
  assert.match(says({ shots: 1, inHand: null }), /: pick the pocket you're going for, get down behind the white, then pull the cue back and let go$/);
});

test("Real Pool's status on the other player's shot is Pool's own", () => {
  const g = real.newGame(players(2), {}, 7), other = 1 - g.turn, ctx = { mine: [other], you: i => i === other };
  assert.equal(real.status(g, ctx), pool.status(g, ctx));
  assert.doesNotMatch(real.status(g, ctx), /cue/);
  assert.match(real.status(g, { mine: [g.turn], you: i => i === g.turn }), /cue/);
});
