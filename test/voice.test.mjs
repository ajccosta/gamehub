import { test } from "node:test";
import assert from "node:assert/strict";
import { links, deviceOf, inCall } from "../src/voice-mesh.js";
import { RANGE, LIMIT, limitTrim, volumeKey, volumeOf, withVolume, gainOf } from "../src/voice-volume.js";

test("seats map to the device they're played from", () => {
  assert.equal(deviceOf({ ctrl: "host" }), "host");
  assert.equal(deviceOf({ ctrl: "local-2" }), "host");
  assert.equal(deviceOf({ ctrl: "ab12cd34" }), "ab12cd34");
  assert.equal(deviceOf({ ctrl: "ai-1", ai: { level: 2 } }), null);
});

test("every pair of devices in voice chat holds exactly one call", () => {
  const voice = { host: { peer: "room-ABCDE", mic: true }, a: { peer: "p-zz", mic: false }, b: { peer: "p-aa", mic: true }, c: { peer: "p-mm" } };
  const rings = new Set();
  for (const me of Object.keys(voice)) {
    const ls = links(voice, me);
    assert.equal(ls.length, 3);
    assert.ok(ls.every(l => l.token !== me));
    for (const l of ls) if (l.dial) rings.add([voice[me].peer, l.peer].sort().join(" "));
  }
  assert.equal(rings.size, 6);
  // Both ends agree on who rings.
  for (const me of Object.keys(voice)) for (const l of links(voice, me)) {
    const back = links(voice, l.token).find(x => x.token === me);
    assert.equal(back.dial, !l.dial);
  }
  assert.equal(links(voice, "a").find(l => l.token === "b").mic, true);
});

test("a device not in voice chat calls nobody, and nobody lists a stale twin of itself", () => {
  assert.deepEqual(links({ a: { peer: "x" } }, "b"), []);
  assert.deepEqual(links(undefined, "a"), []);
  assert.deepEqual(links({ a: { peer: "x" }, b: { peer: "x" }, c: null }, "a"), []);
});

test("a call lists the others in it, whoever started it first", () => {
  const voice = { host: { peer: "room-ABCDE", since: 30 }, a: { peer: "p-zz", since: 10 }, b: { peer: "p-aa", since: 20 } };
  assert.deepEqual(inCall(voice, "b"), ["a", "host"]);
  assert.deepEqual(inCall(voice, "c"), ["a", "b", "host"]);
  assert.deepEqual(inCall({}, "a"), []);
  assert.deepEqual(inCall(null, "a"), []);
});

test("each person's volume is remembered by name, and 100% isn't kept", () => {
  assert.equal(volumeKey("  Ana "), "ana");
  let map = withVolume({}, "Ana", 1.5);
  assert.deepEqual(map, { ana: 1.5 });
  assert.equal(volumeOf(map, "ANA"), 1.5);
  assert.equal(volumeOf(map, "Bea"), 1);
  assert.equal(volumeOf(undefined, "Ana"), 1);
  assert.equal(volumeOf({ ana: 9 }, "Ana"), 1);     // out of range reads as the default
  assert.equal(volumeOf({ ana: "x" }, "Ana"), 1);
  const before = map;
  map = withVolume(map, "ana", 1);
  assert.deepEqual(map, {});
  assert.deepEqual(before, { ana: 1.5 });           // a new object each time
  assert.deepEqual(withVolume({}, "Ana", 7), { ana: RANGE.max });
  assert.deepEqual(withVolume({}, "Ana", -1), { ana: 0 });
  assert.deepEqual(withVolume({ ana: 2 }, "  ", 0.5), { ana: 2 });
});

test("only the most recently set volumes are kept", () => {
  let map = {};
  for (let i = 0; i < 100; i++) map = withVolume(map, "p" + i, 0.5);
  assert.equal(Object.keys(map).length, 60);
  assert.equal(volumeOf(map, "p99"), 0.5);
  assert.equal(volumeOf(map, "p0"), 1);
  map = withVolume(map, "p40", 1.2);                // setting again makes it the newest
  map = withVolume(map, "new", 0.3);
  assert.equal(volumeOf(map, "p40"), 1.2);
});

test("a voice plays at its own volume, and not at all when muted", () => {
  assert.equal(gainOf({}), 1);
  assert.equal(gainOf({ person: 1.5 }), 1.5);
  assert.equal(gainOf({ person: 1.5, muted: true }), 0);
  assert.equal(gainOf({ person: -1 }), 0);
});

test("the limiter keeps the loudest settings short of full scale and leaves ordinary sound alone", () => {
  const db = x => 20 * Math.log10(x), { threshold, ratio } = LIMIT;
  const makeup = -0.6 * (threshold - threshold / ratio);
  assert.ok(Math.abs(makeup + db(limitTrim(LIMIT))) < 1e-9);
  // A full-scale voice turned up all the way (the microphone at 3, the person and the call at 2 each).
  const out = threshold + (db(3 * 2 * 2) - threshold) / ratio;
  assert.ok(out < -1, `${out} dB`);
});
