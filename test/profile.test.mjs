import { test } from "node:test";
import assert from "node:assert/strict";

const calls = [];
globalThis.fetch = async (url, opts) => { calls.push([url, JSON.parse(opts.body)]); return { ok: true, status: 200, json: async () => ({ id: "p1", secret: "s1" }) }; };
const at = url => { globalThis.location = new URL(url); };
at("http://localhost:8000/");

const { mayRegister } = await import("../src/net.js");
const { signIn, myPid } = await import("../src/profile.js");
const live = "89-168-67-133.sslip.io";

test("only a page on this computer or network is kept from registering players", () => {
  for (const u of ["http://localhost:8765/", "http://127.0.0.1:8000/", "http://[::1]:8000/", "http://hub.localhost/", "http://192.168.1.20:8000/", "http://10.0.0.4/", "http://172.16.3.1/", "http://mac.local:8000/?net=pipe"])
    assert.equal(mayRegister(new URL(u), live), false, u);
  for (const u of ["https://ajccosta.github.io/gamehub/", "https://localhost.example.com/", "https://10.example.com/", "http://172.32.0.1/", "http://localhost:8000/?players=live"])
    assert.equal(mayRegister(new URL(u), live), true, u);
  assert.equal(mayRegister(new URL("http://localhost:8000/"), "127.0.0.1"), true, "a server of your own");
});

test("a test page asks the server for no player, unless told to; one it has still signs in", async () => {
  assert.equal(await signIn("Ana"), null);
  assert.equal(myPid(), undefined);
  assert.equal(calls.length, 0);
  at("http://localhost:8000/?players=live");
  await signIn("Ana");
  assert.equal(myPid(), "p1");
  at("http://localhost:8000/");
  await signIn("Bea");
  assert.deepEqual(calls.map(c => c[1]), [{ name: "Ana" }, { id: "p1", secret: "s1", name: "Bea" }]);
});
test("the published site registers its players as before", () => {
  at("https://ajccosta.github.io/gamehub/");
  assert.equal(mayRegister(), true);
});

test("a device says which game its player sits in: once, again now and then, and after a failure", async () => {
  const { saySeated } = await import("../src/profile.js");
  const room = { code: "ABCDE", phase: "game", gameId: "ur", startedAt: 1000, seats: [{ pid: "p1" }, { pid: "p2" }] };
  calls.length = 0;
  await saySeated({ ...room, phase: "lobby" }, [0], 0);
  await saySeated(room, [1], 0);                                          // someone else's seat
  await saySeated(room, [], 0);                                           // watching
  await saySeated({ ...room, seats: [{ pid: "p1" }, {}] }, [0], 0);       // nobody else to be rated with
  assert.equal(calls.length, 0);
  await saySeated(room, [0], 0);
  await saySeated(room, [0], 60e3);
  assert.deepEqual(calls.map(c => c[1]), [{ pid: "p1", secret: "s1", room: "ABCDE", game: "ur", key: "1000" }]);
  await saySeated(room, [0], 11 * 60e3);
  assert.equal(calls.length, 2);
  // The next game, with the server out of reach at first; then one that doesn't know the question.
  const works = globalThis.fetch, timer = globalThis.setTimeout, waits = [];
  globalThis.fetch = async () => { calls.push(0); throw new Error("offline"); };
  globalThis.setTimeout = (fn, ms) => { waits.push(ms); return 0; };
  try {
    await saySeated({ ...room, startedAt: 2000 }, [0], 0);
    await saySeated({ ...room, startedAt: 2000 }, [0], 1e3);
    assert.equal(calls.length, 3);
    assert.ok(waits.some(ms => ms > 15e3 && ms < 16e3));
    globalThis.fetch = async () => { calls.push(0); return { ok: false, status: 404, json: async () => ({}) }; };
    await saySeated({ ...room, startedAt: 2000 }, [0], 16e3);
    await saySeated({ ...room, startedAt: 2000 }, [0], 60e3);
    assert.equal(calls.length, 4);
  } finally { globalThis.fetch = works; globalThis.setTimeout = timer; }
});
