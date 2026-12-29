import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, moveTargets, placeSpots, placeable, actions, removePlayer, besieged, SETTINGS, BUGS } from "../src/games/hive/rules.js";
import { BUG_ART } from "../src/games/hive/art.js";
import hive from "../src/games/hive/index.js";

const players = () => [{ name: "A", color: "#e33" }, { name: "B", color: "#33e" }];
// A game in the middle: both queens down, the board as given ({"q,r": "0queen 1ant"}: seat and bug,
// bottom to top), seat `turn` to play.
function at(cells, turn = 0, settings = {}) {
  const g = newGame(players(), settings, 0);
  g.board = {};
  for (const [k, s] of Object.entries(cells)) g.board[k] = s.split(" ").map((p, n) => [Number(p[0]), p.slice(1), n]);
  for (const h of g.hand) h.queen = 0;
  g.turns = [5, 5];
  g.turn = turn;
  return g;
}
const sorted = a => [...a].sort();
const ctx = { mine: [0], you: i => i === 0 };

test("placing: the first piece in the middle, the second next to it, then only touching your own colour", () => {
  let g = newGame(players(), {}, 0);
  g.turn = 0;
  assert.deepEqual(placeSpots(g, 0), ["0,0"]);
  g = act(g, 0, { type: "place", bug: "spider", to: "0,0" });
  assert.equal(g.turn, 1);
  assert.equal(placeSpots(g, 1).length, 6);
  assert.equal(act(g, 1, { type: "place", bug: "ant", to: "2,0" }), null, "not touching the hive");
  g = act(g, 1, { type: "place", bug: "ant", to: "1,0" });
  const spots = placeSpots(g, 0);
  assert.ok(spots.includes("-1,0") && !spots.includes("1,-1") && !spots.includes("2,0"), spots.join(" "));
  assert.equal(act(g, 0, { type: "place", bug: "ant", to: "1,-1" }), null, "touches the other colour");
  assert.equal(act(g, 0, { type: "move", from: "0,0", to: "0,-1" }), null, "nothing moves before the queen is down");
});

test("the Queen Bee must be down by the fourth turn", () => {
  const g = newGame(players(), {}, 0);
  g.turn = 0; g.turns = [3, 3];
  g.board = { "0,0": [[0, "ant", 0]], "1,0": [[1, "ant", 0]] };
  assert.deepEqual(placeable(g, 0), ["queen"]);
  assert.ok(actions(g, 0).every(a => a.type === "place" && a.bug === "queen"));
  assert.equal(act(g, 0, { type: "place", bug: "ant", to: "-1,0" }), null);
  assert.ok(act(g, 0, { type: "place", bug: "queen", to: "-1,0" }));
});

test("one hive: a piece holding the hive together can't move", () => {
  const g = at({ "0,0": "0queen", "1,0": "0ant", "2,0": "1queen" });
  assert.deepEqual(moveTargets(g, 0, "1,0"), []);
  assert.ok(moveTargets(g, 0, "0,0").length > 0);
});

test("sliding: no squeezing through a gap closed on both sides", () => {
  // The queen at 0,0 is ringed on five sides; the sixth (0,1) is open but its gate is shut.
  const g = at({ "0,0": "0queen", "1,0": "1ant", "1,-1": "1ant", "0,-1": "1beetle", "-1,0": "1spider", "-1,1": "1queen", "1,1": "0ant" });
  assert.deepEqual(moveTargets(g, 0, "0,0"), []);
  // Open one side of the gate and she can get out, either way round.
  delete g.board["1,1"]; delete g.board["-1,1"];
  assert.deepEqual(sorted(moveTargets(g, 0, "0,0")), sorted(["0,1", "-1,1"]));
});

test("each bug moves its own way", () => {
  const line = { "0,0": "0queen", "1,0": "1queen", "2,0": "1ant" };
  // Grasshopper: over the line to the first gap.
  let g = at({ ...line, "-1,0": "0hopper" });
  assert.ok(moveTargets(g, 0, "-1,0").includes("3,0"));
  assert.ok(!moveTargets(g, 0, "-1,0").includes("1,0"));
  // Beetle: one step, onto the hive too; whatever it covers is pinned and its colour hidden.
  g = at({ ...line, "-1,0": "0beetle" });
  assert.ok(moveTargets(g, 0, "-1,0").includes("0,0"));
  g = act(g, 0, { type: "move", from: "-1,0", to: "0,0" });
  assert.deepEqual(g.board["0,0"].map(p => p[1]), ["queen", "beetle"]);
  assert.deepEqual(moveTargets(g, 1, "0,0"), [], "not theirs: the beetle on top is");
  // Spider: exactly three steps around the edge, either way.
  g = at({ ...line, "-1,0": "0spider" });
  assert.deepEqual(sorted(moveTargets(g, 0, "-1,0")), sorted(["2,-1", "1,1"]));
  // Ant: anywhere around the edge.
  g = at({ ...line, "-1,0": "0ant" });
  assert.equal(moveTargets(g, 0, "-1,0").length, 9);
  // Queen: one step.
  g = at({ "0,0": "0queen", "1,0": "1queen" });
  assert.deepEqual(sorted(moveTargets(g, 0, "0,0")), sorted(["1,-1", "0,1"]));
});

test("expansions: the Ladybug and the Mosquito, only when switched on", () => {
  assert.equal(newGame(players(), {}, 0).hand[0].ladybug, undefined);
  assert.equal(newGame(players(), { ladybug: 1 }, 0).hand[0].ladybug, 1);
  assert.deepEqual(SETTINGS.map(s => s.key), ["mosquito", "ladybug"]);
  // Ladybug: up onto 0,0, along the top to 1,0, then down beside it.
  let g = at({ "0,0": "0queen", "1,0": "1queen", "2,0": "1ant", "-1,0": "0ladybug" }, 0, { ladybug: 1 });
  assert.deepEqual(sorted(moveTargets(g, 0, "-1,0")), sorted(["2,-1", "1,-1", "0,1", "1,1"]));
  // Mosquito: next to a grasshopper it jumps; next to only a queen it steps.
  g = at({ "0,0": "0queen", "1,0": "1hopper", "-1,0": "0mosquito" }, 0, { mosquito: 1 });
  assert.ok(moveTargets(g, 0, "-1,0").includes("2,0") === false, "it doesn't touch the hopper");
  g = at({ "0,0": "0hopper", "1,0": "1queen", "0,1": "0mosquito" }, 0, { mosquito: 1 });
  const mq = moveTargets(g, 0, "0,1");
  assert.ok(mq.includes("0,-1"), "jumps like the grasshopper it touches: " + mq.join(" "));
});

test("surrounding a queen wins; both at once is a draw", () => {
  const ring = { "0,0": "1queen", "1,-1": "0ant", "0,-1": "0ant", "-1,0": "0spider", "-1,1": "0beetle", "0,1": "0hopper", "2,-1": "0queen" };
  let g = at(ring);
  assert.equal(besieged(g, 1), 5);
  g = act(g, 0, { type: "move", from: "2,-1", to: "1,0" });
  assert.ok(g.done);
  assert.equal(g.winner, 0);
  assert.deepEqual(hive.result(g).winners, [0]);
  assert.equal(act(g, 1, { type: "place", bug: "ant", to: "5,5" }), null);
});

test("a player with no move passes", () => {
  const g2 = at({ "0,0": "0queen", "1,0": "1queen", "2,0": "0ant" });
  for (const k of Object.keys(g2.hand[1])) g2.hand[1][k] = 0;
  // The queen at 1,0 holds the hive together: seat 1 can't move, so seat 0 goes again.
  const n2 = act(g2, 0, { type: "place", bug: "ant", to: "-1,0" });
  assert.equal(n2.last.passed, 1);
  assert.equal(n2.turn, 0);
  assert.match(hive.status(n2, ctx), /B can't move: passes/);
});

test("removePlayer, score and status", () => {
  const g = at({ "0,0": "0queen", "1,0": "1queen" });
  assert.equal(hive.score(g, 0), "queen 1/6");
  assert.match(hive.status(g, ctx), /place or move/);
  const r = removePlayer(g, 0);
  assert.ok(r.done);
  assert.equal(r.winner, 1);
  assert.match(hive.result(r).lines[0], /left/);
  assert.equal(hive.score(newGame(players(), {}, 0), 0), "");
});

test("every bug has a picture, and the card draws the queen", () => {
  for (const k of Object.keys(BUGS)) assert.ok(BUG_ART[k], k);
  assert.ok(hive.icon.includes(BUG_ART.queen));
});

test("one move that closes in both queens is a draw", () => {
  const g = at({ "0,0": "0queen", "1,0": "1queen", "1,-1": "0hopper", "0,-1": "0hopper", "-1,0": "0hopper", "-1,1": "0hopper",
    "2,0": "1hopper", "2,-1": "1hopper", "1,1": "1hopper", "-1,2": "0ant" });
  assert.deepEqual([besieged(g, 0), besieged(g, 1)], [5, 5]);
  const s = act(g, 0, { type: "move", from: "-1,2", to: "0,1" });
  assert.deepEqual([s.done, s.winner], [true, -1]);
  assert.deepEqual(hive.result(s).winners, []);
});

test("closing in your own queen gives the other player the win", () => {
  const g = at({ "0,0": "0queen", "1,-1": "1ant", "0,-1": "1ant", "-1,0": "1spider", "-1,1": "1beetle", "0,1": "1hopper", "-2,0": "1queen", "2,-1": "0ant" });
  const s = act(g, 0, { type: "move", from: "2,-1", to: "1,0" });
  assert.deepEqual([s.done, s.winner], [true, 1]);
  assert.deepEqual(hive.result(s).winners, [1]);
});

test("the Mosquito is a beetle while on top of the hive, and nothing next to only another Mosquito", () => {
  let g = at({ "0,0": "0queen 0mosquito", "1,0": "1queen", "2,0": "1ant" }, 0, { mosquito: 1 });
  assert.deepEqual(sorted(moveTargets(g, 0, "0,0")), sorted(["1,0", "1,-1", "0,-1", "-1,0", "-1,1", "0,1"]));
  g = at({ "0,0": "0queen", "1,0": "1queen", "2,0": "1mosquito", "3,0": "0mosquito" }, 0, { mosquito: 1 });
  assert.deepEqual(moveTargets(g, 0, "3,0"), []);
  g.board["2,0"][0][1] = "queen";
  assert.deepEqual(sorted(moveTargets(g, 0, "3,0")), sorted(["3,-1", "2,1"]));
});
