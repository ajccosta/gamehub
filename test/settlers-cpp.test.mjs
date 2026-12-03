// The C++ engine (tools/cpp/settlers.cpp) must list, play, settle chance, hash, score, describe (features) and
// search exactly like ai.js and search.js: positions from random games of two to four players go through both.
// Natively (skipped without g++) and as the WebAssembly build the browser runs (engine.wasm.js, from tools/cpp/build.sh).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ai } from "../src/games/settlers/ai.js";
import { search, valueAt, newTable } from "../src/ai/search.js";
import { loadNet, netEvaluator } from "../src/ai/net.js";
import { pack, load } from "../src/games/settlers/engine.js";

const SRC = new URL("../tools/cpp/settlers.cpp", import.meta.url).pathname;
const compiler = ["g++", "clang++"].find(c => spawnSync(c, ["--version"]).status === 0);

// The numbers the C++ writes back for a position: pack's without the board (19 hexes, 9 ports, two numbers each).
const BOARD = [19, 19 + 2 * (19 + 9)];
const state = p => { const a = pack(p); return [...a.slice(0, BOARD[0]), ...a.slice(BOARD[1])].join(" "); };

// Positions from random games, each seen by the player on the move or, now and then, by another seat. Chance
// moves take an outcome by its odds.
function randomPositions(games, every = 0.1) {
  let seed = 11;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const positions = [];
  for (let g = 0; g < games; g++) {
    let pos = ai.encode(ai.training.newGame(rand, 2 + g % 3));
    for (let ply = 0; ai.turn(pos) >= 0 && ply < 1500; ply++) {
      const outcomes = ai.chance(pos);
      if (outcomes) {
        let x = rand(), k = 0;
        while (k < outcomes.length - 1 && (x -= outcomes[k][0]) > 0) k++;
        pos = outcomes[k][1];
      } else {
        pos = ai.viewAs(pos, rand() < 0.2 ? Math.floor(rand() * pos.P) : ai.turn(pos));
        const legal = ai.moves(pos);
        pos = ai.play(pos, legal[Math.floor(rand() * legal.length)]);
      }
      if (rand() < every) positions.push(pos);
    }
    positions.push(pos);
  }
  return { positions, rand };
}

test("C++ engine matches ai.js and search.js", { skip: !compiler && "no C++ compiler" }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "settlers-")), "settlers");
  execFileSync(compiler, ["-std=c++17", "-O2", "-ffp-contract=off", "-o", bin, SRC]);
  const { positions } = randomPositions(12);
  // Searched for the player on the move only; every eighth position 3 deep, so the late-move reductions come in.
  const depth = (p, k) => p.me !== ai.turn(p) ? 0 : k % 8 ? 2 : 3;
  const out = execFileSync(bin, ["trace"], { input: positions.map((p, k) => depth(p, k) + " " + pack(p).join(" ")).join("\n") + "\n", maxBuffer: 1 << 28 })
    .toString().trim().split("\n");
  assert.equal(out.length, positions.length);
  let searched = 0, chances = 0, played = 0;
  const nums = s => s ? s.split(" ").map(Number) : [];
  const states = s => s.split(";").map(x => x.trim()).filter(Boolean);
  positions.forEach((p, k) => {
    const [raw, ordered, hs, ev, fs, after, luck, sr] = out[k].split("|").map(s => s.trim());
    const legal = ai.moves(p);
    assert.deepEqual(nums(raw), legal, `moves at ${k}`);
    assert.deepEqual(nums(ordered), ai.order(p, legal.slice()), "ordered moves");
    assert.deepEqual(nums(hs), ai.hash(p), "hash");
    nums(ev).forEach((v, seat) => assert.ok(Math.abs(v - ai.evaluate(p, seat)) < 1e-12, `evaluate seat ${seat}: ${v} ${ai.evaluate(p, seat)}`));
    const xs = nums(fs), F = ai.FEATURE_NAMES.length;
    assert.equal(xs.length, F * p.P);
    for (let seat = 0; seat < p.P; seat++) { const js = ai.features(p, seat); xs.slice(seat * F, (seat + 1) * F).forEach((v, j) => assert.equal(Math.fround(v), js[j], `feature ${ai.FEATURE_NAMES[j]} seat ${seat}`)); }
    const ord = ai.order(p, legal.slice());
    assert.deepEqual(states(after), ord.map(m => state(ai.play(p, m))), `positions after each move at ${k}`);
    played += ord.length;
    const outcomes = ai.chance(p) || [];
    const got = states(luck).map(x => { const [pr, ...rest] = x.split(" "); return [Number(pr), rest.join(" ")]; });
    assert.deepEqual(got, outcomes.map(([pr, q]) => [pr, state(q)]), `chance outcomes at ${k}`);
    chances += outcomes.length;
    if (sr) {
      const r = search(ai, p, { maxDepth: depth(p, k), ms: Infinity, table: newTable(16) }), [m, v] = nums(sr);
      assert.equal(m, r.move, `searched move at ${k}`);
      assert.ok(Math.abs(v - r.value) < 1e-6, "searched value");
      searched++;
    }
  });
  assert.ok(searched > 100 && chances > 100 && played > 1000, `${searched} searched, ${chances} outcomes, ${played} moves played`);
});

test("the WebAssembly engine searches, values and loads networks like search.js", async () => {
  const E = await load(), { positions, rand } = randomPositions(4, 0.03);
  const json = { features: ai.FEATURES, layers: [
    { in: ai.FEATURE_NAMES.length, out: 6, act: "relu", w: Array.from({ length: 6 * ai.FEATURE_NAMES.length }, () => (rand() - 0.5) / 4), b: [0.1, 0, 0, -0.1, 0, 0.2] },
    { in: 6, out: 1, act: "tanh", w: [0.5, -0.4, 0.3, 0.2, -0.1, 0.6], b: [0] },
  ] };
  const brains = [[undefined, undefined], [netEvaluator(ai, loadNet(json)), E.loadNet(json)]];
  const table = E.newTable(16);
  let searched = 0;
  try {
    positions.forEach((p, k) => {
      if (ai.turn(p) < 0 || p.me !== ai.turn(p) || !ai.moves(p).length) return;
      const [evaluate, net] = brains[k % 2], depth = 2, me = k % p.P, x = rand();
      const js = search(ai, p, { maxDepth: depth, ms: Infinity, evaluate, table: newTable(16) });
      const wasm = E.search(p, { maxDepth: depth, ms: Infinity, net });
      assert.equal(wasm.move, js.move, "searched move");
      assert.ok(Math.abs(wasm.value - js.value) < 1e-6, `searched value ${wasm.value} ${js.value}`);
      assert.equal(wasm.depth, js.depth);
      assert.equal(wasm.nodes, js.nodes, "nodes");
      // A node budget stops both at the same place.
      const budget = { maxDepth: 6, ms: Infinity, nodes: 3000 };
      assert.equal(E.search(p, { ...budget, net }).move, search(ai, p, { ...budget, evaluate, table: newTable(16) }).move, "move on a node budget");
      const hot = { maxDepth: 1, ms: Infinity, temperature: 0.1, rand: () => x };
      assert.equal(E.search(p, { ...hot, net, table }).move, search(ai, p, { ...hot, evaluate }).move, "temperature pick");
      const v = valueAt(ai, p, me, depth, { evaluate }), w = E.valueAt(p, me, depth, { net, table });
      assert.ok(Math.abs(v - w) < 1e-6, `valueAt ${v} ${w}`);
      searched++;
    });
  } finally { table.free(); }
  assert.ok(searched > 20, `${searched}`);
  assert.throws(() => E.loadNet({ ...json, features: "settlers-v0" }));
});
