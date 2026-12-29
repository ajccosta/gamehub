import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, advance, removePlayer, net, SETTINGS, LOOKS } from "../src/games/telhado/rules.js";
import { DEAD_Y, DT, UP, CRUMBLE_AT, boxesOf, armOf } from "../src/games/telhado/physics.js";
import { ROOFS, WEAPONS, TWISTS, POT, H, W } from "../src/games/telhado/tables.js";
import { HATS, HELD, SHOTS, LOOKS as WALLS, SKIES, EFFECTS } from "../src/games/telhado/art.js";
import { SOUNDS } from "../src/games/telhado/sounds.js";
import telhado from "../src/games/telhado/index.js";

const T0 = 1e6;
const two = [{ name: "Ana", color: "#e8473f" }, { name: "Rui", color: "#2f7de1" }];
const plain = { target: 3, weapon: "pistol", roof: "terrace", twists: "none" };
const start = (settings = {}, players = two) => newGame(players, { ...plain, ...settings }, T0);
const hit = (g, seat, at, j, f, now = at) => act(g, seat, { t: "hit", at, j, f }, now) || g;
// Puts a body where it can't stay up and runs the fight on until the point is given.
function drop(g, seat) {
  const s = structuredClone(g);
  Object.assign(s.bodies[seat], { x: -30, y: H, vx: 0, vy: 100 });
  let out = s;
  for (let i = 0; i < 40 && !out.over; i++) out = advance(out, out.t + 50);
  return out;
}

test("a round starts with both on the roof, facing each other, and nobody can shoot before the start", () => {
  for (const roof of ROOFS) {
    let g = start({ roof: roof.id });
    assert.equal(g.roof, roof.id);
    assert.ok(g.bodies[0].x < g.bodies[1].x);
    assert.deepEqual(g.bodies.map(p => p.face), [1, -1]);
    g = hit(g, 0, T0 + 100, 0, 1);
    g = hit(g, 0, T0 + 600, 0, 0);
    g = advance(g, g.go);
    assert.equal(g.fx.some(e => e.k === "shot"), false);
    g = advance(g, g.go + 3000);
    assert.ok(!g.over, `someone left alone fell off ${roof.id}`);
  }
});

test("holding raises the arm; letting go shoots once, and not again before reloading", () => {
  let g = start();
  const at = g.go + 100;
  g = advance(hit(g, 0, at, 0, 1), at + 400);
  const arm = g.bodies[0].arm;
  assert.ok(arm > -1 && arm <= UP);
  g = advance(hit(g, 0, at + 500, 0, 0), at + 520);
  assert.equal(g.count, 1);
  assert.equal(g.shots[0].s, 0);
  assert.ok(g.shots[0].vx > 0, "it flies the way the shooter faces");
  g = hit(g, 0, at + 540, 0, 1);
  g = advance(hit(g, 0, at + 640, 0, 0), at + 700);
  assert.equal(g.count, 1, "still reloading");
});

test("a shot that hits pushes the other one away", () => {
  for (const w of WEAPONS) {
    const g = structuredClone(advance(start({ weapon: w.id }), T0 + 1600)), q = g.bodies[1], m = armOf(g.bodies[0]);
    g.shots.push({ n: 99, s: 0, k: w.id, x: q.x - 14, y: q.y, vx: w.speed, vy: 0, b: 0, at: g.t });
    assert.ok(m);
    const s = advance(g, g.t + 100);
    assert.ok(s.fx.some(e => e.k === "hit" && e.s === 1), `${w.id} hit nothing`);
    assert.ok(s.bodies[1].vx > q.vx + 5, `${w.id} pushed nobody`);
  }
});

test("jumping goes up, and only a new press jumps again", () => {
  let g = start();
  const at = g.go + 200;
  g = advance(hit(g, 0, at, 1, 0), at + 150);
  assert.ok(g.bodies[0].y < start().bodies[0].y - 5);
  assert.equal(advance(g, at + 3000).fx.filter(e => e.k === "jump" && e.s === 0).length, 0);
});

test("whoever falls gives the other a point; the next round changes the roof and the weapon", () => {
  let g = drop(start({ roof: "any", weapon: "any" }), 0);
  assert.deepEqual(g.score, [0, 1]);
  assert.equal(g.over.to, 1);
  const { roof, weapon, round } = g;
  g = advance(g, g.t + 2000);
  assert.equal(g.round, round + 1);
  assert.notEqual(g.roof, roof);
  assert.notEqual(g.weapon, weapon);
  assert.ok(!g.over);
});

test("first to the target wins, and the result names them", () => {
  let g = start();
  for (let i = 0; i < 3; i++) { g = drop(g, 1); g = advance(g, g.t + 2000); }
  assert.ok(g.done);
  assert.equal(g.winner, 0);
  assert.equal(g.score[0], 3);
  assert.deepEqual(telhado.result(g).winners, [0]);
  let other = start();
  for (let i = 0; i < 3; i++) { other = drop(other, 0); other = advance(other, other.t + 2000); }
  assert.match(telhado.result(other).lines[0], /3$/, "the winner's line comes first");
  assert.equal(act(g, 0, { t: "hit", at: g.t, j: 1, f: 0 }, g.t), null);
});

test("both down in the same instant: no point", () => {
  const s = structuredClone(start());
  for (const p of s.bodies) Object.assign(p, { y: DEAD_Y + 5, vy: 10 });
  const g = advance(s, s.t + DT);
  assert.equal(g.over.to, -1);
  assert.deepEqual(g.score, [0, 0]);
});

test("a roof crumbles from its ends when nobody falls, so a round always ends", () => {
  const g = start(), late = { ...g, t: g.go + CRUMBLE_AT + 8000 };
  const wide = s => Math.max(...boxesOf(s).map(b => b.x + b.w)) - Math.min(...boxesOf(s).map(b => b.x));
  assert.ok(wide(late) < wide(g) - 40);
  assert.ok(advance(g, g.go + CRUMBLE_AT + 30000).round > 1 || advance(g, g.go + CRUMBLE_AT + 30000).over);
});

test("devices that hear the presses in another order work out the same fight", () => {
  const hits = [];
  for (let i = 0; i < 30; i++) hits.push({ seat: i % 2, at: T0 + 1500 + i * 85, j: i % 4 < 2 ? 1 : 0, f: i % 3 ? 1 : 0 });
  const play = order => { let g = start({ twists: "all", weapon: "any", roof: "any" }); for (const h of order) g = hit(g, h.seat, h.at, h.j, h.f, T0 + 2700); return advance(g, T0 + 6000); };
  assert.deepEqual(play(hits), play([...hits].reverse()));
});

test("the host only folds in what is old enough, and a press after that still counts", () => {
  let g = start();
  assert.equal(tick(g, T0 + 1200), null);
  g = tick(g, T0 + 4000);
  assert.ok(g.t <= T0 + 3000);
  assert.ok(act(g, 0, { t: "hit", at: T0 + 3300, j: 1, f: 0 }, T0 + 4000));
});

test("one player gets a computer; someone who leaves hands over to one", () => {
  const g = start({}, two.slice(0, 1));
  assert.deepEqual(g.robot, [false, true]);
  assert.equal(act(g, 1, { t: "hit", at: g.go, j: 1, f: 0 }, g.go), null);
  const left = removePlayer(start(), 1, T0 + 2000);
  assert.deepEqual(left.robot, [false, true]);
  assert.ok(left.players[1].out);
});

test("bad settings and actions are refused", () => {
  const g = newGame(two, { target: 99, weapon: "x", roof: 7 }, T0);
  assert.equal(g.target, 5);
  for (const a of [null, {}, { t: "hit" }, { t: "hit", at: "x", j: 1, f: 0 }, { t: "nope" }]) assert.equal(act(g, 0, a, T0), null);
  assert.equal(act(g, 5, { t: "robot" }, T0), null);
});

test("state is plain JSON", () => {
  const g = advance(start({ twists: "all" }), T0 + 5000);
  assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
});

// A new entry in a table needs its picture; this says which one is missing.
test("every rooftop, weapon and effect has its picture, and every weapon its sound", () => {
  assert.equal(LOOKS, HATS.length);
  assert.equal(SKIES.length, 4);
  for (const w of WEAPONS) { assert.ok(HELD[w.id], w.id); assert.ok(SHOTS[w.shot], w.id); }
  assert.ok(SHOTS.pot && POT.id === "pot");
  for (const roof of ROOFS) for (const b of boxesOf({ ...start({ roof: roof.id }) })) assert.ok(WALLS[b.look.look], roof.id);
  for (const k of ["shot", "hit", "jump", "land", "spring", "chip", "bounce", "blast"]) assert.ok(EFFECTS[k], k);
  for (const w of WEAPONS) {
    const s = { ...start(), fx: [{ k: "shot", at: T0, x: 0, y: 0, s: 0, w: w.id, a: 1, b: 0 }] };
    assert.ok(Object.values(SOUNDS).some(e => e.each(s).includes(T0)), `${w.id} is silent`);
  }
});

test("the lobby's choices list every entry of the tables", () => {
  for (const [key, table] of [["weapon", WEAPONS], ["roof", ROOFS]]) assert.deepEqual(SETTINGS.find(s => s.key === key).options().map(o => o[0]), ["any", ...table.map(e => e.id)]);
  assert.ok(TWISTS.length >= 5 && W > H);
});

test("the other one falling too, after the point, gives no second one", () => {
  const g = drop(start(), 0);
  Object.assign(g.bodies[1], { y: DEAD_Y + 5, vy: 10 });
  const s = advance(g, g.t + 100);
  assert.deepEqual(s.score, [0, 1]);
  assert.equal(s.over.to, 1);
});

test("losing to the computer: nobody at the table wins", () => {
  let g = start({}, two.slice(0, 1));
  for (let i = 0; i < 3; i++) { g = drop(g, 0); g = advance(g, g.t + 2000); }
  assert.deepEqual([g.done, g.winner, g.score], [true, 1, [0, 3]]);
  assert.deepEqual(telhado.result(g).winners, []);
  assert.equal(telhado.result(g).title, "The computer wins");
});

test("round after round: twists never or always as chosen, never the same twice running, and a chosen roof and weapon stay", () => {
  const rounds = twists => {
    const seen = [];
    for (let g = start({ target: 10, twists }), i = 0; i < 9; i++) {
      seen.push(g.twist);
      assert.deepEqual([g.roof, g.weapon, g.round], ["terrace", "pistol", seen.length]);
      g = drop(g, 0); g = advance(g, g.t + 2000);
    }
    return seen;
  };
  assert.deepEqual(rounds("none"), Array(9).fill(undefined));
  const all = rounds("all");
  assert.ok(all.every(id => TWISTS.some(t => t.id === id)), all.join());
  assert.ok(all.every((id, i) => id !== all[i - 1]), all.join());
});
