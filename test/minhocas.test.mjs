import { test } from "node:test";
import assert from "node:assert/strict";
import { cpu } from "./steady.mjs";
import game from "../src/games/minhocas/index.js";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { THEMES } from "../src/games/minhocas/themes.js";
import { WEAPONS, WEAPON_KEYS, FUSES, aims, charges, targets } from "../src/games/minhocas/weapons.js";
import { ITEMS } from "../src/games/minhocas/art.js";
import { W, H, WATER, landOf, landKey, remember, solid, stands, addHole } from "../src/games/minhocas/land.js";
import { DIRS, LEFT, RIGHT, HOP, BACKFLIP, TURN, IDLE, MAX_WIND, dirOf, mirror, world, wormAt, trace } from "../src/games/minhocas/sim.js";
import { play, shotOf, legsLeft, ammoOf, active, SUDDEN, RISE, MAX_LEGS } from "../src/games/minhocas/rules.js";
import { cool, kills, COOL, FAR } from "../src/games/minhocas/cool.js";
import { framing } from "../src/games/minhocas/homerun.js";
import { lobs, openOf } from "../src/games/minhocas/expert.js";
import { swingAt, guess, SWING_MS } from "../src/games/minhocas/swing.js";
import { CONTROLS, KEYS, SKIP, guide, guideHtml, keyList } from "../src/games/minhocas/keys.js";
import { DO } from "../src/games/minhocas/view.js";
import { SOUNDS, CHARGE } from "../src/games/minhocas/sounds.js";
import { MOMENTS, REEL_MS, BEAT, momentOf, moment, scene, cut } from "../src/games/minhocas/replays.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const T0 = 1000;
const FLOOR = 400;                                // the flat land's top row of earth: feet at FLOOR - 1
const UP = DIRS / 4;

// A mask of our own, put under a game through the land cache (which keeps the ones in use).
const flat = (top = () => FLOOR) => {
  const m = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) for (let y = top(x); y < H; y++) m[y * W + x] = 1;
  return m;
};
let made = 0;
// A game on level ground (or `top(x)`), no wind, with the worms at xs[seat][i]; seat 0 is on turn.
function arena(xs, { top = () => FLOOR, ...more } = {}) {
  const g = game.newGame(players(xs.length), { worms: xs[0].length, land: 0 }, T0);
  g.seed0 = 5e9 + ++made;                         // a seed no real game has
  g.worms = xs.map(t => t.map(x => ({ x, y: top(x) - 1, hp: 100, f: 1 })));
  g.turn = 0; g.wind = 0; g.cur = xs.map(() => 0);
  Object.assign(g, more);
  remember(g, flat(top));
  return g;
}
const fire = (g, w, more = {}, walk = []) => game.act(g, g.turn, { t: "fire", walk, w, ...more }, T0 + 5000);
const end = (g, walk = [], now = T0 + 9000) => game.act(g, g.turn, { t: "end", walk }, now);
const hp = (g, seat, i = 0) => g.worms[seat][i].hp;

test("module shape: registered, numeric settings, a picture for every weapon and all that flies", () => {
  assert.ok(GAMES.some(g => g.id === game.id));
  assert.equal(game.category, "action");
  for (const s of game.settings) {
    const values = s.options().map(([v]) => v);
    assert.ok(values.every(v => typeof v === "number"), s.key);
    assert.ok(values.includes(s.def), s.key);
    for (const v of values) assert.equal(typeof s.summary(v), "string");
  }
  for (const k of WEAPON_KEYS) {
    assert.ok(ITEMS[k], k);
    for (const pic of [WEAPONS[k].pic, WEAPONS[k].split?.pic]) if (pic) assert.ok(ITEMS[pic], pic);
  }
});

test("a new game: every setting takes hold, and bad ones fall back", () => {
  for (const land of THEMES.keys()) for (const [n, worms] of [[2, 1], [3, 3], [4, 4]]) {
    const g = game.newGame(players(n), { worms, health: 150, time: 20, land }, T0 + land);
    assert.equal(g.theme, land);
    assert.equal(g.time, 20);
    assert.equal(g.worms.length, n);
    for (const b of g.worms.flat()) {
      assert.equal(b.hp, 150);
      assert.ok(stands(landOf(g), b.x, b.y) && b.y < WATER, "stands on dry land");
    }
    assert.equal(new Set(g.worms.flat().map(b => b.x + "," + b.y)).size, n * worms);
    assert.ok(Math.abs(g.wind) <= MAX_WIND);
    assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
  }
  const g = game.newGame(players(2), { worms: 99, health: "x", land: -1 }, T0);
  assert.equal(g.worms[0].length, 3);
  assert.equal(g.full, 100);
  assert.ok(THEMES[g.theme]);
});

test("directions are unit vectors made without sin or cos, and mirror left to right", () => {
  for (let a = 0; a < DIRS; a++) {
    const [x, y] = dirOf(a), [mx, my] = dirOf(mirror(a));
    assert.ok(Math.abs(x * x + y * y - 1) < 1e-12);
    assert.ok(Math.abs(x - Math.cos(a / DIRS * 2 * Math.PI)) < 1e-9 && Math.abs(y + Math.sin(a / DIRS * 2 * Math.PI)) < 1e-9);
    assert.ok(Math.abs(x + mx) < 1e-9 && Math.abs(y - my) < 1e-9);
  }
});

test("the rules use nothing whose digits browsers may disagree on", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const f of ["sim", "land", "rules", "weapons", "themes", "replays"]) {
    const src = (await readFile(new URL(`../src/games/minhocas/${f}.js`, import.meta.url), "utf8")).replace(/\/\/.*/g, "");
    assert.doesNotMatch(src, /Math\.(sin|cos|tan|atan|atan2|asin|acos|hypot|pow|exp|log|random)\b|\*\*|Date\b/, f);
  }
});

test("the same seed and actions give the same game, and a view's replay the same result", () => {
  const run = through => {
    let g = game.newGame(players(2), { worms: 2, health: 50 }, 777);
    const seen = [];
    for (let k = 0; k < 14 && !g.done; k++) {
      const next = game.act(g, g.turn, game.ai.decide(g, g.turn, "easy"), 1000 * k);
      const rec = { frames: [], events: [] };
      assert.deepEqual(play(g, next.last, next.at, rec), next);
      assert.ok(rec.frames.length * 20 < 40000, "a turn is over in reasonable time");
      seen.push(JSON.stringify(next));
      g = through(next);
    }
    return seen;
  };
  assert.deepEqual(run(g => g), run(g => JSON.parse(JSON.stringify(g))));
});

test("the land is rebuilt the same from its seed and craters, and act leaves the old state alone", () => {
  let g = game.newGame(players(2), { land: 1 }, 42);
  const before = JSON.stringify(g), base = landOf(g).slice();
  const next = game.act(g, g.turn, { t: "fire", walk: [], w: "grenade", a: UP, p: 5, f: 1 }, 2000);
  assert.equal(JSON.stringify(g), before);
  assert.deepEqual(landOf(g), base);
  assert.ok(next.holes.length >= 3);
  const worked = landOf(next).slice(), [x, y, r] = next.holes;
  assert.ok(!solid(worked, x, y) && !solid(worked, x, y + r - 1), "the crater is empty");
  // Other games push it out of the cache; then it comes from the seed.
  for (let i = 0; i < 6; i++) landOf(game.newGame(players(2), {}, 5000 + i));
  assert.notEqual(landOf(next), worked);
  assert.deepEqual(landOf(next), worked);
  assert.notEqual(landKey(next), landKey(g));
});

test("a crater inside a bigger one is forgotten", () => {
  assert.deepEqual(addHole([10, 10, 5, 100, 10, 5], 12, 10, 20), [100, 10, 5, 12, 10, 20]);
});

test("walking, jumping, backflips and turning round", () => {
  const at = walk => { const g = arena([[500], [1200]]); return end(g, walk).worms[0][0]; };
  assert.deepEqual([at([RIGHT, 60]).x, at([LEFT, 60]).x], [560, 440]);
  assert.equal(at([LEFT, 60]).f, -1);
  assert.equal(at([TURN, 1]).f, -1);
  assert.ok(at([HOP, 1]).x > 540, "a jump goes forward");
  assert.ok(at([BACKFLIP, 1]).x < 500, "a backflip goes back");
  assert.equal(at([HOP, 1]).y, FLOOR - 1);
  assert.equal(at([HOP, 1]).hp, 100);
});

test("walls stop a walk; a jump doesn't get over a high one", () => {
  const top = x => x >= 600 ? FLOOR - 120 : FLOOR;
  assert.ok(end(arena([[500], [1200]], { top }), [RIGHT, 400]).worms[0][0].x < 600);
  assert.ok(end(arena([[500], [1200]], { top }), [RIGHT, 95, HOP, 1, IDLE, 80, RIGHT, 100]).worms[0][0].x < 600);
});

test("walks that couldn't be are refused", () => {
  const g = arena([[500], [1200]]), steps = legsLeft(g);
  const bad = [null, "x", [RIGHT], [9, 5], [RIGHT, 0], [RIGHT, -5], [RIGHT, 1.5], [RIGHT, steps + 1], [RIGHT, steps, LEFT, 1], Array(MAX_LEGS * 2 + 2).fill(1)];
  for (const walk of bad) assert.equal(end(g, walk), null, JSON.stringify(walk));
  assert.ok(end(g, [IDLE, steps]));
  // A claimed place counts for nothing.
  assert.equal(game.act(g, 0, { t: "end", walk: [], x: 900, y: 10 }, 2000).worms[0][0].x, 500);
});

test("other actions refused: not their turn, no such weapon, no ammo, aims out of range, blocked teleports", () => {
  const g = arena([[500], [1200]]);
  assert.equal(game.act(g, 1, { t: "end", walk: [] }, 2000), null);
  assert.equal(game.act(g, 0, null, 2000), null);
  assert.equal(game.act(g, 0, { t: "walk", walk: [] }, 2000), null);
  for (const [w, more] of [
    ["rope", {}], ["constructor", {}],
    ["bazooka", { a: 100 }], ["bazooka", { a: DIRS, p: 50 }], ["bazooka", { a: 1.5, p: 50 }], ["bazooka", { a: 10, p: 0 }], ["bazooka", { a: 10, p: 101 }], ["bazooka", { a: 10, p: "50" }],
    ["grenade", { a: 10, p: 50 }], ["grenade", { a: 10, p: 50, f: 9 }],
    ["strike", {}], ["strike", { x: -1, y: 10 }], ["strike", { x: 10, y: H }],
    ["teleport", { x: 700, y: FLOOR + 50 }], ["teleport", { x: 700, y: FLOOR }], ["teleport", { x: W, y: 100 }],
  ]) assert.equal(fire(g, w, more), null, w + JSON.stringify(more));
  const dry = arena([[500], [1200]]);
  dry.ammo[0][WEAPON_KEYS.indexOf("teleport")] = 0;
  assert.equal(fire(dry, "teleport", { x: 700, y: 300 }), null);
  const done = { ...g, done: true };
  assert.equal(end(done), null);
});

test("bazooka: goes off on touch, hurts the nearer the more, and the wind carries it", () => {
  const shot = wind => { const g = arena([[300], [1200]], { wind }), w = world(g, landOf(g)); return trace(w, wormAt(w, 0, 0), shotOf({ w: "bazooka", a: 128, p: 70 }))[0][0]; };
  assert.ok(shot(-MAX_WIND) < shot(0) - 30 && shot(0) + 30 < shot(MAX_WIND));
  const x = shot(0), g = arena([[300, 500], [x + 5, x + 40]]), next = fire(g, "bazooka", { a: 128, p: 70 });
  assert.ok(hp(next, 1, 0) < hp(next, 1, 1) && hp(next, 1, 1) < 100);
  assert.equal(hp(next, 0), 100);
  assert.equal(next.phase, "retreat");
  assert.equal(next.turn, 0);
  assert.equal(next.holes.length, 3);
  assert.equal(ammoOf(next, 0, "bazooka"), -1);
});

test("grenade: bounces until the chosen fuse runs out, wind or not", () => {
  const where = (f, wind = 0) => { const g = arena([[300], [1200]], { wind }), w = world(g, landOf(g)); return trace(w, wormAt(w, 0, 0), shotOf({ w: "grenade", a: 128, p: 40, f }))[0]; };
  const xs = FUSES.map(f => where(f)[0]);
  assert.ok(xs[0] < xs[1] && xs[1] <= xs[4]);
  assert.ok(where(1)[1] < FLOOR - 20, "a short fuse goes off in the air");
  assert.ok(where(5)[1] > FLOOR - 10, "a long one on the ground");
  assert.deepEqual(where(3, 10), where(3, 0));
});

test("cluster bomb: bursts into its bomblets", () => {
  const g = arena([[300], [1200]]), w = world(g, landOf(g));
  assert.equal(trace(w, wormAt(w, 0, 0), shotOf({ w: "cluster", a: 128, p: 50, f: 3 })).length, 1 + WEAPONS.cluster.split.v.length);
  const next = fire(g, "cluster", { a: 128, p: 50, f: 3 });
  assert.equal(ammoOf(next, 0, "cluster"), WEAPONS.cluster.ammo - 1);
  assert.ok(next.holes.length > 6);
});

test("shotgun: two shots, one weapon, one round of ammunition", () => {
  const g = arena([[500], [560]]), one = fire(g, "shotgun", { a: 0 });
  assert.equal(hp(one, 1), 100 - WEAPONS.shotgun.dmg);
  assert.deepEqual([one.phase, one.using, one.left, one.turn], ["aim", "shotgun", 1, 0]);
  assert.equal(fire(one, "bazooka", { a: 0, p: 50 }), null, "no changing in between");
  const two = fire(one, "shotgun", { a: 0 });
  assert.equal(two.phase, "retreat");
  assert.equal(fire(two, "shotgun", { a: 0 }), null, "no third");
  // Into the ground: a small crater.
  assert.equal(fire(arena([[500], [900]]), "shotgun", { a: DIRS - 100 }).holes[2], WEAPONS.shotgun.r);
});

test("dynamite: waits for the retreat, and catches whoever stays", () => {
  const lit = fire(arena([[500], [530]]), "dynamite");
  assert.deepEqual(lit.charge, [500, FLOOR - 1]);
  assert.equal(hp(lit, 1), 100);
  assert.equal(lit.holes.length, 0);
  const away = end(lit, [LEFT, 200]);
  assert.equal(hp(away, 0), 100);
  assert.ok(hp(away, 1) < 60);
  assert.equal(away.turn, 1);
  assert.equal(away.charge, null);
  const stayed = game.tick(lit, lit.until + 1e5);
  assert.ok(hp(stayed, 0) < 40);
});

test("bat: knocks away only who is in front and in reach", () => {
  const next = fire(arena([[500, 480], [518, 600]]), "bat", { a: 90 });
  assert.equal(hp(next, 1, 0), 100 - WEAPONS.bat.dmg);
  assert.ok(next.worms[1][0].x > 600);
  assert.equal(hp(next, 1, 1), 100);
  assert.equal(hp(next, 0, 1), 100);
});

test("air strike: bombs along the spot", () => {
  const next = fire(arena([[200], [900]]), "strike", { x: 900, y: FLOOR - 5 });
  assert.ok(hp(next, 1) < 80);
  assert.equal(hp(next, 0), 100);
  assert.ok(next.holes.length >= 9);
  assert.equal(fire({ ...next, phase: "aim", using: null }, "strike", { x: 900, y: 300 }), null, "only the one");
});

test("teleport: moves the worm, lets it down gently and ends the turn", () => {
  const next = fire(arena([[200], [900]]), "teleport", { x: 700, y: FLOOR - 30 });
  assert.deepEqual([next.worms[0][0].x, next.worms[0][0].y, hp(next, 0)], [700, FLOOR - 1, 100]);
  assert.equal(next.turn, 1);
});

test("long falls hurt, short ones don't, and hurting yourself ends the turn", () => {
  const cliff = drop => arena([[500], [1200]], { top: x => x < 520 ? FLOOR - drop : FLOOR });
  const small = end(cliff(60), [RIGHT, 100]), big = end(cliff(250), [RIGHT, 100]);
  assert.equal(hp(small, 0), 100);
  assert.ok(hp(big, 0) < 100 && hp(big, 0) > 0);
  const shot = fire(cliff(250), "bazooka", { a: 128, p: 80 }, [RIGHT, 100]);
  assert.equal(shot.turn, 1);
  assert.equal(shot.holes.length, 0, "the shot never went off");
});

test("water drowns", () => {
  const g = arena([[500, 300], [1200, 1100]], { top: x => x > 520 && x < 700 ? H : FLOOR }), next = end(g, [RIGHT, 100]);
  assert.equal(hp(next, 0, 0), 0);
  assert.equal(hp(next, 0, 1), 100);
  assert.equal(next.turn, 1);
  assert.ok(!next.done);
});

test("teams take turns, and each team's worms too, past the fallen", () => {
  let g = arena([[200, 260, 320], [700, 760, 820], [1100, 1160, 1220]]);
  g.worms[1][1].hp = 0;
  const seen = [];
  for (let k = 0; k < 9; k++) { seen.push(g.turn + ":" + g.cur[g.turn]); g = end(g); }
  // The other teams start on their next worm, as cur holds the one that went last.
  assert.deepEqual(seen, ["0:0", "1:2", "2:1", "0:1", "1:0", "2:2", "0:2", "1:2", "2:0"]);
  assert.equal(g.round, 4);
});

test("the wind changes from turn to turn", () => {
  let g = arena([[200], [700]]);
  const winds = [];
  for (let k = 0; k < 20; k++) { g = end(g); winds.push(g.wind); }
  assert.ok(new Set(winds).size > 6 && winds.every(w => Number.isInteger(w) && Math.abs(w) <= MAX_WIND));
});

test("time runs out: the turn passes, after a grace for the last action", () => {
  const g = arena([[200], [700]]);
  assert.equal(game.tick(g, g.until), null);
  assert.equal(game.clock(g, 0, g.until - 3000), 3000);
  const next = game.tick(g, g.until + 2500);
  assert.equal(next.turn, 1);
  assert.ok(next.until >= next.at + next.time * 1000);
  const shot = fire(arena([[200], [1200]]), "bazooka", { a: 128, p: 60 });
  assert.ok(shot.until <= shot.at + shot.dur + 3000);
  assert.equal(game.tick(shot, shot.until + 2500).turn, 1);
  assert.equal(end(shot, [RIGHT, legsLeft(shot) + 1]), null, "a retreat is only so long");
});

test("sudden death: after enough rounds the sea rises every turn until someone drowns", () => {
  let g = arena([[200], [700]]);
  while (g.round <= SUDDEN) { assert.equal(g.water, WATER); g = end(g); }
  g = end(g);
  assert.equal(g.water, WATER - RISE);
  let n = 0;
  while (!g.done) { assert.ok(++n < 60); g = end(g); }
  assert.equal(g.winner, null, "both on the same level: a draw");
  assert.match(game.result(g).title, /draw/);
  assert.deepEqual(game.result(g).winners, []);
});

test("the last team standing wins; everyone gone is a draw", () => {
  const g = arena([[200], [900]]);
  g.worms[1][0].hp = 5;
  const won = fire(g, "strike", { x: 900, y: FLOOR - 5 });
  assert.ok(won.done);
  assert.deepEqual(game.result(won).winners, [0]);
  assert.equal(game.turnOf(won), -1);
  assert.equal(game.tick(won, 1e12), null);
  const both = arena([[500], [520]]);
  both.worms[0][0].hp = both.worms[1][0].hp = 5;
  const draw = fire(both, "bazooka", { a: DIRS * 3 / 4, p: 50 });
  assert.ok(draw.done);
  assert.equal(draw.winner, null);
});

test("a player leaving takes their worms along", () => {
  const g = arena([[200], [700], [1100]]);
  const out = game.removePlayer(g, 0, 5000);
  assert.equal(out.turn, 1);
  assert.equal(hp(out, 0), 0);
  assert.ok(!out.done);
  assert.equal(game.removePlayer(out, 0, 6000), out, "only once");
  const other = game.removePlayer(g, 2, 5000);
  assert.equal(other.turn, 0);
  assert.equal(other.until, g.until, "the turn goes on");
  const last = game.removePlayer(out, 2, 6000);
  assert.ok(last.done);
  assert.deepEqual(game.result(last).winners, [1]);
});

test("the state stays small over a long match of four full teams", () => {
  let g = game.newGame(players(4), { worms: 4, health: 200 }, 99), most = 0, n = 0;
  while (!g.done && n < 400) {
    // Everyone lobs things towards the middle, all over the place.
    const a = g.phase === "retreat" ? { t: "end", walk: [] } : { t: "fire", walk: [TURN, 1, TURN, 1], w: ammoOf(g, g.turn, "cluster") ? "cluster" : "grenade", a: active(g).x < W / 2 ? 90 + n * 7 % 120 : mirror(90 + n * 7 % 120), p: 40 + n * 13 % 60, f: 3 };
    g = game.act(g, g.turn, a, 1000 * ++n);
    assert.ok(g);
    most = Math.max(most, JSON.stringify(g).length);
  }
  assert.ok(g.done, "the sea sees to an end");
  assert.ok(most < 4000, "largest state: " + most);
});

test("computer players: legal moves, quick, and easy loses to hard", () => {
  const wins = [0, 0];
  let slowest = 0;
  // Two worms each: with one, a lucky hit settles too many games.
  for (let k = 0; k < 8; k++) {
    let g = game.newGame(players(2), { worms: 2, land: k % 4 }, 31 + k * 977), n = 0;
    const levels = (k >> 2) % 2 ? ["hard", "easy"] : ["easy", "hard"];
    while (!g.done) {
      assert.ok(++n < 300);
      const t = cpu(), a = game.ai.decide(g, g.turn, levels[g.turn]);
      slowest = Math.max(slowest, cpu() - t);
      const next = game.act(g, g.turn, a, 1000 * n);
      assert.ok(next, JSON.stringify(a));
      g = next;
    }
    if (g.winner !== null) wins[levels[g.winner] === "hard" ? 1 : 0]++;
  }
  assert.ok(wins[1] > wins[0], "easy–hard " + wins.join("–"));
  assert.ok(slowest < 2000, "slowest decision " + Math.round(slowest) + " ms");
  assert.equal(game.ai.decide({ done: true, turn: 0 }, 0, "hard"), null);
});

test("the strongest computer: legal moves in every set-up, the same each time, and beats hard", () => {
  const wins = [0, 0];
  let slowest = 0;
  for (let k = 0; k < 8; k++) {
    let g = game.newGame(players(2), { worms: 2 + k % 2, land: k % 4, swing: k % 2, replays: 0 }, 77 + k * 1013), n = 0;
    const levels = k >> 2 ? ["max", "hard"] : ["hard", "max"];
    while (!g.done) {
      assert.ok(++n < 300);
      const t = cpu(), a = game.ai.decide(g, g.turn, levels[g.turn]);
      slowest = Math.max(slowest, cpu() - t);
      if (n === 1) assert.deepEqual(game.ai.decide(JSON.parse(JSON.stringify(g)), g.turn, levels[g.turn]), a);
      const next = game.act(g, g.turn, a, 1000 * n);
      assert.ok(next, JSON.stringify(a));
      g = next;
    }
    if (g.winner !== null) wins[levels[g.winner] === "max" ? 1 : 0]++;
  }
  assert.ok(wins[1] > wins[0], "hard–strongest " + wins.join("–"));
  assert.ok(slowest < 2000, "slowest decision " + Math.round(slowest) + " ms");
});

test("the strongest computer's quick throws go off where the rules' do", () => {
  let n = 0;
  for (let land = 0; land < 4; land++) {
    const g = game.newGame(players(2), { worms: 3, land }, 5 + land * 31), w = world(g, landOf(g)), me = wormAt(w, 0, 0), near = openOf(w);
    for (const k of WEAPON_KEYS.filter(k => WEAPONS[k].kind === "throw")) for (let a = 0; a < DIRS; a += 37) for (const p of [35, 70, 100]) {
      const got = {};
      lobs(w, near, me, k, a, p, [1, 2, 3, 4], (f, x, y) => { got[f] = [x, y]; });
      for (const f of WEAPONS[k].fuse ? [1, 2, 3, 4] : [0]) {
        const [first] = trace(w, me, shotOf({ w: k, a, p, ...(f && { f }) }));
        assert.deepEqual(got[f], first && first.slice(0, 2), `${k} ${a} ${p} ${f} on ${land}`);
        n++;
      }
    }
  }
  assert.ok(n > 1000);
});

// ---- Instant replays ------------------------------------------------------------------------------

// Past x 330 there's no land.
const pier = () => arena([[300, 100], [318, 200]], { top: x => x < 330 ? FLOOR : H });
const seenIn = (g, next) => { const rec = { frames: [], events: [] }; play(g, next.last, next.at, rec); return [scene(g, next.last, rec), rec]; };

test("instant replays: only a rare shot gets one", () => {
  const at = more => fire(arena([[300, 100], [318, 1200]], more), "bat", { a: 0 });
  const kill = g => { g.worms[1][0].hp = 10; return g; };
  assert.equal(at({}).reel, null, "an everyday blow isn't one");
  assert.equal(fire(kill(arena([[300, 100], [318, 1200]])), "bat", { a: 0 }).reel, null, "nor a plain kill");
  assert.equal(fire(arena([[300], [900]]), "bazooka", { a: UP / 2, p: 50 }).reel, null, "nor a miss");
  assert.equal(fire(pier(), "bat", { a: 0 }).reel, null, "nor a home run, which is called live");
  // Two at once, and its own.
  const two = arena([[300, 100], [318, 322, 1200]]);
  two.worms[1][0].hp = two.worms[1][1].hp = 5;
  const slam = fire(two, "bat", { a: 0 });
  assert.deepEqual(slam.reel, { k: "grand", n: 1 });
  const [s, rec] = seenIn(two, slam), stars = momentOf("grand").who(s);
  assert.ok(stars.length === 2 && stars.every(v => v.hit <= v.out && v.out < rec.frames.length));
  const own = arena([[300, 318], [900]]);
  assert.equal(fire(own, "bat", { a: 0 }).reel, null);
  own.worms[0][1].hp = 5;
  assert.equal(fire(own, "bat", { a: 0 }).reel.k, "out");
});

test("instant replays: the table's order decides, and every entry can happen", () => {
  const v = more => ({ k: 0, team: 1, dmg: 10, hit: 5, out: -1, gone: false, drowned: false, flew: 0, ...more });
  const s = (foes, own = [], more = {}) => ({ foes, own, far: 100, thrown: true, ...more });
  const gone = v({ gone: true, out: 9 });
  const cases = {
    grand: s([gone, gone]), triple: s([v(), v(), v()]), moon: s([gone], [], { far: 900 }), out: s([v()], [gone]), fly: s([v({ flew: 500 })]),
  };
  assert.deepEqual(Object.keys(cases), MOMENTS.map(m => m.k));
  for (const [k, c] of Object.entries(cases)) assert.equal(moment(c).k, k);
  for (const c of [[], [v()], [gone], [v({ ...gone, drowned: true })], [v({ dmg: 60 })], [v({ dmg: 30 }), v({ dmg: 30 })]]) assert.equal(moment(s(c)), null);
});

// Shots with every weapon at neighbours, on level ground, a hill and a pier, some of them near death: what
// became of the earthworms at every step, in one number for each piece of ground.
function flown() {
  const tops = [() => FLOOR, x => FLOOR - Math.round(60 * Math.max(0, 1 - Math.abs(x - 340) / 200)), x => x < 360 ? FLOOR : H];
  return tops.map((top, t) => {
    let sum = 2166136261, dead = 0;
    const add = v => { for (const c of JSON.stringify(v)) sum = Math.imul(sum ^ c.charCodeAt(0), 16777619) >>> 0; };
    for (const w of WEAPON_KEYS) for (const a of [0, 40, 90]) for (const hp of [100, 8]) {
      const g = arena([[300, 60], [318, 345], [280, 200]], { top, wind: a === 40 ? 30 : 0 });
      g.worms[1][0].hp = g.worms[1][1].hp = g.worms[2][0].hp = hp;
      g.ammo = g.ammo.map(l => l.map(() => -1));
      const next = game.act(g, 0, { t: "fire", walk: [], w, a, p: 40, f: 2, x: 330, y: top(330) - 1 }, T0 + 5000);
      if (!next) { add(w); continue; }
      const rec = { frames: [], events: [] };
      play(g, next.last, next.at, rec);
      add(rec.frames.map(f => f.worms)); add([next.worms, next.water, next.holes, next.done, next.winner]);
      dead += next.worms.flat().filter(b => b.hp <= 0).length;
    }
    return [sum, dead];
  });
}
test("home runs change no kill: earthworms fly, land and die as they did before there were any", () => {
  // From the rules at 4f9b124, before home runs and replays. Only a change of physics made on purpose
  // may change these.
  assert.deepEqual(flown(), [[1798695302, 23], [603297552, 26], [1041264099, 41]]);
});

test("home runs: a long flight into the water is one, with all of it to show", () => {
  const g = pier(), rec = seenIn(g, fire(g, "bat", { a: 0 }))[1], [v] = kills(g, rec).all;
  assert.deepEqual([v.k, v.team, v.own], [2, 1, false]);
  assert.ok(v.from >= rec.walked && rec.frames[v.out].worms[v.k][5] && !rec.frames[v.out - 1].worms[v.k][5]);
  assert.equal(v.at.length, v.out - v.from + 1);
  const [x, y, w, h] = framing([v]);
  for (const [px, py] of v.at) assert.ok(Math.abs(px - x) < w / 2 && Math.abs(py - y) < h / 2, "in the picture");
  assert.equal(cool(g, rec)?.k, v.across >= FAR ? "yeet" : undefined);
});

// A recording made by hand: earthworm 0 is the player's, 1 and 2 are a foe's; `ways` has where each goes,
// [x, y, in the air, gone] a step, and `hits` [earthworm, step].
const taped = (ways, hits, events = []) => {
  const n = Math.max(...ways.map(w => w.length)), at = (w, i) => w[Math.min(i, w.length - 1)];
  const g = arena([[300], [318, 900]]);
  const seat = [[0, 0], [1, 0], [1, 1]];
  return [g, { walked: 0, frames: Array.from({ length: n }, (_, i) => ({ worms: ways.map(w => { const [x, y, air, gone] = at(w, i); return [x, y, 50, 1, !!air, !!gone]; }), shots: [] })),
    events: [...hits.map(([k, i]) => ({ k: "hurt", team: seat[k][0], i: seat[k][1], at: i, n: 10, x: 0, y: 0 })), ...events] }];
};
const still = x => [[x, 399]];
const flight = (x0, x1) => [[x0, 399], [x0, 390, 1], [(x0 + x1) / 2, 300, 1], [x1, WATER, 1], [x1, WATER, 1, 1]];

test("home runs: which kills are cool, and that only the best reason counts", () => {
  const is = (...a) => cool(...taped(...a))?.k ?? null, long = FAR + 20, me = still(300), other = still(900);
  assert.equal(is([me, flight(318, 318 + long), other], [[1, 1]]), "yeet");
  assert.equal(is([flight(318, 318 + long), still(318), other], [[0, 1]]), "own");
  assert.equal(is([me, flight(318, 318 + long), flight(900, 900 - long)], [[1, 1], [2, 1]]), "walkoff");
  assert.equal(is([me, flight(318, 330), [...still(900), [900, 399, 0, 1]]], [[1, 1], [2, 0]]), "win");
  const three = taped([me, flight(318, 318 + long), flight(900, 900 - long)], [[1, 1], [2, 1]]);
  three[0].worms.push([{ x: 1000, y: 399, hp: 50, f: 1 }]);
  for (const f of three[1].frames) f.worms.push([1000, 399, 50, 1, false, false]);
  assert.equal(cool(...three).k, "many");
  assert.equal(cool(...three).list.length, 2, "both in the one show");
  assert.deepEqual(COOL.map(c => c.k), ["walkoff", "win", "many", "own", "yeet"]);
  // Not cool: a plop by the shore, dying where it stood, going under without a hit, sliding in after one,
  // the rising sea, and losing the last of one's own.
  assert.equal(is([me, flight(318, 360), other], [[1, 1]]), null);
  assert.equal(is([me, [...still(318), [318, 399, 0, 1]], other], [[1, 0]]), null);
  assert.equal(is([me, flight(318, 318 + long), other], []), null);
  assert.equal(is([me, [[318, 399], ...flight(318, 318 + long)], other], [[1, 0]]), null);
  assert.equal(is([me, flight(318, 330), flight(900, 910)], [[1, 1], [2, 1]], [{ k: "rise", at: 1 }]), null);
  assert.equal(is([[...still(300), [300, 399, 0, 1]], still(318), other], [[0, 0]]), null);
  // Everybody gone is a draw, not a win.
  const all = x => [...still(x), [x, 399, 0, 1]];
  assert.equal(is([all(300), all(318), all(900)], [[0, 0], [1, 0], [2, 0]]), null);
});

test("home runs: a real win gets one where the earthworm went, and an ordinary kill none", () => {
  const near = more => { const g = arena([[300], [318, 1200]], more); g.worms[1][0].hp = 5; return g; };
  const plain = near(), one = fire(plain, "bat", { a: 0 });
  assert.equal(one.worms[1][0].hp, 0);
  assert.equal(cool(plain, seenIn(plain, one)[1]), null);
  const last = near(); last.worms[1][1].hp = 0;
  const won = fire(last, "bat", { a: 0 }), c = cool(last, seenIn(last, won)[1]);
  assert.deepEqual([won.done, won.winner, c.k, c.flies, c.list.length], [true, 0, "win", false, 1]);
});

test("home runs: the organ plays Charge!, ta da da da, ta daa", () => {
  const G = 0, C = 5, E = 9;
  assert.deepEqual(CHARGE.map(n => n[1]), [G, C, E, G + 12, E, G + 12]);
  const [a, b, c, d, e, f] = CHARGE.map(n => n[2]);
  assert.ok(a === b && b === c && c === e && d > c && f > 3 * d);
  CHARGE.slice(1).forEach(([at], i) => assert.ok(Math.abs(at - CHARGE[i][0] - CHARGE[i][2]) < 1e-9, "one after the other"));
  const heard = [];
  SOUNDS.charge({ tone: o => heard.push(o), noise: assert.fail });
  assert.ok(CHARGE.every(([at, up]) => heard.some(o => Math.abs(o.at - .1 - at) < 1e-9 && Math.abs(o.f - 392 * 2 ** (up / 12)) < .01)));
  assert.ok(heard.every(o => o.hold > .1 && o.hold < o.len), "held like an organ's keys");
});

test("home runs: every sound asks the kit for something it can play", () => {
  let n = 0;
  const ok = o => { n++; assert.ok(o.len > 0 && (o.at || 0) >= 0 && (o.gain ?? .3) <= 1 && (o.attack || 0) <= o.len); for (const p of [o.f].flat(2)) assert.ok(p >= 0); };
  for (const make of Object.values(SOUNDS)) { const was = n; make({ tone: ok, noise: ok }, 1.4); assert.ok(n > was); }
});

test("instant replays change nothing but the clock", () => {
  const rest = ({ replays, reel, extra, until, ...g }) => g;
  let on = game.newGame(players(2), { worms: 2 }, T0), off = game.newGame(players(2), { worms: 2, replays: 0 }, T0), now = T0;
  for (let k = 0; k < 60 && !on.done; k++) {
    now += 30000;
    const { seat, action } = game.demo(on, () => .5) || { seat: on.turn, action: { t: "end", walk: [] } };
    on = game.act(on, seat, action, now); off = game.act(off, seat, action, now);
    assert.deepEqual(rest(on), rest(off));
    assert.equal(off.reel, null);
    if (on.phase === "aim" && !on.using && !on.done) {
      assert.equal(on.until - off.until, on.reel ? REEL_MS : 0);
      assert.equal(legsLeft(on) - legsLeft(off), on.reel ? REEL_MS / 20 : 0);
    }
  }
  assert.equal(game.removePlayer({ ...on, done: false, reel: { k: "grand", n: on.n } }, 0, now).reel, null);
  // A game begun before there were any goes on without.
  const { replays, reel, extra, ...old } = arena([[300], [318]]);
  old.worms[1][0].hp = 5;
  assert.ok(!fire(old, "bat", { a: 0 }).reel && legsLeft(old) > 0);
});

test("instant replays: a turn's best is kept until the next turn's first action, and the clock waits for it", () => {
  // The first shell gets one of its own, right in front of it.
  const g = arena([[300, 340, 100], [1200]]);
  g.worms[0][1].hp = 5;
  const one = fire(g, "shotgun", { a: 0 }), two = fire(one, "shotgun", { a: 0 }), next = end(two);
  assert.equal(one.reel.k, "out");
  assert.deepEqual(two.reel, one.reel);
  assert.deepEqual(next.reel, one.reel);
  assert.equal(next.extra, REEL_MS);
  assert.equal(legsLeft(next) - legsLeft({ ...next, extra: 0 }), REEL_MS / 20);
  assert.equal(end(next, [], next.at + 20000).reel, null);
});

test("instant replays: the film runs forward, slows round the hit and fits the time the clock gives", () => {
  for (const steps of [1, 20, 120, 2600]) for (const key of [0, 3, 80, 2599]) if (key < steps) {
    const c = cut(steps, key, 20);
    assert.ok(c.ms + BEAT <= REEL_MS, `${steps}/${key}: ${c.ms}`);
    let last = -Infinity, slow = false;
    for (let t = 0; t <= c.ms; t += 16) {
      const [i, rate] = c.at(t);
      assert.ok(i >= last - 1e-9 && i <= steps);
      if (Math.abs(i - key) < 1 && rate < 1) slow = true;
      last = i;
    }
    assert.ok(slow || steps === 1);
    assert.ok(c.slow <= c.call && c.call < c.ms);
  }
});

// ---- The swinging aim -----------------------------------------------------------------------------

test("swinging aim: off unless chosen, and only the view minds it", () => {
  const of = st => game.newGame(players(2), { land: 0, ...st }, T0);
  assert.equal(of({}).swing, 0);
  assert.equal(of({ swing: 7 }).swing, 0);
  const on = of({ swing: 1 });
  assert.equal(on.swing, 1);
  assert.deepEqual({ ...on, swing: 0 }, of({}), "the same game otherwise");
  const s = game.settings.find(s => s.key === "swing");
  assert.equal(s.summary(0), "");
  assert.notEqual(s.summary(1), "");
  // Turns play out the same, the computer's included, and a game begun before the setting carries on.
  let g = on, old = of({});
  delete old.swing;
  for (let n = 1; n < 7 && !g.done; n++) {
    const a = game.ai.decide(g, g.turn, "easy");
    g = game.act(g, g.turn, a, T0 + n * 1e5); old = game.act(old, old.turn, a, T0 + n * 1e5);
    const { swing, ...rest } = g;
    assert.equal(swing, 1);
    assert.deepEqual(rest, old);
  }
});

test("swinging aim: smooth, up first, from straight up to straight down and back", () => {
  assert.equal(swingAt(0), 0);
  assert.ok(swingAt(200) > 0, "up first");
  const all = Array.from({ length: SWING_MS + 1 }, (_, ms) => swingAt(ms));
  assert.equal(Math.max(...all), UP);
  assert.equal(Math.min(...all), -UP);
  assert.ok(all.every(Number.isInteger), "directions the rules take");
  for (let ms = 16; ms <= SWING_MS; ms++) assert.ok(Math.abs(all[ms] - all[ms - 16]) <= 6, "no jumps between frames");
  for (const ms of [0, 700, 2900]) assert.equal(swingAt(ms + SWING_MS), swingAt(ms));
});

// The guess for worm 0 of seat 0, and where the real thing went.
const guessed = (g, a, seed = 1) => {
  const w = world(g, landOf(g)), b = wormAt(w, 0, 0), before = JSON.stringify([w.worms, w.shots, w.seed]);
  const got = guess(w, b, shotOf(a), seed);
  assert.equal(JSON.stringify([w.worms, w.shots, w.seed]), before, "guessing changes nothing");
  return got;
};

test("swinging aim: the area holds the real landing, wind and all, without giving it away", () => {
  let exact = 0, n = 0;
  for (const w of WEAPON_KEYS.filter(charges)) for (const wind of [-MAX_WIND, 0, MAX_WIND]) for (const up of [40, 128, 200]) {
    const g = arena([[600], [100]], { wind }), a = { a: up, p: 50, ...(WEAPONS[w].fuse && { f: 3 }) };
    const next = fire(g, w, a), rec = { frames: [], events: [] };
    assert.ok(next, w);
    play(g, next.last, next.at, rec);
    const boom = rec.events.find(e => e.k === "boom");
    const { dots, area } = guessed(g, { w, ...a }, n++);
    assert.ok(dots.length > 1 && dots.length <= 24, w + " " + dots.length);
    if (!area || !boom) continue;
    const off = Math.hypot(boom.x - area.x, boom.y - area.y);
    assert.ok(off <= area.r, `${w} ${up} ${wind}: ${off} of ${area.r}`);
    if (off < area.r * .2) exact++;
    assert.ok(dots.every(([x, y]) => Math.hypot(x - boom.x, y - boom.y) > 0));
  }
  assert.ok(n > 9 && exact < n / 5, `${exact} of ${n} right on`);
});

test("swinging aim: guesses for the gun, the bat, off the map, and nothing to hit", () => {
  const g = arena([[600], [900]]), gun = WEAPON_KEYS.find(k => WEAPONS[k].kind === "ray");
  const hit = guessed(g, { w: gun, a: 0 });
  assert.ok(Math.hypot(hit.area.x - 900, hit.area.y - FLOOR) < hit.area.r + 12);
  const sky = guessed(g, { w: gun, a: UP });
  assert.equal(sky.area, null);
  assert.ok(sky.dots.length);
  assert.equal(guessed(g, { w: "bat", a: 0 }), null, "nobody in reach");
  const near = guessed(arena([[600], [618]]), { w: "bat", a: 60 });
  assert.ok(near.area && near.area.x > 640, "where the one hit comes down");
  // The same seed misses the same way, so the area glides with the aim.
  const at = up => guessed(g, { w: "bazooka", a: up, p: 50 }).area, [p, q] = [at(100), at(101)];
  assert.deepEqual(at(100), p);
  assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 25);
});

test("swinging aim: a guess is cheap enough for every frame", () => {
  const g = arena([[100], [1300]]), t = cpu();
  for (let i = 0; i < 100; i++) guessed(g, { w: "bazooka", a: 100 + i, p: 100 }, i);
  const took = cpu() - t;
  assert.ok(took < 1000, "100 guesses in " + Math.round(took) + " ms");
});

// ---- The keyboard and its guide ---------------------------------------------------------------------

const at = (w, more = {}) => ({ w, aiming: true, using: false, swing: false, firing: false, spot: false, ...more });
const lines = s => Object.fromEntries(guide(s).map(l => [l.id, l]));

test("every key does something, has a name and is in the guide or the how-to-play text", () => {
  const all = CONTROLS.flatMap(c => Object.entries({ ...c.keys, ...c.also }));
  assert.equal(all.length, Object.keys(KEYS).length, "no key is in two entries");
  for (const [k, what] of all) { assert.equal(KEYS[k], what); assert.equal(typeof DO[what], "function", `${k}: ${what}`); }
  for (const what of Object.keys(DO)) assert.ok(Object.values(KEYS).includes(what), `${what} has a key`);
  for (const c of [...CONTROLS, SKIP]) assert.ok(c.name.k, c.id);
  for (const c of CONTROLS) assert.ok(c.pad, `${c.id} is on the controller too`);
  // Each entry turns up beside some weapon.
  const seen = new Set(WEAPON_KEYS.flatMap(w => guide(at(w)).map(l => l.id)));
  assert.deepEqual(CONTROLS.map(c => c.id).filter(id => !seen.has(id)), []);
  // ...and in the rules, other keys for the same thing too.
  for (const c of CONTROLS) if (c.keys) assert.ok(keyList().includes(c.name.k.toLowerCase()), c.id);
  assert.match(keyList(), /<b>A D<\/b>/);
  assert.ok(game.rules.some(r => r.includes(keyList())));
});

test("the key guide follows the weapon", () => {
  for (const w of WEAPON_KEYS) {
    const l = lines(at(w)), W = WEAPONS[w];
    assert.equal(!!l.fuse, !!W.fuse, w);
    assert.equal(!!l.aim, aims(w), w);
    assert.equal(!!l.spot, targets(w), w);
    assert.equal(l.fire.off, targets(w), `${w}: nothing to fire at yet`);
    assert.equal(lines(at(w, { spot: true })).fire.off, false, w);
    assert.equal(/Hold/.test(l.fire.label.k), charges(w), w);
  }
  assert.ok(!lines(at("shotgun", { using: true })).switch, "the second shot is with the same weapon");
  assert.deepEqual(Object.keys(lines(at("bazooka", { aiming: false }))), ["walk", "jump", "flip", "end"], "getting away");
});

test("the key guide follows the swinging aim", () => {
  const off = lines(at("bazooka")), on = lines(at("bazooka", { swing: true }));
  assert.equal(off.aim.label.k, "Aim");
  assert.equal(on.aim.label.k, "Power");
  assert.notEqual(off.fire.label.k, on.fire.label.k);
  assert.ok(!lines(at("shotgun", { swing: true })).aim, "no power to set, and the aim swings by itself");
  const now = lines(at("bazooka", { swing: true, firing: true }));
  assert.ok(now.fire.on && now.walk.off && now.aim.off);
  assert.ok(!lines(at("bazooka", { firing: true })).aim.off, "without it the sight still moves as the power builds");
});

test("the guide draws every key as a cap, as a Mac names them on a Mac", () => {
  const html = guideHtml(at("grenade"));
  assert.match(html, /<kbd>1<\/kbd>–<kbd>5<\/kbd>/);
  assert.match(html, /Backspace/);
  assert.match(guideHtml(at("grenade"), true), /Delete/);
  assert.doesNotMatch(html, /undefined/);
});

test("shotgun: time running out before the second shot loses it", () => {
  const one = fire(arena([[500], [560]], { replays: 0 }), "shotgun", { a: 0 });
  assert.equal(one.left, 1);
  assert.equal(game.tick(one, one.until + 2499), null);
  const s = game.tick(one, one.until + 2500);
  assert.deepEqual([s.turn, s.phase, s.using, s.left], [1, "aim", null, 0]);
  assert.equal(hp(s, 1), 100 - WEAPONS.shotgun.dmg, "hit once");
});

test("getting away: no second weapon, only walking and ending the turn", () => {
  const s = fire(arena([[200], [1200]], { replays: 0 }), "bazooka", { a: 128, p: 60 });
  assert.deepEqual([s.phase, s.turn, s.done], ["retreat", 0, false]);
  for (const [w, a] of [["bazooka", { a: 0, p: 60 }], ["shotgun", { a: 0 }], ["dynamite", {}]]) {
    assert.equal(fire(s, w, a), null, w);
    assert.ok(fire({ ...s, phase: "aim", using: null }, w, a), `${w} would do on a turn of its own`);
  }
  const x = s.worms[0][0].x, e = end(s, [LEFT, 20]);
  assert.ok(e.worms[0][0].x < x);
  assert.deepEqual([e.turn, e.phase], [1, "aim"]);
});
