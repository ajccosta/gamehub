import test from "node:test";
import assert from "node:assert/strict";
import { LiveOutbox, LiveInbox } from "../src/live.js";
import { openFast, sendFast, tryFast, fastReady } from "../src/fast.js";

function outbox() {
  const sent = [], timers = new Set();
  const out = new LiveOutbox((seat, data, when) => sent.push([seat, data, when]), f => { const timer = () => f(); timers.add(timer); return () => timers.delete(timer); });
  return { out, sent, ring: () => { for (const f of [...timers]) { timers.delete(f); f(); } } };
}

test("the last live message is repeated, the ones before it aren't", () => {
  const { out, sent, ring } = outbox();
  out.send(0, "a", 100, true); out.send(0, "b", 110, true); out.send(1, "c", 110, true);
  ring();
  assert.deepEqual(sent.map(s => s[1]).join(""), "abcbbcc");
  out.send(0, "d", 200, false);
  ring();
  assert.equal(sent.length, 8, "in order and reliable: nothing to repeat");
});

test("stamps always go up, also when the clock stands still or steps back a little", () => {
  const { out, sent } = outbox();
  for (const now of [100, 100, 95, 130, 130 - 5000]) out.send(0, "", now, false);
  assert.deepEqual(sent.map(s => s[2]), [100, 101, 102, 130, -4870]);
});

test("late and repeated messages are dropped, seat by seat", () => {
  const box = new LiveInbox();
  assert.deepEqual([[0, 100], [0, 120], [0, 110], [0, 120], [1, 105], [0, 121]].map(m => box.fresh(...m)), [true, true, false, false, true, true]);
  assert.ok(box.fresh(0, 121 - 5000), "far back: another host's clock");
  assert.ok(box.fresh(0, undefined), "an older version sends no stamp");
});

// Two ends of a link: `wire()` hands over what was sent on the fast lane.
function pair() {
  const queue = [], ends = [0, 1].map(() => {
    const end = { slow: [], got: [], send: m => end.slow.push(m) };
    end.peerConnection = { createDataChannel: (label, options) => (end.channel = { options, readyState: "open", bufferedAmount: 0, send: text => queue.push([end, text]) }) };
    return end;
  });
  const wire = () => { for (const [from, data] of queue.splice(0)) { const to = ends[1 - ends.indexOf(from)]; if (to.channel) to.channel.onmessage({ data }); } };
  return { ends, wire };
}

test("the fast lane is used once something has arrived on it, and the link until then", () => {
  const { ends: [host, guest], wire } = pair();
  openFast(host, m => host.got.push(m));
  sendFast(host, { n: 1 });
  assert.deepEqual(host.slow, [{ n: 1 }]);
  openFast(guest, m => guest.got.push(m));
  assert.deepEqual(host.channel.options, guest.channel.options, "both ends open the same channel");
  assert.deepEqual([host.channel.options.ordered, host.channel.options.maxRetransmits], [false, 0]);
  tryFast(guest, { t: "ping" }); wire();
  assert.ok(fastReady(host) && !fastReady(guest));
  sendFast(host, { n: 2 }); wire();
  assert.deepEqual([host.slow.length, guest.got], [1, [{ n: 2 }]]);
  assert.ok(fastReady(guest));
});

test("a closed lane goes back to the link, and a full one drops the message", () => {
  const { ends: [a, b], wire } = pair();
  for (const e of [a, b]) openFast(e, m => e.got.push(m));
  tryFast(b, {}); wire();
  a.channel.bufferedAmount = 1e6;
  sendFast(a, { n: 1 }); wire();
  assert.deepEqual([a.slow, b.got], [[], []]);
  a.channel.readyState = "closed";
  sendFast(a, { n: 2 });
  assert.deepEqual(a.slow, [{ n: 2 }]);
});

test("a pipe, or a browser that refuses, has no fast lane", () => {
  for (const peerConnection of [undefined, { createDataChannel() { throw new Error("no"); } }]) {
    const slow = [], conn = { peerConnection, send: m => slow.push(m) };
    openFast(conn, () => {}); tryFast(conn, { t: "ping" }); sendFast(conn, { n: 1 });
    assert.deepEqual(slow, [{ n: 1 }]);
  }
});
