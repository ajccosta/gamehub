import { test } from "node:test";
import assert from "node:assert/strict";
import { kindFor, sizeOf, takenAt, MOST } from "../src/games/tabletennis/film.js";
import { named } from "../src/games/tabletennis/recorder.js";

test("films are mp4 where the browser can, webm where it can't, and none where it can neither", () => {
  assert.equal(kindFor(() => true)[0], "mp4");
  assert.deepEqual(kindFor(t => t.startsWith("video/webm")), ["webm", "video/webm;codecs=vp8"]);
  assert.equal(kindFor(() => false), null);
});

test("a film is small, even in both sizes, and keeps the picture's shape", () => {
  assert.deepEqual(sizeOf(640, 480), { w: 640, h: 480 });
  assert.deepEqual(sizeOf(1920, 1080), { w: 640, h: 360 });
  assert.deepEqual(sizeOf(480, 640), { w: 480, h: 640 });
  const { w, h } = sizeOf(1001, 333);
  assert.equal(w % 2 + h % 2, 0);
  assert.ok(MOST < 64e6, "WhatsApp's limit for a video");
});

test("the strip says when the picture was taken, not when it was drawn", () => {
  assert.equal(takenAt(5000, 900, { captureTime: 860 }), 4960);
  assert.equal(takenAt(5000, 900, undefined), 5000);
  assert.equal(takenAt(5000, 900, { captureTime: 950 }), 5000, "not from the future");
  assert.equal(takenAt(5000, 90000, { captureTime: 1 }), 5000, "nor on another clock");
});

test("files that go together carry the same letters", () => {
  assert.match(named("table-tennis", ["K7QM"]), /^table-tennis-K7QM-\d{4}-/);
  assert.match(named("table-tennis-film", ["K7QM", "AB23"]), /^table-tennis-film-K7QM-AB23-\d{4}-/);
});
