// Linking up without the server (src/nearby): the tickets the QR codes carry, the link they make, and how the
// room's own code uses it. A made-up RTCPeerConnection stands in for the browser's.
import "./page-stub.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const every = globalThis.setInterval;
globalThis.setInterval = (...a) => every(...a).unref();   // the page's own clocks (voice.js) don't keep the test going

const pcs = [];
globalThis.RTCPeerConnection = class {
  static address = "192.168.1.20";
  constructor(config) {
    assert.deepEqual(config, { iceServers: [] });
    this.iceGatheringState = "complete";
    this.connectionState = "new";
    pcs.push(this);
    this.n = pcs.length;
  }
  createDataChannel(label, options) {
    if (options.id === 0) this.channel = { label, options, readyState: "connecting", close() { this.readyState = "closed"; } };
    return this.channel;
  }
  async createOffer() { return { type: "offer" }; }
  async createAnswer() { return { type: "answer" }; }
  async setLocalDescription(d) { this.localDescription = { ...d, sdp: sdpOf(this.n, RTCPeerConnection.address) }; }
  async setRemoteDescription(d) { this.remote = d; }
  addEventListener() {}
  close() { this.closed = true; }
};
const PRINT = n => Array.from({ length: 32 }, (_, i) => (i * 7 + n) % 256).map(b => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
const sdpOf = (n, ...addresses) => ["v=0", "o=- 1 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
  ...addresses.map((a, i) => `a=candidate:${i}77 1 udp 2113937151 ${a} ${50000 + i} typ host generation 0 network-cost 999`),
  "a=candidate:5 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active", "a=candidate:6 1 udp 16 85.1.2.3 4000 typ srflx raddr 0.0.0.0 rport 0",
  `a=ice-ufrag:ab+${n}`, "a=ice-pwd:abcdefghijklmnopqrstuv/+", "a=ice-options:trickle", `a=fingerprint:sha-256 ${PRINT(n)}`, "a=setup:actpass", "a=mid:0"].join("\r\n") + "\r\n";

const { pack, unpack, readSdp, writeSdp } = await import("../src/nearby/ticket.js");
const { offerLink, answerLink, split, joiner } = await import("../src/nearby/link.js");
const { readRoom, inviteLink, replyText, readReply, roomIn } = await import("../src/room-code.js");
const { encode } = await import("../src/qr/encode.js");
const { state } = await import("../src/state.js");
const client = await import("../src/client.js");
const host = await import("../src/host.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();

const MDNS = "0f8fad5b-d9cb-469f-a165-70867728950e.local";
const ADDRESSES = ["10.0.0.7", "192.168.43.1", MDNS, "fe80::1", "2001:db8:0:1:1:1:1:1", "::"];

test("a ticket carries what the other end needs, whatever kind of address", () => {
  for (const address of ADDRESSES) {
    const mine = readSdp(sdpOf(3, address)), theirs = unpack(pack(mine));
    assert.deepEqual({ ...theirs, at: null }, { ...mine, at: null });
    const back = readSdp(writeSdp(theirs, false));
    assert.equal(back.at.length, 1);
    assert.equal(back.at[0].port, 50000);
    assert.deepEqual(unpack(pack(back)), theirs, address);
  }
  assert.match(writeSdp(readSdp(sdpOf(3, MDNS)), false), new RegExp(`\\d ${MDNS.replace(".", "\\.")} 50000 typ host\r\n`));
});
test("only this device's own udp addresses go in, plain ones first and a handful at most", () => {
  const { at } = readSdp(sdpOf(1, "2001:db8::1", MDNS, "10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5"));
  assert.deepEqual(at.map(c => c.address), ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5"]);
  assert.equal(readSdp(sdpOf(1)), null, "no address, no ticket");
  assert.equal(readSdp(""), null);
});
test("the invitation stays small enough to scan from a screen", () => {
  const worst = pack(readSdp(sdpOf(1, "10.0.0.1", "10.0.0.2", MDNS, "2001:db8::1", "2001:db8::2")));
  assert.ok(encode(inviteLink("K7PQ2", "https://ajccosta.github.io/gamehub/", pack(readSdp(sdpOf(1, "192.168.1.20"))))).size <= 57);
  assert.ok(encode(inviteLink("K7PQ2", "https://ajccosta.github.io/gamehub/", worst)).size <= 77);
});
test("a damaged, cut or made-up ticket is refused", () => {
  const good = pack(readSdp(sdpOf(1, "10.0.0.1")));
  for (let n = 0; n < good.length; n++) assert.equal(unpack(good.slice(0, n)), null, `cut at ${n}`);
  for (const bad of [good + "AAAA", good + "!", "", null, undefined, {}, "A".repeat(700), "x\r\ny"]) assert.equal(unpack(bad), null);
  const mine = readSdp(sdpOf(1, "10.0.0.1"));
  for (const pwd of ["short", "a".repeat(65), "abcdefghijklmnopqrstuv\r\na=x", "abcdefghijklmnopqrstuv wx"]) assert.equal(unpack(pack({ ...mine, pwd })), null, pwd);
  assert.equal(unpack(pack({ ...mine, at: [{ ...mine.at[0], port: 0 }] })), null);
  assert.equal(unpack(pack({ ...mine, at: [] })), null);
});
test("whatever bytes a ticket holds, the SDP made from it has only the lines it should", () => {
  const bytes = Buffer.from(pack(readSdp(sdpOf(1, "10.0.0.1", MDNS))), "base64url"), lines = writeSdp(readSdp(sdpOf(1, "10.0.0.1", MDNS)), false).split("\r\n").length;
  let kept = 0;
  for (let i = 0; i < bytes.length; i++) for (const v of [0, 10, 13, 32, 127, 255]) {
    const got = unpack(Buffer.from(bytes.map((b, j) => j === i ? v : b)).toString("base64url"));
    if (got) { kept++; assert.equal(writeSdp(got, false).split(/\r|\n/).filter(Boolean).length, lines - 1); }
  }
  assert.ok(kept > 0);
});
test("a reply counts only for the offer it answers", () => {
  const offer = pack(readSdp(sdpOf(1, "10.0.0.1"))), other = pack(readSdp(sdpOf(2, "10.0.0.1"))), reply = pack(readSdp(sdpOf(3, "10.0.0.2")), offer);
  assert.equal(unpack(reply, offer).ufrag, "ab+3");
  assert.equal(unpack(reply, other), null);
  assert.equal(unpack(reply), null, "a reply isn't an offer");
  assert.equal(unpack(offer, offer), null, "nor an offer a reply");
});
test("the invitation is an ordinary one with a ticket added", () => {
  const ticket = pack(readSdp(sdpOf(1, "10.0.0.1"))), here = location.href, link = inviteLink("K7PQ2", here, ticket);
  assert.deepEqual(readRoom(link, here), { code: "K7PQ2", ticket });
  assert.deepEqual(readRoom(link + "x", here), { code: "K7PQ2", ticket: null }, "a bad ticket leaves the room code");
  assert.equal(readRoom(link.replace("hub.test", "example.com"), here), null);
  assert.equal(readRoom("K7PQ2." + ticket, here), null);
  assert.equal(roomIn("K7PQ2." + ticket), "K7PQ2", "opened by the phone's camera app");
  assert.equal(readReply(replyText(ticket)), ticket);
  for (const text of [link, ticket, "", null]) assert.equal(readReply(text), null);
  assert.equal(readRoom(replyText(ticket), here), null);
});
test("long messages go in parts and come together again", () => {
  const got = [], take = joiner(m => got.push(m), () => assert.fail());
  const long = { a: "é😀x".repeat(20000) }, parts = split(JSON.stringify(long));
  assert.ok(parts.length > 3 && parts.every(p => Buffer.byteLength(p) < 65536 && p.isWellFormed()));
  for (const p of [...parts, ...split('{"b":1}'), "=nonsense", "=null"]) take(p);
  assert.deepEqual(got, [long, { b: 1 }, null]);
  let broken = 0;
  const endless = joiner(() => {}, () => broken++);
  for (let i = 0; i < 300; i++) endless("+" + "x".repeat(16000));
  endless(new ArrayBuffer(4));
  assert.ok(broken > 0);
});

// Both ends of a link, with the two made-up channels joined up.
async function linked() {
  const offer = await offerLink(), reply = await answerLink(offer.ticket), [a, b] = pcs.slice(-2);
  assert.equal(offer.answer("nonsense"), false);
  assert.equal(offer.answer(reply.ticket), true);
  assert.equal(offer.answer(reply.ticket), false, "once");
  const join = () => { for (const [x, y] of [[a.channel, b.channel], [b.channel, a.channel]]) { x.readyState = "open"; x.send = d => queueMicrotask(() => y.onmessage({ data: d })); x.onopen(); } };
  return { offer, reply, a, b, join };
}
const settle = () => new Promise(done => setTimeout(done, 5));

test("offer and reply make a link; a browser that gives up waiting for the host's scan doesn't end it", async () => {
  const { offer, reply, a, b, join } = await linked();
  assert.match(a.remote.sdp, /setup:active/);
  assert.match(b.remote.sdp, /setup:actpass/);
  b.connectionState = "failed"; b.onconnectionstatechange();
  assert.equal(reply.conn.closed, false);
  const got = [];
  offer.conn.on("data", m => got.push(m));
  join();
  assert.ok(offer.conn.open && reply.conn.open && offer.conn.nearby);
  reply.conn.send({ t: "hello" });
  await settle();
  assert.deepEqual(got, [{ t: "hello" }]);
  let closed = 0;
  reply.conn.on("close", () => closed++);
  b.onconnectionstatechange();
  assert.equal(closed, 1, "but failing once open does");
  offer.conn.close();
});
test("without an address there's no ticket", async () => {
  RTCPeerConnection.address = "nowhere";
  assert.equal(await offerLink(), null);
  RTCPeerConnection.address = "192.168.1.20";
});
test("a guest joins the host's room over it, with no peer of its own, and leaving closes it", async () => {
  const { reply, offer, join } = await linked();
  const said = [];
  offer.conn.on("data", m => said.push(m));
  join();
  client.joinGame("K7PQ2", reply.conn);
  await settle();
  assert.equal(state.role, "client");
  assert.equal(state.hostConn, reply.conn);
  assert.equal(state.peer, null);
  assert.equal(said[0].t, "hello");
  client.leave();
  await new Promise(done => setTimeout(done, 200));
  assert.equal(said.at(-1).t, "leave");
  assert.ok(reply.conn.closed);
});
test("the host seats a guest who comes that way", async () => {
  const { reply, offer, join } = await linked();
  host.createGame("cocowars");
  host.accept(offer.conn);
  const rooms = [];
  reply.conn.on("data", m => { if (m.t === "room") rooms.push(m.room); });
  join();
  reply.conn.send({ t: "hello", name: "Rui", token: "guest-token", fast: true, shared: true });
  await settle();
  assert.ok(state.room.seats.some(s => s.name === "Rui" && s.online));
  assert.equal(rooms.at(-1).code, state.room.code);
  offer.conn.close();
  client.leave();
});
test("what a guest sends just after the host closed the room only ends the link", async () => {
  const { reply, offer, join } = await linked();
  host.createGame("cocowars");
  host.accept(offer.conn);
  join();
  reply.conn.send({ t: "hello", name: "Rui", token: "guest-token" });
  await settle();
  client.leave();
  assert.doesNotThrow(() => reply.conn.send({ t: "leave" }));
  await settle();
  assert.ok(offer.conn.closed);
});
