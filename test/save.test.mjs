import { test } from "node:test";
import assert from "node:assert/strict";
import { fileName, wayFor, readyFile, shareFile } from "../src/save.js";
import { withDrawing } from "../src/games/rabisco/album.js";

test("a picture's file name keeps its word and nothing a file system refuses", () => {
  assert.equal(fileName("pão de ló"), "pão-de-ló.png");
  assert.equal(fileName(" ../a:b?\\c "), "a-b-c.png");
  assert.equal(fileName("…"), "picture.png");
});

test("iPhones and iPads share a picture, the app keeps it, everything else downloads it", () => {
  const on = (agent, more = {}) => wayFor({ app: false, agent, touches: 0, share: true, ...more });
  assert.equal(on("iPhone"), "share");
  assert.equal(on("iPhone", { share: false }), "download");
  assert.equal(on("Macintosh", { touches: 5 }), "share");
  assert.equal(on("Macintosh"), "download");
  assert.equal(on("Android", { touches: 5 }), "download");
  assert.equal(on("Android", { app: true }), "app");
});

test("the album keeps each turn's drawing once, in order, for one game", () => {
  const d = (turn, ops = ["b1aaaa"]) => ({ turn, word: `w${turn}`, ops });
  let a = withDrawing(null, "g", d(1));
  a = withDrawing(a, "g", d(0));
  a = withDrawing(a, "g", d(1, ["b1aaaa", "c1aaaa"]));
  assert.deepEqual(a.list.map(x => [x.turn, x.ops.length]), [[0, 1], [1, 2]]);
  assert.equal(withDrawing(a, "g", d(2, [])).list.length, 2);
  assert.deepEqual(withDrawing(a, "h", d(0)).list.map(x => x.turn), [0]);
});

test("a file is made ready to share under a kind that browsers share", async () => {
  const f = readyFile(new Blob(['{"v":2}']), "swings-K7QM", "json");
  assert.deepEqual([f.name, f.type], ["swings-K7QM.txt", "text/plain"]);
  assert.deepEqual(JSON.parse(await f.text()), { v: 2 });
  const film = readyFile(new Blob(["x"]), "film", "mp4", "video/mp4");
  assert.deepEqual([film.name, film.type], ["film.mp4", "video/mp4"]);
});

test("sharing asks the browser at once, takes no for an answer, and saves where it can't", async () => {
  const f = readyFile(new Blob(["{}"]), "a", "json");
  const go = async (nav, keep = () => {}) => { let kept = 0; const what = await shareFile(f, nav, x => { kept++; keep(x); }); return [what, kept]; };
  const throwing = name => ({ canShare: () => true, share: async () => { throw Object.assign(new Error(), { name }); } });
  let asked = false;
  const sent = shareFile(f, { canShare: d => d.files[0] === f, share: async () => { asked = true; } });
  assert.ok(asked, "asked within the tap");
  assert.equal(await sent, "shared");
  assert.deepEqual(await go(throwing("AbortError")), ["closed", 0]);
  assert.deepEqual(await go(throwing("InvalidStateError")), ["closed", 0]);
  assert.deepEqual(await go(throwing("NotAllowedError")), ["saved", 1]);
  assert.deepEqual(await go({ canShare: () => false }), ["saved", 1]);
  assert.deepEqual(await go({}), ["saved", 1]);
  assert.deepEqual(await go({}, () => { throw new Error("no room"); }), ["failed", 1]);
});
