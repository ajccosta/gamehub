import { test } from "node:test";
import assert from "node:assert/strict";
import { links, deviceOf, inCall } from "../src/voice-mesh.js";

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
