// What a device keeps to open a private game again (src/private/keep.js and device.js), with a made-up
// password and token, a browser store in memory and passkeys played by this file.
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { checksum, keyFor, lock, newPassword } from "../src/private/crypt.js";

const BODY = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0", TOKEN = `github_pat_11ABCDEFG0123456789abc_${BODY}${checksum(BODY)}`;
const PASSWORD = newPassword();

// ---- the browser ----
const store = new Map(), files = new Map();
const later = value => { const r = { result: value }; queueMicrotask(() => r.onsuccess()); return r; };
const objects = {
  get: k => later(store.get(k)),
  put: (v, k) => later(void store.set(k, structuredClone(v))),
  delete: ([prefix]) => { for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k); return later(); },
};
const keys = { made: new Map(), dropped: [], has: true, prf: "both", refuse: false, asked: 0 };   // the passkeys
const secretOf = async (id, salt) => crypto.subtle.digest("SHA-256", new Uint8Array([...keys.made.get(id), ...salt]));
const no = () => { throw Object.assign(new Error("not allowed"), { name: "NotAllowedError" }); };
const credentials = {
  async create({ publicKey: p }) {
    keys.asked++;
    if (keys.refuse) no();
    assert.equal(p.authenticatorSelection.userVerification, "required");
    const rawId = crypto.getRandomValues(new Uint8Array(8)).buffer, id = [...new Uint8Array(rawId)].join();
    keys.made.set(id, crypto.getRandomValues(new Uint8Array(32)));
    const prf = { none: undefined, late: { enabled: true }, both: { enabled: true, results: { first: await secretOf(id, p.extensions.prf.eval.first) } } }[keys.prf];
    return { rawId, response: { getTransports: () => ["internal"] }, getClientExtensionResults: () => ({ prf }) };
  },
  async get({ publicKey: p }) {
    keys.asked++;
    const id = [...new Uint8Array(p.allowCredentials[0].id)].join();
    if (keys.refuse || !keys.made.has(id)) no();
    const first = await secretOf(id, p.extensions.prf.eval.first);
    return { getClientExtensionResults: () => ({ prf: { results: { first } } }) };
  },
};
const press = { isActive: false };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { credentials, userActivation: press, serviceWorker: { register: async () => ({ active: {} }) } } });
Object.assign(globalThis, {
  window: globalThis, location: { hostname: "localhost" },
  indexedDB: { open: () => later({ transaction: () => ({ objectStore: () => objects }) }) },
  IDBKeyRange: { bound: from => [from] },
  caches: { has: async id => files.has(id), delete: async id => files.delete(id), open: async id => { files.set(id, new Map()); return { put: async (u, r) => files.get(id).set(String(u), r) }; } },
  PublicKeyCredential: {
    isUserVerifyingPlatformAuthenticatorAvailable: async () => keys.has,
    getClientCapabilities: async () => ({}),
    signalUnknownCredential: async ({ credentialId }) => { keys.dropped.push(credentialId); },
  },
});
let github = "open";
globalThis.fetch = async (_, { headers }) => {
  if (github === "offline") throw new TypeError("offline");
  if (github === "changed" || headers.Authorization !== "Bearer " + TOKEN) return new Response("", { status: 401 });
  return new Response(gzipSync(JSON.stringify({ name: "G", start: "g.html", files: { "g.html": btoa("hi") } })), { headers: { etag: "1" } });
};
console.error = () => {};

const { unwrap, wrap, NoSecret } = await import("../src/private/keep.js");
const { calm, canPasskey, device, forget, opensAlone, start, unlock, usePasskey } = await import("../src/private/device.js");

// ---- a visit ----
const LOCK = await lock({ url: "https://example.test/package.bin", token: TOKEN }, PASSWORD);
let visits = 0;
const kept = () => store.get("private-kept-" + LOCK.id);
// The page opened anew: the same lock and store, and nothing left in memory.
async function visit() {
  const game = { id: "g" + ++visits, name: "Test game", lock: LOCK };
  device(game);
  while (device(game).mine === undefined) await new Promise(r => setTimeout(r));
  return [game, device(game)];
}
function clean() { store.clear(); files.clear(); keys.made.clear(); Object.assign(keys, { dropped: [], has: true, prf: "both", refuse: false, asked: 0 }); github = "open"; press.isActive = false; }
// Everything kept, as text, with binary values as the characters they stand for.
const dump = () => { const out = []; const walk = v => { if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) out.push(Buffer.from(v.buffer ?? v).toString("latin1")); else if (v && typeof v === "object" && !(v instanceof CryptoKey)) for (const [k, x] of Object.entries(v)) { out.push(k); walk(x); } else out.push(String(v)); }; for (const [k, v] of store) { out.push(k); walk(v); } return out.join("\n"); };
const hidden = () => { const all = dump(); for (const s of [TOKEN, BODY, PASSWORD, PASSWORD.replaceAll("-", "")]) assert.ok(!all.includes(s)); };

test("each way gives the token back, and only what is encrypted is kept", async () => {
  clean();
  for (const way of ["device", "passkey"]) {
    const k = await wrap(TOKEN, way, "G");
    assert.equal(k.way, way);
    assert.equal(await unwrap(structuredClone(k)), TOKEN);
    assert.ok(!Buffer.from(k.data).toString("latin1").includes(BODY.slice(0, 8)));
    const again = await wrap(TOKEN, way, "G");
    assert.notDeepEqual(new Uint8Array(again.data), new Uint8Array(k.data));
  }
  const { about } = await wrap(TOKEN, "device", "G");
  await assert.rejects(crypto.subtle.exportKey("raw", about.key));
  assert.ok(!Object.values((await wrap(TOKEN, "passkey", "G")).about).some(v => v instanceof CryptoKey), "a passkey's key isn't kept");
});

test("a passkey that gives its secret only when used, or never", async () => {
  clean(); keys.prf = "late";
  assert.equal(await unwrap(await wrap(TOKEN, "passkey", "G")), TOKEN);
  keys.prf = "none";
  await assert.rejects(wrap(TOKEN, "passkey", "G"), NoSecret);
  assert.equal(keys.dropped.length, 1, "it's put away again");
});

test("a wrong password keeps nothing; the right one is offered a passkey, and turned down for good", async () => {
  clean();
  let [game, d] = await visit();
  await unlock(game, newPassword());
  assert.ok(d.said && !d.mine); assert.equal(store.size, 0);
  await unlock(game, PASSWORD);
  assert.ok(d.fresh && d.mine && canPasskey()); hidden();
  await usePasskey(game, false);
  assert.ok(!d.fresh && kept().asked && kept().way === "device" && !d.said); assert.equal(keys.asked, 0);
  assert.ok(await start(game));
  [game, d] = await visit();
  assert.ok(d.mine && !d.fresh && d.mine.kept.asked && opensAlone(game));
  assert.match(await start(game), /\/private\/[0-9a-f]{8}\/g\.html$/);
  await unlock(game, PASSWORD);
  assert.equal(d.fresh, false, "not asked again");
});

test("with a passkey the next visit opens on a press, without the password", async () => {
  clean();
  let [game, d] = await visit();
  await unlock(game, PASSWORD); await usePasskey(game, true);
  assert.equal(kept().way, "passkey"); hidden();
  assert.ok(opensAlone(game) && await start(game)); assert.equal(keys.asked, 1, "making it was enough for this visit's first start");
  [game, d] = await visit();
  assert.equal(opensAlone(game), false);
  press.isActive = true; assert.ok(opensAlone(game));
  assert.ok(await start(game)); assert.equal(keys.asked, 2);
  github = "offline"; assert.ok(await start(game), "the copy here does");
  await usePasskey(game, false);
  assert.equal(kept().way, "device"); assert.equal(keys.dropped.length, 1); assert.ok(calm(d.said));
  await usePasskey(game, true);
  assert.equal(kept().way, "passkey", "and on again, without the password");
});

test("a passkey that's gone or not used falls back to the password", async () => {
  clean();
  let [game, d] = await visit();
  await unlock(game, PASSWORD); await usePasskey(game, true);
  keys.made.clear();
  [game, d] = await visit();
  assert.equal(await start(game), null);
  assert.ok(d.stuck && d.said && d.mine && !d.busy);
  await unlock(game, newPassword());
  assert.ok(d.stuck && kept().way === "passkey", "a wrong password changes nothing");
  await unlock(game, PASSWORD);
  assert.ok(!d.stuck && d.fresh && kept().way === "device");
  assert.ok(await start(game));
});

test("no passkey made, or one of no use here: the game stays ready", async () => {
  clean();
  const [game, d] = await visit();
  await unlock(game, PASSWORD);
  keys.refuse = true; await usePasskey(game, true);
  assert.ok(d.fresh && calm(d.said) && kept().way === "device");
  keys.refuse = false; keys.prf = "none"; await usePasskey(game, true);
  assert.ok(d.fresh && d.mine.kept.asked && kept().asked && !calm(d.said) && kept().way === "device");
  await usePasskey(game, false);
  assert.ok(!d.fresh && await start(game));
});

test("a device opened before keeps working, is encrypted on its next start and can take a passkey", async () => {
  for (const passkeyFirst of [false, true]) {
    clean();
    const old = "private-key-" + LOCK.id;
    store.set(old, await keyFor(PASSWORD));
    store.set("private-package-" + LOCK.id, { name: "G", start: "g.html", etag: "1" }); files.set("private-" + LOCK.id, new Map());
    const [game, d] = await visit();
    assert.ok(d.mine && !d.fresh);
    if (passkeyFirst) await usePasskey(game, true);
    else { github = "offline"; assert.ok(await start(game)); assert.ok(store.has(old)); github = "open"; }
    assert.ok(await start(game));
    assert.ok(!store.has(old)); assert.equal(kept().way, passkeyFirst ? "passkey" : "device"); hidden();
    assert.equal(kept().asked, passkeyFirst, "still to be offered one otherwise");
  }
});

test("without passkeys none is offered; a changed password and forgetting leave nothing", async () => {
  clean(); keys.has = false;
  let [game, d] = await visit();
  await unlock(game, PASSWORD);
  assert.ok(!d.fresh && !canPasskey());
  github = "changed"; assert.equal(await start(game), null); assert.equal(await start(game), null);
  assert.ok(!d.mine && d.said && !kept());
  clean();
  [game, d] = await visit();
  await unlock(game, PASSWORD); await usePasskey(game, true); await forget(game);
  assert.ok(!kept() && !d.mine && !files.size && calm(d.said)); assert.equal(keys.dropped.length, 1);
});
