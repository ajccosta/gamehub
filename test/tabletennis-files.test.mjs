import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { files, heardPhone, isRecording, finished, MOST } from "../src/games/tabletennis/files.js";
import { minute, BIG, KINDS } from "../src/games/tabletennis/record.js";
import { readings } from "../src/games/tabletennis/simulate.js";
import { zipEntry, zipOf } from "../src/zip.js";

test("the big screen takes a recording only from a phone that said it records", () => {
  globalThis.document = { createElement: () => ({}) };          // a page that can save
  try {
    const about = { kind: "guided", id: "K7QM" };
    assert.equal(files.takes(0, about, 1000), false, "never heard of");
    heardPhone(0, "K7QM", 0);
    assert.equal(files.takes(0, about, 1000), false, "not recording");
    heardPhone(0, "K7QM", 1);
    assert.equal(files.takes(0, about, 1000), true);
    assert.equal(files.takes(1, about, 1000), false, "another seat");
    for (const a of [null, {}, { ...about, id: "AB23" }, { ...about, id: "../x" }, { ...about, kind: "constructor" }]) assert.equal(files.takes(0, a, 1000), false);
    assert.equal(files.takes(0, about, MOST + 1), false);
  } finally { delete globalThis.document; }
});

test("a whole game that came lets a film of it end, once no phone is recording any more", async () => {
  globalThis.document = { createElement: () => ({}) };
  try {
    assert.ok(BIG + 1e6 < MOST, "what a phone stops at is still taken here");
    const since = performance.now() - 1, about = { kind: "whole", id: "K7QM" }, d = { ...minute([["a", 1, 0, 0, 0]], [1, 0, 0], {}), id: "K7QM" };
    heardPhone(0, "K7QM", 1);
    assert.equal(await files.took(0, about, new Blob([JSON.stringify(d)])), true);
    assert.equal(finished(since), false, "it still says it has something");
    heardPhone(0, "K7QM", 0);
    assert.equal(finished(since), true);
    assert.equal(finished(performance.now() + 1), false, "of a film begun later");
    assert.equal(new Set(Object.values(KINDS).map(k => k.file)).size, Object.keys(KINDS).length);
  } finally { delete globalThis.document; }
});

test("what came has to be a recording, of that phone", () => {
  const d = { ...minute([["a", 1, 0, 0, 0]], [1, 0, 0], {}), id: "K7QM" };
  assert.ok(isRecording(d, "K7QM"));
  for (const x of [null, 3, [], { ...d, v: 9 }, { ...d, id: "AB23" }, { ...d, readings: [] }, { ...d, readings: {} }]) assert.ok(!isRecording(x, "K7QM"));
});

test("tools/swings.mjs reads every recording in the zip", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zip-")), one = JSON.stringify(minute(readings([{ at: 500 }], { from: 0, until: 3000, seed: 1 }), [1, 0, 0], { hit: 1 }));
  try {
    const zip = zipOf([await zipEntry("a.json", new Blob([one])), await zipEntry("film.webm", new Blob(["x"], { type: "video/webm" })), await zipEntry("b.json", new Blob([one]))]);
    writeFileSync(join(dir, "a.zip"), Buffer.from(await zip.arrayBuffer()));
    const said = execFileSync(process.execPath, ["tools/swings.mjs", join(dir, "a.zip")], { encoding: "utf8" });
    assert.deepEqual(said.match(/===== .*/g), ["===== a.json", "===== b.json"]);
    assert.equal(said.match(/in the game: \{"hit":1\}/g).length, 2);
  } finally { rmSync(dir, { recursive: true }); }
});
