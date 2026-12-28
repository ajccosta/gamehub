// Pairing by sound (src/nearby/talk.js): a host and its guests in a pretend room, with the real modem and the
// echoes, noise and overlapping voices of tools/soundlink/channel.mjs between them.
import "./page-stub.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { guestTalk, hostTalk } from "../src/nearby/talk.js";
import { pack } from "../src/nearby/ticket.js";
import { makeModem } from "../src/nearby/sound/modem.js";
import { makePath, makeRandom, PLACES } from "../tools/soundlink/channel.mjs";

const RATE = 48000, BLOCK = 1024, CODE = "K7PQ2";
const ticket = (n, to) => pack({ ufrag: "ab+" + n % 10, pwd: "abcdefghijklmnopqrstuv/+", print: Array.from({ length: 32 }, (_, i) => (i * 7 + n) % 256),
  at: [{ kind: 0, address: "192.168.1." + n, port: 50000 + n }] }, to);

// A host's box without the box: a new offer after each link, `slow` seconds of linking up, and `fails` links that don't.
function makeHost(now, { code = CODE, slow = 1, fails = 0 } = {}) {
  let n = 1, offer = ticket(n), until = 0;
  const h = { replies: 0, stale: 0, joined: [],
    offer: () => now() >= until ? offer : null,
    take(reply) {
      h.replies++;
      const guest = h.guests.find(g => g.reply === reply && g.to === offer);
      if (!guest) { h.stale++; return false; }
      offer = ticket(++n);
      until = now() + slow;
      if (fails-- > 0) return true;
      h.joined.push(guest);
      guest.linked = now();
      return true;
    } };
  h.make = (seconds, random) => hostTalk({ code, seconds, random, offer: () => h.offer(), take: r => h.take(r) });
  return h;
}
function makeGuest(id) {
  let talk, n = id * 20;
  const g = { heard: [], lost: 0 };
  g.make = (seconds, random) => talk = guestTalk({ seconds, random, lost: () => g.lost++,
    offered(code, to) { g.heard.push(code); g.to = to; g.reply = ticket(++n, to); talk.answer(g.reply); } });
  return g;
}
// Runs everybody until `done()` or for `seconds`; -> when that was. `drop(bytes)`: this frame is never heard.
function run({ hosts = 1, guests = 1, place = "table", seed = 1, seconds = 60, drop = () => false, hostOptions, done }) {
  const random = makeRandom(seed), modem = makeModem("sure", RATE), length = seconds * RATE;
  let now = 0;
  const time = () => now / RATE;
  const all = [...Array(hosts).keys()].map(i => makeHost(time, { ...hostOptions, code: i ? "ZZZZ" + i : CODE }));
  const callers = [...Array(guests).keys()].map(i => makeGuest(i + 1));
  for (const h of all) h.guests = callers;
  const said = [], ends = [...all, ...callers].map((who, i, list) => {
    const noise = makePath(PLACES[place], RATE, random).noise(3 * RATE);
    return { who, talk: who.make(modem.seconds, random), ear: modem.listen(), late: .06 + .14 * random(),
      air: Float32Array.from({ length }, (_, k) => noise[k % noise.length]),
      paths: list.map((_, j) => makePath({ ...PLACES[place], ...(i === j && { away: .1 }) }, RATE, random)) };
  });
  while (now + BLOCK < length && !done({ hosts: all, guests: callers })) {
    for (const e of ends) {
      if (e.who.linked) continue;                           // its box has closed
      for (const f of e.ear.push(e.air.subarray(now, now + BLOCK))) if (f.bytes) e.talk.hear(f.bytes);
      const bytes = e.talk.tick(time(), e.ear.busy);
      if (!bytes) continue;
      said.push(bytes);
      if (drop(bytes, said)) continue;
      const samples = modem.encode(bytes);
      for (const o of ends) {
        const at = now + BLOCK + Math.round(e.late * RATE), came = o.paths[ends.indexOf(e)].carry(samples);
        for (let i = 0; i < came.length && at + i < length; i++) o.air[at + i] += came[i];
      }
    }
    now += BLOCK;
  }
  return { took: time(), hosts: all, guests: callers, said };
}
const allIn = ({ guests }) => guests.every(g => g.linked);

for (const place of ["table", "low", "party", "tiles"]) test(`a guest gets in by sound: ${PLACES[place].name}`, () => {
  const r = run({ place, done: allIn });
  assert.ok(allIn(r), "linked");
  assert.deepEqual(r.guests[0].heard[0], CODE);
  assert.ok(r.took < 25, `took ${r.took.toFixed(1)} s`);
});
test("three guests at once all get in, one after the other", () => {
  const r = run({ guests: 3, seconds: 120, done: allIn });
  assert.ok(allIn(r), "linked");
  assert.equal(r.hosts[0].joined.length, 3);
});
test("with two hosts in the room, a guest keeps to the first it hears", () => {
  const r = run({ hosts: 2, done: allIn });
  assert.ok(allIn(r), "linked");
  assert.equal(new Set(r.guests[0].heard).size, 1);
  assert.equal(r.hosts.filter(h => h.joined.length).length, 1);
  assert.equal(r.hosts.find(h => !h.joined.length).replies, 0, "a reply to one room isn't the other's");
});
test("a link that fails is tried again with the host's next offer", () => {
  const r = run({ hostOptions: { fails: 1 }, done: allIn });
  assert.ok(allIn(r), "linked");
  assert.equal(r.guests[0].heard.length, 2);
  assert.ok(r.hosts[0].stale >= 1);
});
test("sounds that get lost are said again", () => {
  const lost = new Set();
  const r = run({ drop: bytes => !lost.has(bytes[0]) && !!lost.add(bytes[0]), done: allIn });
  assert.equal(lost.size, 3, "one of each kind");
  assert.ok(allIn(r), "linked");
});

// The rest needs no sound.
const seconds = n => n / 60;
test("nobody makes a sound until a guest asks, and never over somebody", () => {
  const host = hostTalk({ code: CODE, seconds, offer: () => ticket(1), take: () => true });
  for (let t = 0; t < 60; t++) assert.equal(host.tick(t, false), null);
  const guest = guestTalk({ seconds, offered() {}, lost() {} }), hello = guest.tick(0, false);
  assert.equal(guest.tick(50, true), null);
  host.hear(hello);
  assert.equal(host.tick(70, true), null);
  assert.ok(host.tick(71, false));
  assert.equal(host.tick(80, false), null, "one offer for each time it's asked");
});
test("a host that isn't there any more is given up, and the guest asks again", () => {
  let lost = 0;
  const host = hostTalk({ code: CODE, seconds, offer: () => ticket(1), take: () => true });
  const guest = guestTalk({ seconds, lost: () => lost++, offered: (code, to) => guest.answer(ticket(9, to)) });
  const hello = guest.tick(0, false);
  host.hear(hello);
  guest.hear(host.tick(5, false));
  const said = [];
  for (let t = 10; !lost && t < 200; t++) { const s = guest.tick(t, false); if (s) said.push(s); }
  assert.equal(lost, 1);
  assert.ok(said.length > 5);
  assert.deepEqual(said.at(-1), hello);
});
test("junk, and what's meant for somebody else, does nothing", () => {
  let taken = 0, offers = 0;
  const host = hostTalk({ code: CODE, seconds, offer: () => ticket(1), take: () => { taken++; return true; } });
  const guest = guestTalk({ seconds, offered: () => offers++, lost() {} }), hello = guest.tick(0, false);
  host.hear(hello);
  const offer = host.tick(5, false), random = makeRandom(4);
  const changed = (i, v) => { const b = Uint8Array.from(offer); b[i] = v; return b; };
  const junk = [new Uint8Array(0), Uint8Array.of(0x47), Uint8Array.of(0x48, 1, 2), offer.slice(0, 40), offer.slice(0, -1), changed(1, offer[1] ^ 1), changed(3, 0), changed(4, 60),
    changed(8, 0), Uint8Array.from([...offer, 0]), ...Array.from({ length: 300 }, (_, i) => Uint8Array.from({ length: 1 + i % 255 }, (_, k) => k ? random() * 256 : 0x47 + i % 3))];
  for (const bytes of junk) { host.hear(bytes); guest.hear(bytes); }
  assert.equal(offers, 0);
  assert.equal(taken, 0);
  guest.hear(offer);
  assert.equal(offers, 1, "and the real one still counts");
});
