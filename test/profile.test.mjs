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
