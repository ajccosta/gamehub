import { test } from "node:test";
import assert from "node:assert/strict";
import { Outbox, Inbox, PIECE, AHEAD } from "../src/parcels.js";

const bytesOf = n => Uint8Array.from({ length: n }, (_, i) => (i * 31 + (i >> 8)) & 255);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
// Two ends with a line between them that can be cut or changed.
function pair({ takes = () => true, took = () => {}, most = 1e6, line = m => m } = {}) {
  const w = { t: 0, on: true, sent: [], got: [], coming: [] };
  w.in = new Inbox({ most, takes, now: () => w.t, coming: (...a) => w.coming.push(a[2]), took: (seat, about, blob) => { w.got.push({ seat, about, blob }); return took(blob); } });
  w.pass = (msg, from = "phone", seat = 1) => w.in.heard(from, seat, msg, a => w.on && setImmediate(() => w.out.heard(JSON.parse(JSON.stringify(a)))));
  w.out = new Outbox({ now: () => w.t, send: m => { w.sent.push(m); const said = w.on && line(JSON.parse(JSON.stringify(m)), w); if (said) setImmediate(() => w.pass(said)); } });
  w.later = async ms => { w.t += ms; w.out.tick(); await settle(300); };
  return w;
}

test("a file arrives whole, in pieces small enough, few on their way at once", async () => {
  const w = pair(), data = bytesOf(PIECE * 20 + 7), p = w.out.give(new Blob([data]), { kind: "x" }, 1);
  let ahead = 0;
  for (let i = 0; i < 400 && p.state !== "there"; i++) { await settle(1); ahead = Math.max(ahead, p.at - p.sure); }
  assert.equal(p.state, "there");
  assert.deepEqual(Buffer.from(await w.got[0].blob.arrayBuffer()), Buffer.from(data));
  assert.deepEqual([w.got.length, w.got[0].seat, w.got[0].about], [1, 1, { kind: "x" }]);
  assert.ok(ahead <= PIECE * AHEAD && w.sent.every(m => JSON.stringify(m).length < 16300));
  assert.equal(w.out.parcels.length, 0);
});

test("after a lost connection it goes on from where it was", async () => {
  let n = 0;
  const w = pair({ line: (m, w) => { if (m.data && ++n === 12) w.on = false; return w.on && m; } }), p = w.out.give(new Blob([bytesOf(PIECE * 30)]), {}, 1);
  await settle(300);
  assert.equal(p.state, "sending");
  const before = w.sent.filter(m => m.data).length;
  await w.later(5000);
  assert.equal(p.state, "sending", "still cut off");
  w.on = true; w.out.relinked();
  await settle(300);
  assert.equal(p.state, "there");
  assert.ok(w.sent.filter(m => m.data).length < 30 + 2 * AHEAD && before < 30, "not all over again");
  assert.equal(w.got.length, 1);
});

test("a lost last answer doesn't make it arrive twice", async () => {
  const w = pair(), hear = w.out.heard.bind(w.out);
  w.out.heard = m => { if (!m.got || w.t) hear(m); };
  const p = w.out.give(new Blob([bytesOf(100)]), {}, 1);
  await settle(50);
  assert.equal(p.state, "sending");
  await w.later(5000);
  assert.deepEqual([p.state, w.got.length], ["there", 1]);
});

test("damaged on the way: sent again, and given up after a few times", async () => {
  let bad = 1;
  const spoil = m => { if (m.data && bad-- > 0) m.data = "AAAA" + m.data.slice(4); return m; };
  const w = pair({ line: spoil }), p = w.out.give(new Blob([bytesOf(5000).fill(9)]), {}, 1);
  await settle(300);
  assert.deepEqual([p.state, w.got.length], ["there", 1]);
  bad = Infinity;
  const q = w.out.give(new Blob([bytesOf(5000).fill(9)]), {}, 1);
  await settle(300);
  assert.deepEqual([q.state, w.got.length], ["damaged", 1]);
});

test("it waits while sending would get in the way", async () => {
  let ready = false;
  const w = pair(), p = w.out.give(new Blob([bytesOf(PIECE * 40)]), {}, 1, () => ready);
  await w.later(9000);
  assert.deepEqual([w.sent.length, p.state], [0, "waiting"]);
  ready = true; w.t += 500; w.out.tick(); await settle(8);
  ready = false; await settle(100);
  const n = w.sent.length;
  await w.later(9000);
  assert.ok(w.sent.length === n && p.state === "sending");
  ready = true; await w.later(5000);
  assert.equal(p.state, "there");
});

test("the host takes only what it was asked for, and no more of it", async () => {
  const w = pair({ takes: (seat, about) => about.ok === true, took: async b => (await b.text())[0] === "{", most: 1000 });
  const go = async (blob, about) => { const p = w.out.give(new Blob([blob]), about, 1); await settle(60); return p.state; };
  assert.equal(await go("{}", { ok: false }), "refused");
  assert.equal(await go("x".repeat(1001), { ok: true }), "refused");
  assert.equal(await go("junk", { ok: true }), "refused", "looked at, and not what it should be");
  assert.equal(await go("{}", { ok: true }), "there");
  const said = [], say = a => said.push(a), many = w.got.length, piece = (at, n) => ({ id: "a1", at, data: Buffer.alloc(n).toString("base64") });
  w.in.heard("other", 1, piece(0, 9), say);                       // never offered
  for (const size of [-1, 0, 1.5, "9", NaN]) w.in.heard("other", 1, { id: "a1", size, sum: 1, about: { ok: true } }, say);
  assert.deepEqual(said.map(a => a.no), Array(5).fill(true));
  w.in.heard("other", 1, { id: "../x", size: 5, sum: 1, about: { ok: true } }, say);
  w.in.heard("other", 1, { id: "a1", size: 5, sum: 1, about: { ok: true } }, say);
  w.in.heard("other", 1, piece(0, 9), say); w.in.heard("other", 1, piece(3, 2), say); w.in.heard("other", 0, piece(0, 2), say); w.in.heard("other", 1, { id: "a1", at: 0, data: "%%%" }, say);
  assert.deepEqual([said.length, w.in.open.get("other").at], [6, 0], "too long, out of order, another seat, not base64");
  w.in.forget("other");
  assert.deepEqual([w.in.open.size, w.coming.at(-1), w.got.length], [0, null, many]);
});
