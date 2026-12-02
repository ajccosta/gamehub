// The C++ engine (tools/cpp/chainpop.cpp) must play, hash, score, describe (features) and search exactly like ai.js and
// search.js: positions from random games with every modifier go through both. Skipped without g++.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ai } from "../src/games/chainpop/ai.js";
import { search, newTable } from "../src/ai/search.js";

const SRC = new URL("../tools/cpp/chainpop.cpp", import.meta.url).pathname;
const compiler = ["g++", "clang++"].find(c => spawnSync(c, ["--version"]).status === 0);

function line(p, depth) {
  const head = [p.size, p.popAt, p.P, p.turn, p.winner, p.drops, p.moves, p.ring, p.shrinkAt,
    +p.wrap, +p.bombs, +p.gold, +p.fort, +p.shrink, +p.swapped, depth];
  const cells = [], seats = [];
  for (let i = 0; i < p.N; i++) cells.push(p.o[i], p.n[i], p.t[i]);
  for (let k = 0; k < p.P; k++) seats.push(p.moved[k], p.out[k], p.first[k], p.firstAt[k], p.turns[k], p.skipped[k]);
  return [...head, ...cells, ...seats].join(" ");
}

test("C++ engine matches ai.js and search.js", { skip: !compiler && "no C++ compiler" }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "chainpop-")), "chainpop");
  execFileSync(compiler, ["-std=c++17", "-O2", "-pthread", "-o", bin, SRC]);
  let seed = 7;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const positions = [];
  for (let g = 0; g < 60; g++) {
    let pos = ai.encode(ai.training.newGame(rand, g % 4 === 0 ? 3 : 0));
    for (let ply = 0; ai.turn(pos) >= 0 && ply < 400; ply++) {
      if (rand() < 0.25) positions.push(pos);
      const legal = ai.moves(pos);
      pos = ai.play(pos, legal[Math.floor(rand() * legal.length)]);
    }
    positions.push(pos);
  }
  const depth = 3, out = execFileSync(bin, ["trace"], { input: positions.map(p => line(p, depth)).join("\n") + "\n", maxBuffer: 1 << 28 })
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
      const r = search(ai, p, { maxDepth: depth, ms: Infinity, table: newTable(16) }), [m, v] = sr.split(" ").map(Number);
      assert.equal(m, r.move, "searched move");
      assert.ok(Math.abs(v - r.value) < 1e-6, "searched value");
      searched++;
    }
  });
  assert.ok(searched > 100);
});
