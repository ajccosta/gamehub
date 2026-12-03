// The C++ engine (tools/cpp/chainpop.cpp) must play, hash, score, describe (features) and search exactly like ai.js and
// search.js: positions from random games with every modifier go through both. Natively (skipped without g++) and as
// the WebAssembly build the browser runs (engine.wasm.js, from tools/cpp/build.sh).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ai } from "../src/games/chainpop/ai.js";
import { search, valueAt, newTable } from "../src/ai/search.js";
import { loadNet, netEvaluator } from "../src/ai/net.js";
import { pack, load } from "../src/games/chainpop/engine.js";
import { parallelSearch } from "../src/ai/parallel.js";

const SRC = new URL("../tools/cpp/chainpop.cpp", import.meta.url).pathname;
const compiler = ["g++", "clang++"].find(c => spawnSync(c, ["--version"]).status === 0);

const line = (p, depth) => pack(p, depth).join(" ");

// Positions from random games with every modifier. The moves come from a seed, but newGame deals the board with
// crypto randomness, so the positions differ from run to run.
function randomPositions(games, every = 0.25) {
  let seed = 7;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const positions = [];
  for (let g = 0; g < games; g++) {
    let pos = ai.encode(ai.training.newGame(rand, g % 4 === 0 ? 3 : 0));
    for (let ply = 0; ai.turn(pos) >= 0 && ply < 400; ply++) {
      if (rand() < every) positions.push(pos);
      const legal = ai.moves(pos);
      pos = ai.play(pos, legal[Math.floor(rand() * legal.length)]);
    }
    positions.push(pos);
  }
  return { positions, rand };
}

test("C++ engine matches ai.js and search.js", { skip: !compiler && "no C++ compiler" }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "chainpop-")), "chainpop");
  execFileSync(compiler, ["-std=c++17", "-O2", "-ffp-contract=off", "-pthread", "-o", bin, SRC]);
  const { positions } = randomPositions(60);
  // Every tenth position 4 deep, so the search reaches the late-move reductions (3 deep and more below the root).
  const depth = k => k % 10 ? 3 : 4, out = execFileSync(bin, ["trace"], { input: positions.map((p, k) => line(p, depth(k))).join("\n") + "\n", maxBuffer: 1 << 28 })
    .toString().trim().split("\n");
  assert.equal(out.length, positions.length);
  let searched = 0;
  positions.forEach((p, k) => {
    const [mv, hs, ev, fs, sr] = out[k].split("|").map(s => s.trim());
    const legal = ai.moves(p);
    assert.deepEqual(mv ? mv.split(" ").map(Number) : [], legal, "moves");
    assert.deepEqual(hs.split(" ").map(Number), ai.hash(p), "hash");
    ev.split(" ").map(Number).forEach((v, seat) => assert.ok(Math.abs(v - ai.evaluate(p, seat)) < 1e-12, `evaluate seat ${seat}`));
    const xs = fs.split(" ").map(Number), F = ai.FEATURE_NAMES.length;
    assert.equal(xs.length, F * p.P);
    for (let seat = 0; seat < p.P; seat++) { const js = ai.features(p, seat); xs.slice(seat * F, (seat + 1) * F).forEach((v, j) => assert.equal(Math.fround(v), js[j], `feature ${ai.FEATURE_NAMES[j]} seat ${seat}`)); }
    if (ai.turn(p) >= 0 && legal.length) {
      const r = search(ai, p, { maxDepth: depth(k), ms: Infinity, table: newTable(16) }), [m, v] = sr.split(" ").map(Number);
      assert.equal(m, r.move, "searched move");
      assert.ok(Math.abs(v - r.value) < 1e-6, "searched value");
      searched++;
    }
  });
  assert.ok(searched > 100);
});

test("the WebAssembly engine searches, values and loads networks like search.js", async () => {
  const E = await load(), { positions, rand } = randomPositions(12, 0.1);
  const json = { features: ai.FEATURES, layers: [
    { in: ai.FEATURE_NAMES.length, out: 6, act: "relu", w: Array.from({ length: 6 * ai.FEATURE_NAMES.length }, () => rand() - 0.5), b: [0.1, 0, 0, -0.1, 0, 0.2] },
    { in: 6, out: 1, act: "tanh", w: [0.5, -0.4, 0.3, 0.2, -0.1, 0.6], b: [0] },
  ] };
  const brains = [[undefined, undefined], [netEvaluator(ai, loadNet(json)), E.loadNet(json)]];
  const table = E.newTable(16);
  let searched = 0;
  try {
    positions.forEach((p, k) => {
      if (ai.turn(p) < 0 || !ai.moves(p).length) return;
      const [evaluate, net] = brains[k % 2], depth = 2, me = k % p.P, x = rand();
      const js = search(ai, p, { maxDepth: depth, ms: Infinity, evaluate, table: newTable(16) });
      const wasm = E.search(p, { maxDepth: depth, ms: Infinity, net });
      assert.equal(wasm.move, js.move, "searched move");
      assert.ok(Math.abs(wasm.value - js.value) < 1e-6, `searched value ${wasm.value} ${js.value}`);
      assert.equal(wasm.depth, js.depth);
      const hot = { maxDepth: 1, ms: Infinity, temperature: 0.1, rand: () => x };
      assert.equal(E.search(p, { ...hot, net, table }).move, search(ai, p, { ...hot, evaluate }).move, "temperature pick");
      const v = valueAt(ai, p, me, depth, { evaluate }), w = E.valueAt(p, me, depth, { net, table });
      assert.ok(Math.abs(v - w) < 1e-6, `valueAt ${v} ${w}`);
      searched++;
    });
  } finally { table.free(); }
  assert.ok(searched > 20, `${searched}`);
  assert.throws(() => E.loadNet({ ...json, features: "chainpop-v0" }));
});

test("the WebAssembly engine searched by several workers finds the same value", async () => {
  const E = await load(), { positions, rand } = randomPositions(12, 0.1);
  let searched = 0, split = 0;
  for (const [k, p] of positions.entries()) {
    if (ai.turn(p) < 0 || !ai.moves(p).length) continue;
    const one = E.search(p, { maxDepth: 4, ms: Infinity, reduce: false }), x = rand();
    // n workers' stand-ins, each with its own table as each worker has; grain 0 splits every node it can, the
    // others only where it pays (rarely, this shallow).
    for (const [n, grain] of [[1, undefined], [3, undefined], [3, 0]]) {
      const tables = Array.from({ length: n }, () => E.newTable(4));
      let jobs = 0;
      const searchers = tables.map(table => async (at, me, depth, o) => (jobs++, E.searchAt(at, me, depth, { ...o, table })));
      try {
        const r = await parallelSearch(ai, p, { maxDepth: 4, ms: Infinity, grain, minJob: grain === 0 ? 0 : undefined, reduce: false }, searchers);
        assert.ok(Math.abs(r.value - one.value) < 1e-6, `position ${k}, ${n} workers, grain ${grain}: ${r.value} ${one.value}`);
        assert.equal(r.depth, one.depth);
        if (grain === 0 && jobs > 4 * ai.moves(p).length) split++;
        const hot = { maxDepth: 1, ms: Infinity, temperature: 0.1, rand: () => x };
        assert.equal((await parallelSearch(ai, p, hot, searchers)).move, E.search(p, hot).move, "temperature pick");
      } finally { for (const t of tables) t.free(); }
    }
    searched++;
  }
  assert.ok(searched > 20 && split > 10, `${searched} searched, ${split} split below the root`);
});
