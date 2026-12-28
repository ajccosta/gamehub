import test from "node:test";
import assert from "node:assert/strict";
import { LONGEST, makeModem, WAYS } from "../src/nearby/sound/modem.js";
import { protect, recover } from "../src/nearby/sound/code.js";
import { MOST } from "../soundlink/link.js";
import { makePath, makeRandom, PLACES } from "../tools/soundlink/channel.mjs";
import { makeRoom } from "../tools/soundlink/air.mjs";

const some = (n, seed = 7) => { const r = makeRandom(seed); return Uint8Array.from({ length: n }, () => r() * 256); };
const hear = (modem, sound, block = 1024) => { const ear = modem.listen(), got = []; for (let i = 0; i < sound.length; i += block) got.push(...ear.push(sound.subarray(i, i + block))); return got; };
const after = (samples, before, rate) => { const all = new Float32Array(before + samples.length + rate / 2); all.set(samples, before); return all; };

test("every way brings back what was sent, at both usual sample rates", () => {
  for (const way in WAYS) for (const rate of [44100, 48000]) for (const n of [1, 40, LONGEST]) {
    const modem = makeModem(way, rate), sent = some(n), got = hear(modem, after(modem.encode(sent), 3210, rate), 777);
    assert.deepEqual(got.map(f => f.bytes), [sent], `${way} ${rate} ${n}`);
    assert.equal(got[0].at, 3210);
  }
});

test("a frame stays inside -1..1 and lasts as long as it says", () => {
  for (const way in WAYS) {
    const modem = makeModem(way, 48000), samples = modem.encode(some(60));
    assert.ok(samples.every(v => Math.abs(v) <= 1), way);
    assert.ok(Math.abs(samples.length / 48000 - modem.seconds(60)) < 1e-6, way);
  }
});

test("a few wrong bits are mended, too many are noticed", () => {
  const sent = some(30), soft = Float64Array.from(protect(sent, 16), b => b ? 1 : -1);
  for (let i = 5; i < soft.length; i += 20) soft[i] *= -1;
  assert.deepEqual(recover(soft, 30, 16), sent);
  for (let i = 0; i < soft.length; i += 3) soft[i] *= -1;
  assert.equal(recover(soft, 30, 16), null);
});

test("noise and voices are never taken for a frame", () => {
  const noise = Float32Array.from(makePath(PLACES.party, 48000, makeRandom(4)).noise(48000 * 8));
  for (const way in WAYS) assert.deepEqual(hear(makeModem(way, 48000), noise).filter(f => f.bytes), [], way);
});

test("the sturdy way gets through a loud room, with echoes and clocks that differ", () => {
  const modem = makeModem("sure", 48000), random = makeRandom(11), path = makePath({ ...PLACES.party, drift: 100 }, 48000, random), sent = some(75);
  const came = path.carry(modem.encode(sent)), all = path.noise(came.length + 9000);
  came.forEach((v, i) => all[9000 + i] += v);
  assert.ok(hear(modem, Float32Array.from(all)).some(f => f.bytes && Buffer.from(f.bytes).equals(Buffer.from(sent))));
});

test("phones that speak at once still each get heard by all, once", () => {
  const room = makeRoom({ way: "sure", phones: 3, seed: 2, seconds: 60 }), told = [];
  for (const d of room.devices) d.link.send(0, some(10, d.me), r => told.push(r.ok));
  room.run();
  assert.deepEqual(told, [true, true, true]);
  assert.deepEqual(room.got.map(m => `${m.from}>${m.at}`).sort(), ["1>2", "1>3", "2>1", "2>3", "3>1", "3>2"]);
  for (const m of room.got) assert.deepEqual(m.bytes, some(10, m.from));
});

test("a phone that isn't there is given up on", () => {
  const room = makeRoom({ way: "sure", phones: 2, seed: 2, seconds: 60 }), told = [];
  room.devices[1].link.tick = () => null;
  room.devices[0].link.send(2, some(7), r => told.push(r));
  room.run();
  assert.equal(told[0].ok, false);
  assert.deepEqual(told[0].missing, [2]);
  assert.throws(() => room.devices[0].link.send(2, some(MOST + 1)));
});
