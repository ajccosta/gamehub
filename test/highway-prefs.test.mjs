import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { entries, folderOf, md5, SEEN, withInts } from "../src/games/highway/prefs.js";

const names = file => [...entries(file).keys()];
const bytes = s => [...new TextEncoder().encode(s)];
const HEAD = [...bytes("UnityPrf"), 0, 0, 1, 0, 0, 0, 16, 0];
const entry = (k, ...v) => [k.length, ...bytes(k), ...v];

test("md5 is md5, whatever the length", () => {
  for (let n = 0; n < 140; n++) {
    const s = "https://é.example/".repeat(9).slice(0, n);
    assert.equal(md5(s), createHash("md5").update(s).digest("hex"), String(n));
  }
});

test("the folder is the page's, without its name or what follows it", () => {
  assert.equal(folderOf("http://127.0.0.1:8785/race.html?a=https://x/y#z"), "/idbfs/965fdb1d19de4eac0f05ce21c06cf460");   // seen in a browser
  assert.equal(folderOf("https://a.b/gamehub/race.html"), "/idbfs/" + md5("https://a.b/gamehub"));
});

test("a first race starts with everything seen", () => {
  const file = withInts(null, SEEN);
  assert.deepEqual(names(file), Object.keys(SEEN));
  assert.deepEqual([...withInts(null, { ab: 258 })], [...HEAD, 2, 97, 98, 0xFE, 2, 1, 0, 0]);
  assert.equal(withInts(file, SEEN), null, "and nothing to do the next time");
});

test("what was saved stays as it was", () => {
  const long = "x".repeat(300);
  const old = Uint8Array.from([...HEAD, ...entry("n", 0xFE, 9, 0, 0, 0), ...entry("f", 0xFD, 0, 0, 128, 63), ...entry("s", 2, ...bytes("hi")),
    ...entry("l", 0x80, 44, 1, 0, 0, ...bytes(long)), ...entry("hints.seen", 0xFE, 0, 0, 0, 0)]);
  const now = withInts(old, SEEN);
  const same = old.length - 5;   // up to the last one's value
  assert.deepEqual([...now.subarray(0, old.length)], [...old.subarray(0, same), 0xFE, 1, 0, 0, 0]);
  assert.deepEqual(names(now), ["n", "f", "s", "l", "hints.seen", "tutorial.done", "whatsnew.seen"]);
  assert.equal(withInts(now, SEEN), null);
  assert.equal(withInts(Uint8Array.from([...HEAD, ...entry("a", 1, 65)]), { a: 1 }), null, "a text by that name isn't ours");
});

test("a file that can't be read is left alone", () => {
  const good = withInts(null, SEEN);
  for (const bad of [new Uint8Array(0), good.subarray(0, 10), good.subarray(0, good.length - 2), Uint8Array.from([...HEAD, ...entry("a", 0x90, 1)]), Uint8Array.from([...HEAD, 5, 97])])
    assert.equal(withInts(bad, SEEN), null);
});
