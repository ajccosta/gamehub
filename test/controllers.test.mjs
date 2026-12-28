// A player of the room as a controller of the host's screen only (src/controllers.js, host.js setPad).
import "./page-stub.mjs";
import { test, after, afterEach } from "node:test";
import assert from "node:assert/strict";
const { state } = await import("../src/state.js");
const H = await import("../src/host.js");
const C = await import("../src/controllers.js");
const { elsewhere, playersHere, seatsShown, canPad } = await import("../src/hands.js");
const { seatFor } = await import("../src/pad/direct.js");
const { gameById } = await import("../src/games/index.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();
after(() => setTimeout(() => process.exit(), 100).unref());
afterEach(() => { H.closeRoom(); state.conns.clear(); state.role = state.room = null; });

const knocked = [];
C.setLoader(async () => ({ knock(link) { knocked.push(link); link.heard = []; link.on("data", m => link.heard.push(m)); link.on("close", () => { link.over = true; }); } }));
const settled = () => new Promise(done => setTimeout(done, 5));

// A guest's link to the host, with what the host sent.
function guest(token, hello = { pads: true }) {
  const on = {}, sent = [];
  const conn = { open: true, sent, on(what, f) { on[what] = f; }, send(m) { sent.push(JSON.parse(JSON.stringify(m))); }, close() { if (conn.open) { conn.open = false; on.close(); } },
    say: m => on.data(m), get mine() { return sent.filter(m => m.t === "room").pop().mine; } };
  H.accept(conn);
  conn.say({ t: "hello", token, name: token, shared: true, ...hello });
  return conn;
}
async function room(game) { await H.createGame(game); knocked.length = 0; }

test("the host makes a player a controller, and their seat plays on the host's screen until it's undone", async () => {
  await room("avelar");
  const ana = guest("ana");
  assert.deepEqual([H.hostMine("ana"), H.hostMine(null), ana.mine], [[1], [0], [1]]);
  H.setPad(1, true);
  assert.deepEqual([H.hostMine("ana"), H.hostMine(null), ana.mine], [[], [0, 1], []]);
  assert.equal(ana.sent.filter(m => m.t === "room").pop().room.seats[1].pad, true);
  H.setPad(1, false);
  assert.deepEqual([H.hostMine("ana"), H.hostMine(null), ana.mine], [[1], [0], [1]]);
  assert.ok(!("pad" in state.room.seats[1]));
});

test("only a player on another device whose page knows how", async () => {
  await room("avelar");
  guest("old", {});
  H.setPad(0, true); H.setPad(1, true); H.setPad(9, true);
  assert.ok(state.room.seats.every(s => !s.pad));
  guest("ana");
  H.setPad(2, true);
  assert.equal(state.room.seats[2].pad, true);
  guest("ana", {});   // back with an older page
  assert.ok(!state.room.seats[2].pad);
});

test("a game with a screen per player gives them theirs back for as long as it's the room's", async () => {
  await room("avelar");
  const ana = guest("ana");
  H.setPad(1, true);
  assert.equal(canPad(gameById("parque")), false);
  await H.pickGame("parque");
  assert.deepEqual([ana.mine, H.hostMine(null)], [[1], [0]]);
  await H.pickGame("avelar");
  assert.deepEqual([ana.mine, H.hostMine(null)], [[], [0, 1]]);
});

test("what a controller says reaches the screen, in order, and nobody else's does", async () => {
  await room("avelar");
  const ana = guest("ana"), rui = guest("rui"), hello = { phone: 1, who: "abcdefghij", key: "" };
  ana.say({ t: "pad", m: hello });
  await settled();
  assert.equal(knocked.length, 0, "not one yet");
  H.setPad(1, true);
  ana.say({ t: "pad", m: hello });
  ana.say({ t: "pad", m: { n: 1 } });
  rui.say({ t: "pad", m: hello });
  for (const bad of [null, 3, "x", undefined]) ana.say({ t: "pad", m: bad });
  await settled();
  assert.equal(knocked.length, 1);
  const [link] = knocked;
  assert.equal(link.owner, "ana");
  assert.deepEqual(link.heard, [hello, { n: 1 }]);
  link.send({ you: 101 });
  assert.deepEqual(ana.sent.pop(), { t: "pad", m: { you: 101 } });
  ana.close();
  assert.ok(link.over && !link.gone, "lost: it may come back");
  assert.equal(state.room.seats[1].pad, true);
});

test("the player gets their own screen back by themselves, and the host's end closes for good", async () => {
  await room("avelar");
  const ana = guest("ana");
  H.setPad(1, true);
  ana.say({ t: "pad", m: { phone: 1, who: "abcdefghij", key: "" } });
  await settled();
  ana.say({ t: "pad", m: { bye: 1 } });
  assert.deepEqual([ana.mine, !!state.room.seats[1].pad], [[1], false]);
  assert.ok(knocked[0].over && knocked[0].gone);
});

test("a new host starts with nobody as a controller", async () => {
  await room("avelar");
  guest("ana"); const rui = guest("rui");
  H.setPad(1, true); H.setPad(2, true);
  H.handOver("rui", true);
  assert.ok(rui.sent.find(m => m.t === "handover").room.seats.every(s => !s.pad));
  clearTimeout(state.handover.timer); state.handover = null;
});

test("their cards stay off the screen, and they don't take a phone's place", () => {
  const seats = [{ ctrl: "host" }, { ctrl: "ana", pad: true }, { ctrl: "local-1" }], game = { hands: true };
  assert.equal(elsewhere(seats[1]), true);
  assert.deepEqual(playersHere(seats, [0, 1, 2]), [0, 2]);
  assert.deepEqual(seatsShown(game, seats, [0, 1, 2], -1, []), [0, 2]);
  assert.deepEqual(seatsShown(game, seats, [0, 1, 2], -1, [2]), [0]);
  assert.deepEqual(seatsShown({}, seats, [0, 1, 2], -1, []), [0, 1, 2]);
});

test("their controller plays for them alone, and nobody else's plays for them", () => {
  const seats = [{ ctrl: "host" }, { ctrl: "ana", pad: true }, { ctrl: "local-1" }], ctx = { mine: [0, 1, 2], seats }, game = { turnOf: g => g.turn };
  assert.equal(seatFor({}, 0, game, {}, ctx, "ana"), 1);
  assert.deepEqual([0, 1].map(n => seatFor({}, n, game, {}, ctx)), [0, 2]);
  assert.deepEqual([0, 1, 2].map(turn => seatFor({ turns: true }, 0, game, { turn }, ctx, "ana")), [-1, 1, -1]);
  assert.deepEqual([0, 1, 2].map(turn => seatFor({ turns: true }, 0, game, { turn }, ctx)), [0, -1, 2]);
});
