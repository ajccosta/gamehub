// Things to try on the home page: ours, players' feedback shown there once the hub's owner approves it
// (relay/shown.cjs), and that nobody else can approve, read or change any of it. The servers here need
// express and ws; PeerJS, which has no part in this, is a stand-in, so they run without it.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "./page-stub.mjs";
import * as rules from "../src/feedback-rules.js";
import { known } from "../relay/known.mjs";
import { TRIES, readNotes, isTried, setTried } from "../src/tries.js";

after(() => setTimeout(() => process.exit(), 100).unref());   // the page's timers would keep the test alive

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(new URL("../relay/shown.cjs", import.meta.url));
let express = null;
try { express = require("express"); require.resolve("ws"); } catch { express = null; }
const server = (name, f) => test(name, { skip: !express && "the server's packages aren't installed" }, f);
const HUB = "https://ajccosta.github.io", DAY = 864e5, NOW = Date.UTC(2026, 11, 28, 12);
const folder = () => mkdtempSync(join(tmpdir(), "gh-tries-")), wait = ms => new Promise(r => setTimeout(r, ms));
const good = (over = {}) => ({ kind: "idea", text: "More maps, please", lang: "en", ...over });
const HTML = "<img src=x onerror=alert(1)><script>alert(2)</script>";
const NASTY = ["'; DROP TABLE notes; --", "$(reboot)", HTML, "../../etc/passwd", "__proto__", "constructor", "", " ", "x".repeat(5000), "\u0000"];

// Requests to a server: say(path, body) posts (GET without a body) from the hub's page.
const talk = port => (path, body, { origin = HUB, from = "10.0.0.1", method = body === undefined ? "GET" : "POST", raw } = {}) => new Promise((ok, no) => {
  const r = http.request({ port, host: "127.0.0.1", path, method, headers: { ...(origin && { Origin: origin }), "X-Forwarded-For": from } }, res => {
    let text = "";
    res.on("data", d => text += d).on("end", () => { let json = null; try { json = JSON.parse(text); } catch {} ok({ status: res.statusCode, headers: res.headers, text, json }); });
  });
  r.on("error", no);
  r.end(raw ?? (body === undefined ? "" : JSON.stringify(body)));
});

// The whole server as deploy-matchmaker.sh lays it out, with sign-ins checked against a key of the test's own.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(sub) {
  const now = Math.floor(Date.now() / 1000), body = b64({ alg: "RS256", kid: "k" }) + "." + b64({ iss: "https://accounts.google.com", aud: "hub", sub, nonce: "n", iat: now, exp: now + 3600, jti: randomBytes(6).toString("hex") });
  return body + "." + sign("sha256", Buffer.from(body), privateKey).toString("base64url");
}
const deployed = [...readFileSync(join(ROOT, "relay/deploy-matchmaker.sh"), "utf8").match(/^FILES=\(\n([^]*?)^\)/m)[1].matchAll(/"(\S+) (\S+)"/g)];
async function whole(t, { dir = folder(), owner } = {}) {
  const certs = http.createServer((req, res) => res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k" }] })));
  await new Promise(r => certs.listen(0, "127.0.0.1", r));
  for (const [, from, to] of deployed) copyFileSync(join(ROOT, from), join(dir, to));
  writeFileSync(join(dir, "known.json"), execFileSync(process.execPath, [join(ROOT, "relay/known.mjs")]));
  mkdirSync(join(dir, "stub/peer"), { recursive: true });
  writeFileSync(join(dir, "stub/peer/index.js"), "exports.ExpressPeerServer = () => Object.assign((q, s, next) => next(), { on() {} });");
  mkdirSync(join(dir, "stub/ws"), { recursive: true });   // an older ws, as found with other tools, names it differently
  writeFileSync(join(dir, "stub/ws/index.js"), `const ws = require(${JSON.stringify(require.resolve("ws"))}); module.exports = Object.assign(ws, { WebSocketServer: ws.WebSocketServer || ws.Server });`);
  const modules = dirname(dirname(require.resolve("express/package.json")));
  const port = 11000 + Math.floor(Math.random() * 2500), log = { text: "" }, env = { ...process.env };
  delete env.OWNER;
  const child = spawn(process.execPath, [join(dir, "server.cjs")], { stdio: ["ignore", "pipe", "pipe"], env: { ...env, NODE_PATH: join(dir, "stub") + ":" + modules, PORT: port, DATA: join(dir, "data.json"),
    GOOGLE_CLIENT_ID: "hub", GOOGLE_KEYS_URL: `http://127.0.0.1:${certs.address().port}/`, ...(owner !== undefined && { OWNER: owner }) } });
  const stop = () => { child.kill(); certs.close(); };
  t.after(stop);
  for (const s of [child.stdout, child.stderr]) s.on("data", d => log.text += d);
  await new Promise((ok, no) => { child.stdout.once("data", ok); child.once("exit", () => no(new Error(log.text))); });
  const say = talk(port);
  for (let i = 0; i < 200 && ((await say("/gh/shown", undefined, { from: "9.9.9." + i })).status === 503 || (await say("/gh/players", {}, { from: "9.9.9." + i })).status === 503); i++) await wait(30);
  const signIn = async (sub, more) => { const p = (await say("/gh/players/signin", { via: "google", token: token(sub), nonce: "n", name: sub, ...more })).json; return { pid: p.id, secret: p.secret }; };
  const as = (me, what, more, o) => say("/gh/shown", { ...me, do: what, ...more }, o);
  return { say, signIn, as, dir, log, stop, shown: async () => (await say("/gh/shown")).text, send: (n, o) => say("/gh/feedback", n, o) };
}

server("the whole server: only what the owner approves is public, and only its words", async t => {
  const { say, signIn, as, shown, send, dir, log } = await whole(t, { owner: "google:777" });
  const boss = await signIn("777"), other = await signIn("7777"), plain = (await say("/gh/players", { name: "Plain" })).json, guest = { pid: plain.id, secret: plain.secret };
  assert.equal((await send(good({ text: "secret one", name: "Ana" }))).status, 204);
  assert.equal((await send(good({ text: HTML, name: "Rui", game: "ur", about: "friends", may: "public" }))).status, 204);
  assert.equal(await shown(), "[]");

  const seen = (await as(boss, "look")).json;
  assert.deepEqual(seen.waiting.map(n => [n.text, n.name, n.about, n.may]), [[HTML, "Rui", "friends", "public"], ["secret one", "Ana", undefined, undefined]]);
  const [html, secret] = seen.waiting;

  // Everybody else, whatever they ask for: the same refusal, telling nothing, changing nothing.
  const asks = { look: {}, approve: { id: secret.id, text: "x" }, decline: { id: secret.id }, edit: { id: secret.id, text: "x" }, down: { id: secret.id } };
  assert.deepEqual(Object.keys(asks), Object.keys(rules.REQUESTS));
  const wrong = [other, guest, { ...boss, secret: other.secret }, { ...other, pid: boss.pid }, { pid: "google:777", secret: boss.secret }, { pid: "__proto__", secret: "x" }];
  for (const [what, more] of Object.entries(asks)) for (const who of wrong) {
    const r = await as(who, what, more);
    assert.deepEqual([r.status, r.text], [403, "Forbidden"], what);
  }
  for (const origin of ["https://evil.example", "null", "", HUB + ".evil.example"]) assert.equal((await as(boss, "look", {}, { origin })).status, 403);
  assert.equal(await shown(), "[]");
  assert.ok(!existsSync(join(dir, "shown.json")));

  // Shapes that aren't a request, each from a network of its own so the limits don't answer first.
  let n = 0;
  const net = () => ({ from: "10.1." + (n >> 8) + "." + (n++ & 255) });
  for (const v of NASTY) for (const more of [{ do: v }, { do: "approve", id: v, text: "x" }, { do: "look", owner: v }, { do: "look", [v || "x"]: 1 }])
    assert.ok([400, 413, ...(more.id === "constructor" ? [409] : [])].includes((await say("/gh/shown", { ...boss, ...more }, net())).status), JSON.stringify(more).slice(0, 80));
  for (const raw of ["", "x", "null", "[]", "1", '{"__proto__":{"do":"look"}}']) assert.equal((await say("/gh/shown", undefined, { method: "POST", raw, ...net() })).status, 400, raw);
  for (const text of ["", " \n", "\u0000\u202e", "x".repeat(1001), 1, null, ["x"]]) assert.equal((await as(boss, "approve", { id: html.id, text }, net())).status, 400);
  assert.equal(await shown(), "[]");

  // One approved: its words, language and game. Nothing of the sender, the day, the hash or the other note.
  const after = (await as(boss, "approve", { id: html.id, text: HTML })).json;
  assert.deepEqual(after.waiting.map(n => n.text), ["secret one"]);
  const pub = await say("/gh/shown", undefined, { origin: "https://anyone.example" });
  assert.deepEqual(pub.json, [{ id: pub.json[0].id, text: HTML, lang: "en", game: "ur" }]);
  assert.match(pub.headers["content-type"], /^application\/json/);
  assert.equal(pub.headers["x-content-type-options"], "nosniff");
  for (const word of ["secret one", "Rui", "Ana", "friends", "idea", html.id, html.day, boss.pid, "777"]) assert.ok(!pub.text.includes(word), word);
  for (const path of ["/gh/shown.json", "/gh/shown/x", "/gh/feedback", "/gh/shown/../shown.json"]) assert.ok((await say(path)).status >= 400, path);
  assert.equal(statSync(join(dir, "shown.json")).mode & 0o777, 0o600);

  // Reworded, taken down for good, and the other declined for good.
  const id = pub.json[0].id;
  assert.equal((await as(boss, "edit", { id, text: " Better\u0000 words " })).json.shown[0].text, "Better words");
  assert.equal(JSON.parse(await shown())[0].text, "Better words");
  assert.deepEqual((await as(boss, "approve", { id: html.id, text: "again" })).json, { why: "gone" });
  const down = (await as(boss, "down", { id })).json;
  assert.deepEqual([down.shown, down.waiting.length, await shown()], [[], 1, "[]"]);
  assert.deepEqual((await as(boss, "decline", { id: secret.id })).json, { waiting: [], more: 0, shown: [] });
  for (const what of ["approve", "edit"]) assert.equal((await as(boss, what, { id: secret.id, text: "x" })).status, 409);
  assert.doesNotMatch(log.text, /secret one|onerror|Better|Ana|Rui/);   // nothing sent is logged

  // The owner signs in on another device: both are the owner. Signed out, that browser no longer is.
  const phone = await signIn("777");
  assert.equal((await as(phone, "look")).status, 200);
  await say("/gh/players/signout", boss);
  assert.deepEqual([(await as(boss, "look")).status, (await as(phone, "look")).status], [403, 200]);
});

server("nobody is the owner until it's set, not even the only account", async t => {
  const dir = folder();
  for (const owner of [undefined, "", "777", "google:", "google:777 ", "none", "__proto__", "google:778"]) {
    const s = await whole(t, { dir, owner }), me = await s.signIn("777");
    assert.equal((await s.as(me, "look")).status, 403, String(owner));
    assert.equal(await s.shown(), "[]");
    s.stop(); await wait(100);
  }
  const s = await whole(t, { dir, owner: "google:777" });
  assert.equal((await s.as(await s.signIn("777"), "look")).status, 200);
});

// The two routes alone, with limits, a clock and an owner of the test's own.
async function mounted(t, { dir = folder(), limits, now = () => NOW, owner = "google:1", feedbackLimits } = {}) {
  const app = express(), load = async () => ({ rules, known }), hub = { account: "boss" };
  app.set("trust proxy", "loopback");
  const file = join(dir, "shown.json"), notes = join(dir, "notes.jsonl");
  const f = require("./feedback.cjs").feedback(app, "/f", { file: notes, origins: [HUB], limits: feedbackLimits, now, load });
  require("./shown.cjs").shown(app, "/s", { file, origins: [HUB], load, notes: f.notes, owner, limits, now,
    hub: { who: b => b.secret === "s-" + b.pid ? b.pid : null, playerOf: a => a === "google:1" ? hub.account : undefined } });
  app.get("/else", (req, res) => res.send("fine"));
  const srv = await new Promise(r => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  await wait(50);
  const say = talk(srv.address().port), as = (pid, what, more, o) => say("/s", { pid, secret: "s-" + pid, do: what, ...more }, o);
  return { say, as, hub, file, notes, boss: (what, more, o) => as("boss", what, more, o), send: (over, o) => say("/f", good(over), o) };
}

server("notes kept from before stay private, and a deleted owner's player is nobody", async t => {
  const dir = folder();
  const l = o => JSON.stringify(o) + "\n";
  writeFileSync(join(dir, "notes.jsonl"), l({ day: "2026-12-20", ...good({ text: "old and private", name: "Ana" }) }) + "{broken\n" + l({ day: "2026-12-21", ...good({ text: "x", evil: 1 }) }));
  const { say, boss, hub } = await mounted(t, { dir });
  assert.equal((await say("/s")).text, "[]");
  const { waiting } = (await boss("look")).json;
  assert.deepEqual(waiting.map(n => [n.text, n.may]), [["old and private", undefined]]);
  hub.account = undefined;
  assert.equal((await boss("look")).status, 403);
  hub.account = "other";
  assert.equal((await boss("approve", { id: waiting[0].id, text: "x" })).status, 403);
  assert.equal((await say("/s")).text, "[]");
});

server("limits: requests, the owner's own, notes shown and listed, and changes at once", async t => {
  const few = await mounted(t, { limits: { reads: [{ per: 60e3, each: 3, all: 100 }], requests: [{ per: 60e3, each: 4, all: 100 }] } });
  const get = async from => (await few.say("/s", undefined, { from })).status;
  assert.deepEqual([await get("1.1.1.1"), await get("1.1.1.1"), await get("1.1.1.1"), await get("1.1.1.1"), await get("2.2.2.2")], [200, 200, 200, 429, 200]);
  const tries = [];
  for (let i = 0; i < 6; i++) tries.push((await few.as("eve", "look", {}, { from: "1.1.1.1" })).status);
  assert.deepEqual(tries, [403, 403, 403, 403, 429, 429]);
  assert.equal((await few.boss("look", {}, { from: "3.3.3.3" })).status, 200);   // someone else's guessing doesn't lock the owner out
  assert.equal((await few.say("/s", { do: "x".repeat(5000) }, { from: "4.4.4.4" })).status, 413);

  const own = await mounted(t, { limits: { own: [{ per: 60e3, each: 2, all: 2 }] } }), said = [];
  for (let i = 0; i < 3; i++) said.push((await own.boss("look", {}, { from: "1.1.1." + i })).status);
  assert.deepEqual(said, [200, 200, 429]);

  const s = await mounted(t, { limits: { shown: 2, listed: 3 }, feedbackLimits: { triesPerMinute: 1e6 } });
  for (let i = 0; i < 6; i++) assert.equal((await s.send({ text: "n" + i }, { from: "5.5.5." + i })).status, 204);
  const { waiting, more } = (await s.boss("look")).json;
  assert.deepEqual([waiting.map(n => n.text), more], [["n5", "n4", "n3"], 3]);
  // Together: each counts once, and none is lost or shown twice.
  const all = await Promise.all([...waiting, waiting[0]].map((n, i) => s.boss("approve", { id: n.id, text: n.text }, { from: "6.6.6." + i })));
  assert.deepEqual(all.map(r => r.status).sort(), [200, 200, 409, 409]);
  assert.equal((await s.say("/s")).json.length, 2);
  assert.equal(JSON.parse(readFileSync(s.file, "utf8")).shown.length, 2);

  const busy = await mounted(t, { limits: { queue: 1 } });
  await busy.send({ text: "a" }); await busy.send({ text: "b" });
  const w = (await busy.boss("look")).json.waiting, both = await Promise.all(w.map(n => busy.boss("decline", { id: n.id })));
  assert.ok(both.every(r => [200, 503].includes(r.status)) && both.some(r => r.status === 200));
});

server("the file: kept over a restart, safe from a crash, never written over when it can't be read", async t => {
  const dir = folder(), one = await mounted(t, { dir });
  await one.send({ text: "stays" }); await one.send({ text: "no thanks" });
  const [no, yes] = (await one.boss("look")).json.waiting;
  await one.boss("approve", { id: yes.id, text: "stays" }); await one.boss("decline", { id: no.id });
  writeFileSync(one.file + ".tmp", '{"shown":[{"id"');   // a crash while writing
  let two = await mounted(t, { dir });
  assert.deepEqual((await two.say("/s")).json.map(n => n.text), ["stays"]);
  assert.deepEqual((await two.boss("look")).json.waiting, []);
  // Its feedback is deleted after its days, and what's shown isn't.
  const later = await mounted(t, { dir, now: () => NOW + (rules.KEEP_DAYS + 5) * DAY });
  await later.send({ text: "new" });
  assert.deepEqual((await later.say("/s")).json.map(n => n.text), ["stays"]);

  for (const bad of ["", "{", "null", "[]", '{"shown":[{"id":"a"}],"done":[]}', '{"shown":[],"done":[["x"]]}']) {
    writeFileSync(one.file, bad);
    two = await mounted(t, { dir });
    assert.equal((await two.say("/s")).status, 503, bad);
    assert.equal((await two.boss("look")).status, 503);
    assert.equal((await two.say("/else")).text, "fine");
    assert.equal((await two.send({ text: "still works " + bad.length })).status, 204);
    assert.equal(readFileSync(one.file, "utf8"), bad);
  }
  // The disk refuses the change: it's said, and what's shown stays as it was.
  const d3 = folder(), three = await mounted(t, { dir: d3 });
  await three.send({ text: "x" });
  mkdirSync(three.file);
  const id = (await three.boss("look")).json.waiting[0].id;
  assert.equal((await three.boss("approve", { id, text: "x" })).status, 503);
  assert.equal((await three.say("/s")).text, "[]");
});

test("the notes in the table are whole, and a server can't replace them", () => {
  assert.equal(new Set(TRIES.map(n => n.id)).size, TRIES.length);
  for (const n of TRIES) { assert.ok(rules.isNoteId(n.id), n.id); assert.match(n.icon, /^<svg /); assert.ok(n.title && n.text); }
  assert.ok(rules.readNote(good({ about: TRIES[0].id, may: "public" }), known).note);
  const n = { id: "abc", text: HTML, lang: "en", game: "ur" };
  assert.deepEqual(readNotes([n, n, { ...n, id: TRIES[0].id }, { ...n, id: "b", name: "Ana", icon: HTML, title: HTML, game: "nope" }], known), [n, { id: "b", text: HTML, lang: "en" }]);
  for (const odd of [null, undefined, "x", {}, 1, [null, 1, "x", [], {}, { id: "a" }, { ...n, id: HTML }, { ...n, text: 1 }, { ...n, lang: "xx" }]]) assert.deepEqual(readNotes(odd, known), []);
});

test("tried notes are remembered on this device", () => {
  assert.equal(isTried("a"), false);
  setTried("a", true); setTried("b", true); setTried("a", false);
  assert.deepEqual([isTried("a"), isTried("b"), localStorage.getItem("gh-tried")], [false, true, '["b"]']);
  for (let i = 0; i < 400; i++) setTried("n" + i, true);
  assert.equal(JSON.parse(localStorage.getItem("gh-tried")).length, 300);
  localStorage.setItem("gh-tried", "{broken"); setTried("b", true);
  assert.equal(localStorage.getItem("gh-tried"), '["b"]');
  setTried("b", false);
});

// The box itself, on elements that only remember what was put in them.
test("the home page's box: ours without a server, players' only ever as text", async () => {
  const stub = document, byId = {}, html = [];
  class Node {
    constructor(tag) { this.tag = tag; this.kids = []; this.dataset = {}; this.attrs = {}; this.classList = { toggle() {}, add() {}, remove() {} }; this.style = {}; }
    append(...k) { this.kids.push(...k); } replaceChildren(...k) { this.kids = k; }
    setAttribute(k, v) { this.attrs[k] = v; } addEventListener() {} querySelector() { return null; } querySelectorAll() { return []; } focus() {}
    set textContent(v) { this.kids = [String(v)]; } get textContent() { return this.kids.map(k => typeof k === "string" ? k : k.textContent).join(" "); }
    insertAdjacentHTML(where, v) { html.push(v); }
    set innerHTML(v) { html.push(v); } get innerHTML() { return ""; }
  }
  const page = new Proxy(stub, { get: (d, k) => k === "getElementById" ? id => byId[id] ||= new Node(id) : k === "createElement" ? tag => new Node(tag) : stub[k] });
  Object.defineProperty(globalThis, "document", { value: page, configurable: true, writable: true });
  const box = await import("../src/tries-box.js");   // its request fails: page-stub.mjs has no network
  await wait(20);
  assert.ok(byId["try-note"].textContent.includes(TRIES[0].title.k ?? TRIES[0].title));
  assert.equal(byId["try-all"].textContent, "See all (4)");
  box.showPlayers(box.readAnswer([{ id: "abc", text: HTML, lang: "en" }]));
  assert.equal(byId["try-all"].textContent, "See all (5)");
  for (const n of TRIES) setTried(n.id, true);
  box.showPlayers(box.readAnswer([{ id: "abc", text: HTML, lang: "en" }]));
  assert.ok(byId["try-note"].textContent.includes(HTML));
  assert.ok(html.length && !html.some(h => h.includes("onerror")));
});

test("the client's sources never put a player's words in as HTML", () => {
  assert.doesNotMatch(readFileSync(join(ROOT, "src/tries-owner.js"), "utf8"), /innerHTML|insertAdjacentHTML/);
  assert.deepEqual(readFileSync(join(ROOT, "src/tries-box.js"), "utf8").match(/innerHTML = [^;]+/g), ["innerHTML = n.icon || SAID"]);
});
