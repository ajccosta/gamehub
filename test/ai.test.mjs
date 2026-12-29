import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newGame } from "../src/games/chainpop/rules.js";
import { ai } from "../src/games/chainpop/ai.js";
import { loadNet, forward, netEvaluator } from "../src/ai/net.js";
import { CLASSES, FORCED, classify, accuracy, reviewMove, summary, topMoves } from "../src/ai/review.js";
import { places } from "../tools/lib.mjs";

// Positions searched instead of time, so a slow machine sees the same search.
const budget = nodes => ({ ms: Infinity, nodes });
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("a network computes its layers, and refuses features it wasn't trained on", () => {
  const net = loadNet({ features: ai.FEATURES, layers: [
    { in: 2, out: 2, act: "relu", w: [1, 0, 0, -1], b: [0, 0] },
    { in: 2, out: 1, act: "linear", w: [2, 3], b: [1] },
  ] });
  assert.equal(forward(net, [3, -2]), 1 + 2 * 3 + 3 * 2);
  assert.equal(forward(net, [-1, 5]), 1);
  assert.throws(() => netEvaluator(ai, { ...net, features: "chainpop-v0" }));
  assert.throws(() => loadNet({ layers: [{ in: 2, out: 1, act: "relu", w: [1], b: [0] }] }));
});

test("moves are classed by the winning chances they give away", () => {
  const e = loss => ({ legal: 5, played: 1, best: 2, loss });
  assert.equal(classify({ ...e(0.3), legal: 1 }), FORCED);
  assert.equal(classify({ ...e(0.3), played: 2 }), CLASSES[0]);
  assert.deepEqual([0.001, 0.01, 0.03, 0.08, 0.15, 0.5].map(l => classify(e(l)).id),
    ["best", "excellent", "good", "inaccuracy", "mistake", "blunder"]);
  assert.ok(accuracy(0) > 99.9 && accuracy(0.5) < 15 && accuracy(1) === 0);
});

test("reviewing finds the best move, and doesn't punish a slower win", () => {
  // Red (seat 0) can burst into blue's only blob and win now; a dot elsewhere still wins, a move later.
  const g = newGame(players(2), { size: 4 }, () => 0);
  g.turn = 0;
  for (const p of g.players) p.moved = true;
  g.cells[0] = { o: 0, n: 3 }; g.cells[1] = { o: 1, n: 1 }; g.cells[15] = { o: 0, n: 1 };
  const history = cell => ({ start: g, steps: [{ seat: 0, action: ai.action(cell), state: null }] });
  const won = reviewMove(ai, history(0), 0, budget(5000)), slower = reviewMove(ai, history(15), 0, budget(5000));
  assert.equal(classify(won).id, "best");
  assert.equal(slower.bestName, "A1");
  assert.ok(slower.loss < 0.01, `loss ${slower.loss}`);
  assert.equal(classify(slower).id, "best");
  const [red, blue] = summary([won, slower, null], [{}, {}]);
  assert.equal(red.moves, 2);
  assert.equal(blue.moves, 0);
});

test("the computer's top moves come best first, the winning move on top", () => {
  const g = newGame(players(2), { size: 4 }, () => 0);
  g.turn = 0;
  for (const p of g.players) p.moved = true;
  g.cells[0] = { o: 0, n: 3 }; g.cells[1] = { o: 1, n: 1 }; g.cells[15] = { o: 0, n: 1 };
  const pos = ai.encode(g), top = topMoves(ai, pos, { ...budget(5000), n: 3 });
  assert.equal(top.length, Math.min(3, ai.moves(pos).length));
  assert.equal(ai.describe(top[0].move, pos), "A1");
  for (let i = 1; i < top.length; i++) assert.ok(top[i - 1].value >= top[i].value);
});

test("places put the winner first, then whoever lasted longest", () => {
  assert.deepEqual(places(4, 2, { 0: 10, 1: 30, 3: 20 }), [3, 1, 0, 2]);
});

test("self-play, training and the arena run end to end", { timeout: 120000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), "gamehub-ai-"));
  try {
    const run = (tool, ...a) => execFileSync("node", [`tools/${tool}.mjs`, "--workers", "2", ...a], { encoding: "utf8" });
    run("selfplay", "--games", "6", "--player", "heuristic@d1", "--out", join(dir, "sp"));
    assert.ok(readdirSync(join(dir, "sp")).some(f => f.endsWith(".json")));
    const out = run("train", "--data", join(dir, "sp"), "--epochs", "1", "--hidden", "8", "--out", join(dir, "net.json"));
    assert.match(out, /saved/);
    const arena = run("arena", "--a", `net=${join(dir, "net.json")}@d1`, "--b", "random", "--games", "4");
    assert.match(arena, /A scores/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
