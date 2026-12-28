// The games' music: which part comes when (src/music-score.js), how it's played (src/music.js), the packed
// file (tools/music.mjs) and every game's own table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GAMES } from "../src/games/index.js";
import { loadAll } from "../src/games/load.js";
import { MARK, LEAD, RING, GAP, barOf, layout, after, endOf } from "../src/music-score.js";
import { sound, follow, startOf } from "../src/music.js";
import { readWav, writeWav, pack } from "../tools/music.mjs";
import game from "../src/games/corroios/index.js";
import { READY_MS } from "../src/games/corroios/rules.js";
await loadAll();

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ""} ${a} is not ${b}`);
const M = {
  bpm: 120, phrase: 4, first: "a",
  parts: { a: { bars: 8, gain: .5, every: 4, by: "up" }, up: { bars: 8, gain: 1, every: 8 }, b: { bars: 8, gain: 1 }, c: { bars: 8, gain: .6 } },
};
// The parts played when the game wants `wants(t)`, asked at each change: ["part@bar at", …]
function walk(m, wants, until) {
  const out = [];
  for (let now = { part: m.first, bar: 0, at: 0 }; now.at < until; now = after(m, now, wants(now.at), now.at)) out.push(`${now.part}${now.bar} ${now.at}`);
  return out;
}

test("a part goes round while it's wanted, and the way to another leads through its `by`", () => {
  assert.deepEqual(walk(M, () => "a", 40), ["a0 0", "a0 16", "a0 32"]);
  assert.deepEqual(walk(M, () => "b", 50), ["a0 0", "up0 8", "b0 24", "b0 40"]);
  assert.deepEqual(walk(M, () => "a", 1), ["a0 0"]);
});
test("changes are on a bar, no sooner than asked, and stay at the same place in the tune", () => {
  const b = { part: "b", bar: 0, at: 100 };
  assert.deepEqual(after(M, b, "c", 100.1), { part: "c", bar: 1, at: 102 });
  assert.deepEqual(after(M, b, "c", 102), { part: "c", bar: 1, at: 102 });
  assert.deepEqual(after(M, b, "c", 109), { part: "c", bar: 1, at: 110 });
  assert.deepEqual(after(M, b, "c", 115), { part: "c", bar: 0, at: 116 });
  assert.deepEqual(after(M, b, "c", 200), { part: "c", bar: 0, at: 116 }, "never past its end");
  const mid = { part: "c", bar: 3, at: 50 };
  near(endOf(M, mid), 60);
  assert.deepEqual(after(M, mid, "c", 51), { part: "c", bar: 0, at: 60 });
  assert.deepEqual(after(M, mid, "a", 51), { part: "a", bar: 0, at: 52 });
  assert.deepEqual(after(M, { part: "a", bar: 1, at: 50 }, "b", 51), { part: "up", bar: 0, at: 56 }, "after its fourth bar");
  assert.deepEqual(after(M, { part: "up", bar: 0, at: 50 }, "a", 51), { part: "a", bar: 0, at: 66 }, "the way up is played whole");
});

test("every game's table of music holds together", () => {
  const with_ = GAMES.filter(g => g.music);
  assert.ok(with_.some(g => g.id === "corroios"));
  for (const { id, music: m } of with_) {
    assert.ok(m.bpm > 30 && m.bpm < 300 && m.parts[m.first] && m.file.endsWith(".m4a"), id);
    for (const [k, p] of Object.entries(m.parts)) {
      assert.ok(Number.isInteger(p.bars) && p.gain > 0 && p.gain <= 1, `${id}.${k}`);
      assert.equal(p.bars % (p.every || 1), 0, `${id}.${k}`);
      assert.ok(!p.by || m.parts[p.by] && !m.parts[p.by].by, `${id}.${k}`);
    }
  }
});

test("Corroios: the intro until the first run, the main part while running, calmer in between and when out", () => {
  const T0 = 1766500000000, want = (g, mine, now) => game.music.want(g, { mine, now });
  const g = game.newGame([{ name: "A" }, { name: "B" }], { wins: 0 }, T0), copy = o => ({ ...structuredClone(g), ...o });
  assert.equal(want(g, [0], T0), "intro");
  assert.equal(want(g, [0], g.startAt + 1), "main");
  assert.equal(want(copy({ round: 2 }), [0], T0 + READY_MS / 2), "quiet");
  assert.equal(want(copy({ end: { at: 1, winner: 0 } }), [0], g.startAt + 9000), "quiet");
  const fallen = copy({}); fallen.p[0].out = 5;
  assert.equal(want(fallen, [0], g.startAt + 1), "quiet");
  assert.equal(want(fallen, [0, 1], g.startAt + 1), "main", "one of two here still runs");
  assert.equal(want(fallen, [], g.startAt + 1), "main", "watching");
  assert.equal(want(copy({ done: true }), [0], g.startAt + 9000), "intro");
});

// Web Audio as far as the player uses it, noting what it's told.
function deck() {
  const plays = [], param = log => ({ setValueAtTime: (v, t) => log.push([v, t]), linearRampToValueAtTime: (v, t) => log.push([v, t]) });
  const ac = {
    createGain() { const log = []; return { gain: param(log), log, connect: n => n }; },
    createBufferSource() { const s = { connect(n) { s.level = n; return n; }, start(...a) { s.started = a; }, stop(t) { s.stopped = t; } }; plays.push(s); return s; },
  };
  return { ac, plays };
}
test("each play starts exactly where the last one ends, from its place in the file", () => {
  const { ac, plays } = deck(), song = { m: M, buffer: {}, zero: .01 }, place = layout(M);
  let now = sound(ac, {}, song, { part: "a", bar: 0, at: 10 });
  assert.deepEqual(plays[0].started, [10, .01 + LEAD, 16 + RING]);
  now = follow(ac, {}, song, now, after(M, now, "a", 11));
  assert.equal(plays[0].stopped, undefined, "played to its end, it rings out by itself");
  near(plays[1].started[0], 26);
  now = follow(ac, {}, song, now, after(M, now, "b", 27));
  near(plays[2].started[0], 34); near(plays[2].started[1], .01 + place.up.at);
  near(plays[1].stopped, 34 + RING);
  assert.deepEqual(plays[1].level.log.slice(-2), [[.5, 34], [0, 34 + RING]], "left halfway, it fades as the next one starts");
});

test("a packed file has the knock and every part in its place, ringing on after its end", () => {
  const rate = 8000, bar = 2 * rate, tone = k => Float32Array.from({ length: bar * 2 }, (_, i) => .5 * Math.sin(2 * Math.PI * 100 * (k + 1) * (i >> 1) / rate + .7));
  const dir = mkdtempSync(join(tmpdir(), "music-"));
  try {
    const files = [0, 1].map(k => { const f = join(dir, `${k}.wav`); writeWav(f, rate, tone(k)); return f; });
    const data = pack(files.map(f => readWav(f).data), rate), m = { bpm: 120, parts: { a: { bars: 1 }, b: { bars: 1 } } }, L = layout(m);
    const left = data.filter((_, i) => i % 2 === 0);
    near(startOf({ sampleRate: rate, getChannelData: () => left }), 0, "knock");
    near(barOf(m), 2);
    near(L.b.at - L.a.at, 2 + GAP);
    for (const [k, id] of ["a", "b"].entries()) {
      const at = Math.round(L[id].at * rate), t = tone(k), scale = left[at] / t[0];
      for (const i of [0, 100, bar - 1]) assert.ok(Math.abs(left[at + i] - t[2 * i] * scale) < 1e-4, `${id} ${i}`);
      assert.ok(Math.abs(left[at + bar] - left[at + bar - 1]) < .1 && left.slice(at + bar, at + bar + 100).some(v => Math.abs(v) > .05), "rings on");
      assert.ok(Math.abs(left[at + bar + Math.round(RING * rate)]) < 1e-3, "and is over in time");
    }
  } finally { rmSync(dir, { recursive: true }); }
});
