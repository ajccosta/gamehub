// What a device says about its own speaker and microphone while it pairs by sound (src/nearby/hearing.js), and
// the hum that wakes the speaker before each sound (sound.js).
import "./page-stub.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { details, finding, FINDINGS, makeHearing, meter } from "../src/nearby/hearing.js";
import { checkFrame, guestTalk, hostTalk } from "../src/nearby/talk.js";
import { LEAD, withLead } from "../src/nearby/sound/sound.js";
import { makeModem } from "../src/nearby/sound/modem.js";
import { makeRandom } from "../tools/soundlink/channel.mjs";

const HISS = Float32Array.from({ length: 1024 }, (_, i) => .002 * Math.sin(i)), NONE = new Float32Array(1024);
const HELLO = Uint8Array.from([0x47, 1, 2]), OTHER = Uint8Array.from([0x47, 3, 4]), OFFER = Uint8Array.from([0x48, 1, 2, 9]);
const after = (role, steps, now, running) => { const h = makeHearing(role, 0); steps(h); return finding(h.look(now, running)).id; };
const twice = (h, own) => { for (const at of [0, 3]) { h.look(at); h.say(HELLO, at, .6); if (own) h.frame({ bytes: HELLO }, at + .7); } h.look(6); };

test("each trouble gets its own words", () => {
  const cases = {
    start: ["guest", h => h.block(HISS), 1],
    asleep: ["guest", () => {}, 4, false],
    dead: ["guest", () => {}, 4],
    silent: ["guest", h => { h.block(NONE); twice(h); }, 6],
    mute: ["guest", h => { h.block(HISS); twice(h); }, 6],
    fine: ["guest", h => { h.block(HISS); twice(h, true); }, 6],
    same: ["guest", h => { h.block(HISS); twice(h, true); h.frame({ bytes: OTHER }, 6); }, 6],
    unclear: ["guest", h => { h.block(HISS); twice(h, true); h.frame({ bad: 80 }, 6); }, 6],
    oneway: ["host", h => { h.block(HISS); for (let i = 0; i < 4; i++) h.frame({ bytes: OTHER }, 6); }, 6],
    heard: ["host", h => { h.block(HISS); h.frame({ bytes: OTHER }, 6); }, 6],
    stuck: ["guest", h => { h.block(HISS); twice(h, true); h.frame({ bytes: OFFER }, 6); h.linking(true, 6); }, 30],
  };
  assert.deepEqual(Object.keys(cases).sort(), FINDINGS.map(f => f.id).sort());
  for (const [id, c] of Object.entries(cases)) assert.equal(after(...c), id);
});
test("a device's own sound, clear or not, isn't somebody else's", () => {
  const h = makeHearing("guest", 0);
  h.say(HELLO, 0, .6);
  assert.equal(h.frame({ bytes: HELLO }, .7), false);
  h.say(HELLO, 3, .6);
  assert.equal(h.frame({ bad: 3 }, 3.7), false);
  assert.equal(h.frame({ bytes: OTHER }, 9), true);
  const s = h.look(9);
  assert.deepEqual([s.own, s.unclear, s.heard.hello], [2, 0, 1]);
  assert.match(details(s, ["48000 Hz"]), /own 2 · heard hello 1 · unclear 0 · 48000 Hz/);
  assert.ok(meter(0) === 0 && meter(1) === 1 && meter(.01) > .2 && meter(.01) < .8);
});
test("nobody answers a device that checks whether it can hear itself", () => {
  const ticket = () => "x", seconds = n => n / 50, check = checkFrame();
  const host = hostTalk({ code: "K7PQ2", seconds, offer: ticket, take: () => assert.fail("no reply") });
  const guest = guestTalk({ seconds, offered: () => assert.fail("no offer"), lost() {} });
  host.hear(check); guest.hear(check);
  assert.equal(host.tick(9, false), null);
});
for (const rate of [44100, 48000]) test(`a sound gets through a speaker that comes on late, at ${rate} Hz`, () => {
  const modem = makeModem("sure", rate), random = makeRandom(3), sent = Uint8Array.from({ length: 80 }, () => 256 * random());
  const heard = (samples, cut) => {
    const air = new Float32Array(samples.length + rate), ear = modem.listen(), got = [];
    air.set(samples.map((v, i) => i < cut * rate ? 0 : v), 500);
    for (let i = 0; i < air.length; i++) air[i] += .004 * (random() - .5);
    for (let i = 0; i < air.length; i += 1024) got.push(...ear.push(air.subarray(i, i + 1024)));
    return got.some(f => f.bytes && f.bytes.join() === sent.join());
  };
  const plain = modem.encode(sent), woken = withLead(plain, rate);
  assert.equal(woken.length, plain.length + Math.round(LEAD * rate));
  assert.equal(heard(plain, .2), false, "without the hum it's lost");
  for (const cut of [0, .06, .2, .33]) assert.ok(heard(woken, cut), `${cut} s late`);
});
