import { test } from "node:test";
import assert from "node:assert/strict";
import { fileName, wayFor } from "../src/save.js";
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
