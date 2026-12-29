import { test } from "node:test";
import assert from "node:assert/strict";
import {
  newGame, act, removePlayer, winners, total, pool, canPlace, reached,
  MAP, KNIGHTS, RES, IDLE_PENALTY,
} from "../src/games/charlatan/rules.js";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// rng that always returns 0 (seat 0 starts; every die shows RES[0]).
const zero = () => 0;
// rng that plays back faces by name, cycling.
const faces = (...names) => { let k = 0; return n => n === 6 ? RES.indexOf(names[k++ % names.length]) : 0; };
const start = (n = 2, st = { rounds: 3, penalty: 1 }) => newGame(players(n), st, zero);
const roadTo = at => MAP.roads.findIndex(([a, b]) => b === at || a === at);
const spotAt = (kind, value) => MAP.spots.findIndex(s => s.kind === kind && s.value === value);

// Sets this turn's dice directly, as if just rolled once.
function dice(g, ...names) {
  g.t.dice = names.concat(Array(6 - names.length).fill("gold")).slice(0, 6);
  g.t.rolls = 1;
  return g;
}

test("every game module has the hub interface", () => {
  for (const g of GAMES) for (const k of ["id", "name", "rules", "settings", "newGame", "act", "turnOf", "score", "status", "result", "removePlayer", "view"])
    assert.ok(g[k] !== undefined, `${g.id} is missing ${k}`);
});

test("map: roads form one network from the start, every spot is on it", () => {
  const all = { roads: MAP.roads.map(() => true) };
  const net = reached(all);
  for (const s of MAP.spots) assert.ok(net.has(s.at), s.at);
  for (const [a, b] of MAP.roads) assert.ok(MAP.points[a] && MAP.points[b]);
  assert.equal(KNIGHTS.length, 6);
});

test("roll: three rolls at most, kept dice stay", () => {
  let g = start();
  g = act(g, 0, { type: "roll" }, faces("ore", "grain", "wool", "lumber", "brick", "gold"));
  assert.deepEqual(g.t.dice, ["ore", "grain", "wool", "lumber", "brick", "gold"]);
  g = act(g, 0, { type: "keep", i: 0 });
  g = act(g, 0, { type: "roll" }, faces("gold"));
  assert.deepEqual(g.t.dice, ["ore", "gold", "gold", "gold", "gold", "gold"]);
  g = act(g, 0, { type: "roll" }, faces("wool"));
  assert.equal(g.t.rolls, 3);
  assert.equal(act(g, 0, { type: "roll" }), null);
  assert.equal(act(g, 0, { type: "keep", i: 1 }), null);
});

test("only the player whose turn it is can act", () => {
  const g = start();
  assert.equal(act(g, 1, { type: "roll" }), null);
  assert.equal(act(g, 0, { type: "end" }), null, "must roll before ending");
  assert.equal(act(g, 0, { type: "nonsense" }), null);
});

test("build: roads connect, settlements go in order, cost is paid", () => {
  let g = dice(start(), "lumber", "brick", "lumber", "brick", "wool", "grain");
  const p = () => g.players[0];
  const r1 = roadTo("v9");
  assert.ok(canPlace(p(), "road", r1));
  assert.ok(!canPlace(p(), "road", MAP.roads.findIndex(([a, b]) => a === "v6" && b === "v7")), "far road isn't connected");
  assert.ok(!canPlace(p(), "spot", spotAt("settlement", 3)), "no road to it yet");
  g = act(g, 0, { type: "build", kind: "road", id: r1 });
  assert.ok(g.players[0].roads[r1]);
  assert.equal(pool(g.t).lumber, 1);
  assert.ok(!canPlace(p(), "spot", spotAt("settlement", 4)), "4 before 3");
  g = act(g, 0, { type: "build", kind: "spot", id: spotAt("settlement", 3) });
  assert.ok(g);
  assert.equal(act(g, 0, { type: "roll" }), null, "no rolling after building");
  g = act(g, 0, { type: "end" });
  assert.deepEqual(g.players[0].scores, [4]);
  assert.equal(g.turn, 1);
});

test("can't build what you can't pay for", () => {
  const g = dice(start(), "lumber", "ore", "ore", "ore", "ore", "ore");
  assert.equal(act(g, 0, { type: "build", kind: "road", id: roadTo("v9") }), null);
});

test("idle turn costs the penalty (unless turned off)", () => {
  let g = act(start(), 0, { type: "roll" }, zero);
  g = act(g, 0, { type: "end" });
  assert.deepEqual(g.players[0].scores, [IDLE_PENALTY]);
  let h = act(start(2, { rounds: 3, penalty: 0 }), 0, { type: "roll" }, zero);
  h = act(h, 0, { type: "end" });
  assert.deepEqual(h.players[0].scores, [0]);
});

test("gold trade: two gold for any one resource", () => {
  let g = dice(start(), "lumber", "gold", "gold", "gold", "gold", "ore");
  assert.equal(act(g, 0, { type: "trade", res: "gold" }), null);
  g = act(g, 0, { type: "trade", res: "brick" });
  assert.equal(pool(g.t).gold, 2, "two of the four gold spent");
  g = act(g, 0, { type: "build", kind: "road", id: roadTo("v9") });
  assert.ok(g.players[0].roads[roadTo("v9")]);
});

test("knights: built in order, each stands in once", () => {
  let g = dice(start(), "ore", "wool", "grain", "ore", "wool", "grain");
  assert.equal(act(g, 0, { type: "build", kind: "knight", id: 1 }), null, "knight 2 before knight 1");
  g = act(g, 0, { type: "build", kind: "knight", id: 0 });
  g = act(g, 0, { type: "knight", k: 0 });
  assert.equal(pool(g.t).ore, 2);
  assert.equal(act(g, 0, { type: "knight", k: 0 }), null, "already used");
  g = act(g, 0, { type: "end" });
  assert.deepEqual(g.players[0].scores, [1]);
});

test("the last knight stands in for a resource of your choice", () => {
  let g = dice(start(), "ore");
  g.players[0].knights = KNIGHTS.map(() => true);
  assert.equal(act(g, 0, { type: "knight", k: 5 }), null, "needs a resource");
  g = act(g, 0, { type: "knight", k: 5, res: "wool" });
  assert.equal(pool(g.t).wool, 1);
});

test("rounds end the game; highest total wins", () => {
  let g = start(2, { rounds: 2, penalty: 1 });
  for (let k = 0; k < 4; k++) {
    g = act(g, g.turn, { type: "roll" }, zero);
    if (g.turn === 1) g.players[1].scores.push(5);
    g = act(g, g.turn, { type: "end" });
  }
  assert.ok(g.done);
  assert.deepEqual(winners(g), [1]);
  assert.equal(total(g.players[0]), -4);
});

test("a player leaving on their turn passes the dice and doesn't count as a round", () => {
  let g = start(3, { rounds: 2, penalty: 1 });
  g = removePlayer(g, 0);
  assert.equal(g.turn, 1);
  assert.equal(g.round, 1);
  for (let k = 0; k < 2; k++) { g = act(g, g.turn, { type: "roll" }, zero); g = act(g, g.turn, { type: "end" }); }
  assert.equal(g.round, 2);
  assert.equal(g.turn, 1);
  for (let k = 0; k < 2; k++) { g = act(g, g.turn, { type: "roll" }, zero); g = act(g, g.turn, { type: "end" }); }
  assert.ok(g.done);
  assert.ok(!winners(g).includes(0));
});

test("a roll can name the dice to keep, in one go", () => {
  let g = act(newGame(players(1), { rounds: 5, penalty: 1 }, zero), 0, { type: "roll" }, faces("ore", "gold", "wool"));
  g = act(g, 0, { type: "roll", keep: [true, false, true, false, false, false] }, faces("brick"));
  assert.deepEqual(g.t.dice, ["ore", "brick", "wool", "brick", "brick", "brick"]);
  assert.deepEqual(g.t.kept, [true, false, true, false, false, false]);
  assert.equal(act(g, 0, { type: "roll", keep: Array(6).fill(true) }, zero), null, "keeping all six leaves nothing to roll");
});

test("the same moves at the same times roll the same dice on every device", () => {
  const play = at => {
    let g = newGame(players(3), { rounds: 5, penalty: 1 }, at);
    for (let t = 1; t <= 3; t++) g = act(g, g.turn, { type: "roll" }, at + t * 1000);
    return g;
  };
  assert.deepEqual(play(1234), play(1234));
  assert.notDeepEqual(play(1234).t.dice, play(98765).t.dice);
});

test("art: every resource has a face, drawn the same in the game and on its card", async () => {
  const { FACES, face } = await import("../src/games/charlatan/art.js");
  for (const r of RES) {
    assert.ok(FACES[r], `no face for ${r}`);
    assert.ok(face(r).includes(FACES[r]));
  }
  assert.ok(FACES.any, "a face for knights that stand in for any resource");
  const card = GAMES.find(g => g.id === "charlatan").icon;
  for (const r of ["grain", "ore", "lumber"]) assert.ok(card.includes(FACES[r]), `card draws ${r} from FACES`);
});

test("trading gold isn't building: the turn still costs the penalty", () => {
  let g = act(dice(start(), "ore"), 0, { type: "trade", res: "brick" });
  g = act(g, 0, { type: "end" });
  assert.deepEqual(g.players[0].scores, [IDLE_PENALTY]);
});

test("a knight that stood in once can't again on a later turn", () => {
  let g = dice(start(), "wool");
  g.players[0].knights[0] = true;
  g = act(g, 0, { type: "knight", k: 0 });
  assert.equal(pool(g.t).ore, 1);
  g = act(g, 0, { type: "end" });
  g = act(act(g, 1, { type: "roll" }, zero), 1, { type: "end" });
  assert.equal(g.turn, 0);
  assert.equal(act(dice(g, "wool"), 0, { type: "knight", k: 0 }), null);
});

test("equal totals share the win, whatever somebody who left had", () => {
  let g = start(4);
  [[3, 4], [7], [5, 1], [30]].forEach((s, i) => { g.players[i].scores = s; });
  g = removePlayer(g, 3);
  assert.deepEqual(winners({ ...g, done: true }), [0, 1]);
});

test("the last player of the last round leaving on their turn ends the game", () => {
  let g = start(3, { rounds: 1, penalty: 1 });
  for (let k = 0; k < 2; k++) g = act(act(g, k, { type: "roll" }, zero), k, { type: "end" });
  assert.equal(g.turn, 2);
  assert.ok(!g.done);
  g = removePlayer(g, 2);
  assert.ok(g.done);
  assert.deepEqual(winners(g), [0, 1]);
});
