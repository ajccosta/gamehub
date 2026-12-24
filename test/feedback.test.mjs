// Players' notes: what a note may hold, the file they're kept in, and the server attacked over HTTP.
// Like matchmaker.test.mjs, the parts with a server need its packages (peer, which brings express).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as rules from "../src/feedback-rules.js";
import { known } from "../relay/known.mjs";
import { show } from "../relay/show-feedback.mjs";
import { GAMES } from "../src/games/index.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(new URL("../relay/feedback.cjs", import.meta.url));
let express = null;
try { require.resolve("peer"); express = require("express"); } catch {}
const server = (name, f) => test(name, { skip: !express && "the server's packages aren't installed" }, f);
const HUB = "https://ajccosta.github.io", DAY = 864e5, NOW = Date.UTC(2026, 11, 24, 12);
const folder = () => mkdtempSync(join(tmpdir(), "gh-notes-"));
const good = (over = {}) => ({ kind: "idea", text: "More maps, please", lang: "en", ...over });
const lines = file => existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
const wait = ms => new Promise(r => setTimeout(r, ms));

// Text that means something to a database, a shell, a page, a template or a log. All of it is only text here.
const NASTY = [
  "'; DROP TABLE notes; --", "\" OR 1=1; DELETE FROM players WHERE \"\"=\"", "$(rm -rf /) `reboot` ; cat /etc/passwd | nc evil 1 && true",
  "<script>alert(1)</script><img src=x onerror=alert(1)>", "../../../../etc/passwd", "%s%n%x ${process.exit(1)} {{7*7}}",
  "{\"day\":\"2026-01-01\",\"kind\":\"idea\"}", "\\\"},{\\\"a\\\":1}", "__proto__", "=HYPERLINK(\"http://evil\")",
];

test("a note holds only the known fields, each exactly right", () => {
  const read = n => rules.readNote(n, known);
  assert.deepEqual(read(good({ game: "ur", name: " Ana " })), { note: { ...good(), game: "ur", name: "Ana" } });
  for (const s of NASTY) {
    assert.equal(read(good({ text: s })).note.text, s);
    for (const f of ["kind", "lang", "game"]) assert.ok(read(good({ [f]: s })).error, `${f}: ${s}`);
    assert.equal(read(good({ [s]: "x" })).error, "shape");
  }
  for (const bad of [null, undefined, 1, "x", true, [], [good()], {}]) assert.equal(read(bad).error, "shape");
  for (const f of ["kind", "text", "lang", "game", "name"]) for (const v of [null, 1, true, {}, [], ["idea"], { toString: "x" }, ""])
    assert.ok(read(good({ [f]: v })).error, `${f}: ${JSON.stringify(v)}`);
  for (const f of ["kind", "text", "lang"]) { const n = good(); delete n[f]; assert.equal(read(n).error, "shape"); }
  for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
    assert.equal(read(good({ game: id })).error, "game");
    assert.equal(read(JSON.parse(`{"kind":"idea","text":"a","lang":"en","${id}":{"admin":true}}`)).error, "shape");
  }
  assert.equal(read(Object.create(good())).error, "shape");   // inherited fields don't count
  assert.equal({}.admin, undefined);
  assert.equal(read(good({ text: "x".repeat(rules.MAX_TEXT) })).note.text.length, rules.MAX_TEXT);
  assert.equal(read(good({ text: "x".repeat(rules.MAX_TEXT + 1) })).error, "long");
  assert.equal(read(good({ name: "x".repeat(rules.MAX_NAME + 1) })).error, "shape");
});

test("control, escape and invisible characters are taken out", () => {
  assert.equal(rules.clean("a\x1b[31mred\x1b]0;title\x07\x00\x9b2J\r\nb\u202egnp\u2066\ufeff\u200b\ud800\n\n\n\nc\tq "), "a[31mred]0;title2J\nbgnp\n\nc q");
  assert.equal(rules.oneLine(" a\n\x1b[2J b\u2028c "), "a [2J b c");
  assert.equal(rules.clean("Olá, ação 👩‍👩‍👧 日本"), "Olá, ação 👩‍👩‍👧 日本");
  assert.equal(rules.readNote(good({ text: "\x1b\x00\u202e \n" }), known).error, "shape");   // nothing left
});

test("every game can be named, and the longest note fits a request", () => {
  for (const g of GAMES) assert.ok(known.games.includes(g.id), g.id);
  const { LIMITS } = express ? require("./feedback.cjs") : { LIMITS: { body: 4096 } };
  for (const c of ["語", "\"", "\n.", "😀"]) {
    const text = c.repeat(rules.MAX_TEXT / c.length), n = good({ text, game: "x".repeat(20), name: "語".repeat(16) });
    assert.ok(Buffer.byteLength(JSON.stringify(n)) <= LIMITS.body, c);
  }
});

test("printing notes: nothing for the terminal to obey, and no note passes for another", () => {
  const l = o => JSON.stringify(o) + "\n", day = "2026-12-24";
  const out = show(l({ day, ...good({ text: "one\n2026-12-24 · Idea · forged\x1b[2J\x9b1m\r\x07", name: "A\x1b[1m\nB", game: "ur" }) })
    + "{\"day\":\"2026-12-24\",\"text\":\"cut sho\n" + l({ day: "2026-01-01", ...good({ text: "old" }) })
    + l({ day, kind: "\x1b[2J", text: "odd", lang: "\x1b", game: { a: 1 } }) + l(null) + l([1]), 30, NOW);
  assert.doesNotMatch(out, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/);
  assert.ok(out.startsWith("2 notes in the last 30 days\n"));
  assert.ok(out.includes("\n2026-12-24 · Idea · ur · en · signed \"A[1m B\"\n  | one\n  | 2026-12-24 · Idea · forged"));
  assert.ok(!out.includes("old") && out.includes("3 broken lines left out"));
  // Nor by filling a row of the terminal, so that what follows starts the next one.
  for (const [columns, pad] of [[80, "\u00a0"], [80, "x"], [80, "語"], [40, " x"]]) {
    const rows = show(l({ day, ...good({ text: "nice" + pad.repeat(120) + "2026-12-24 · Problem · the hub" }) }), 30, NOW, columns).split("\n").slice(3, -1);
    assert.ok(rows.length > 1);
    for (const r of rows) assert.ok(r.startsWith("  | ") && r.length + (r.match(/語/g) || []).length < columns, r);
  }
  assert.equal(show("", 30, NOW), "0 notes in the last 30 days\n");
});

server("the file: private, dated, cut lines mended, old notes deleted", async () => {
  const { openStore, LIMITS } = require("./feedback.cjs");
  const file = join(folder(), "notes.jsonl"), l = o => JSON.stringify(o) + "\n";
  let at = NOW;
  const open = (over = {}) => openStore(file, rules, { ...LIMITS, ...over }, () => at);
  let s = open();
  assert.equal(await s.add(good()), "new");
  assert.equal(await s.add(good()), "kept");   // the same again, the answer having got lost
  assert.deepEqual(lines(file), [{ day: "2026-12-24", ...good() }]);
  assert.equal(statSync(file).mode & 0o777, 0o600);

  // A crash in the middle of a line, and one while tidying: whole notes stay, and the next isn't joined on.
  writeFileSync(file, l({ day: "2026-12-23", ...good({ text: "whole" }) }) + '{"day":"2026-12-24","kind":"id', { mode: 0o644 });
  writeFileSync(file + ".tmp", "half a cop");
  s = open();
  assert.equal(await s.add(good({ text: "after" })), "new");
  assert.deepEqual(lines(file).map(n => n.text), ["whole", "after"]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(!existsSync(file + ".tmp"));

  at = NOW + (rules.KEEP_DAYS - 1) * DAY; await s.tidy();
  assert.equal(lines(file).length, 2);
  at += DAY; await s.tidy();
  assert.deepEqual(lines(file).map(n => n.text), ["after"]);
  at += DAY; await s.tidy();
  assert.equal(readFileSync(file, "utf8"), "");

  // Limits: a day's notes (also counted after a restart), the file's size, and what's waiting for the disk.
  const few = { allPerDay: 3 };
  s = open(few);
  for (const [i, want] of ["new", "new", "new", "many"].entries()) assert.equal(await s.add(good({ text: "n" + i })), want);
  assert.equal(await open(few).add(good({ text: "n9" })), "many");
  at += DAY;
  assert.equal(await s.add(good({ text: "n9" })), "new");
  const size = statSync(file).size;
  s = open({ fileBytes: size + 100 });
  assert.equal(await s.add(good({ text: "x".repeat(200) })), "full");
  assert.equal(statSync(file).size, size);
  const burst = await Promise.all(Array.from({ length: 50 }, (_, i) => s.add(good({ text: "b" + i }))));
  assert.ok(burst.includes("busy") && burst.includes("full") && statSync(file).size <= size + 100);
});

server("the file: full days for as long as notes are kept never fill it", async () => {
  const { openStore, LIMITS } = require("./feedback.cjs"), file = join(folder(), "notes.jsonl"), l = o => JSON.stringify(o) + "\n";
  assert.ok((rules.KEEP_DAYS + 1) * LIMITS.dayBytes < LIMITS.fileBytes);
  let at = NOW;
  const open = () => openStore(file, rules, LIMITS, () => at), big = i => good({ text: i + "語".repeat(990) });
  let s = open(), i = 0;
  while (await s.add(big(i)) === "new") i++;
  const day = statSync(file).size;
  assert.ok(day <= LIMITS.dayBytes && day > LIMITS.dayBytes - 3100 && i < LIMITS.allPerDay);
  assert.equal(await open().add(big("again")), "many");   // also after a restart
  await s.tidy();
  assert.equal(await s.add(big("tidied")), "many");
  at += DAY;
  assert.equal(await s.add(big("tomorrow")), "new");
  assert.equal(statSync(file).size, day + Buffer.byteLength(l({ day: "2026-12-25", ...big("tomorrow") })));
});

server("addresses: an IPv6 network counts as one", () => {
  const { network } = require("./feedback.cjs");
  assert.equal(network("::ffff:1.2.3.4"), "1.2.3.4");
  assert.equal(network("2001:db8:0:1::1"), network("2001:0db8:0:1:ffff:1:2:3"));
  assert.notEqual(network("2001:db8:0:1::1"), network("2001:db8:0:2::1"));
  assert.equal(network(undefined), "");
});

// ---- over HTTP ----
// post(body, {from, raw, headers, path, method}) -> {status, headers, text}. from: the address, as Caddy tells it.
const client = (port, prefix) => (body, { from = "9.9.9.9", raw, headers = {}, path = prefix, method = "POST" } = {}) => new Promise((ok, no) => {
  const data = raw ?? (body === undefined ? "" : JSON.stringify(body));
  const r = http.request({ port, host: "127.0.0.1", path, method, headers: { Origin: HUB, "X-Forwarded-For": from, "Content-Length": Buffer.byteLength(data), ...headers } }, res => {
    let text = "";
    res.on("data", d => text += d); res.on("end", () => ok({ status: res.statusCode, headers: res.headers, text }));
  });
  r.on("error", no);
  for (const [k, v] of Object.entries(headers)) if (v === null) r.removeHeader(k);
  r.end(data);
});
// The route alone, with limits and a clock of the test's own.
async function mounted(t, { file = join(folder(), "notes.jsonl"), limits, now } = {}) {
  const app = express();
  app.set("trust proxy", "loopback");
  require("./feedback.cjs").feedback(app, "/f", { file, origins: [HUB], limits, now, load: async () => ({ rules, known }) });
  app.get("/else", (req, res) => res.send("fine"));
  const s = await new Promise(r => { const x = app.listen(0, "127.0.0.1", () => r(x)); });
  t.after(() => s.close());
  await wait(50);
  return { post: client(s.address().port, "/f"), file };
}
const NODE_PATH = express ? require.resolve("peer").replace(/([\\/]node_modules)[\\/]peer[\\/][^]*$/, "$1") : "";
// The real server, laid out as relay/deploy-matchmaker.sh lays it out on the VM.
const deployed = [...readFileSync(join(ROOT, "relay/deploy-matchmaker.sh"), "utf8").match(/^FILES=\(\n([^]*?)^\)/m)[1].matchAll(/"(\S+) (\S+)"/g)];
async function running(t, dir = folder(), env = {}) {
  for (const [, from, to] of deployed) copyFileSync(join(ROOT, from), join(dir, to));
  writeFileSync(join(dir, "known.json"), execFileSync(process.execPath, [join(ROOT, "relay/known.mjs")]));
  const port = 9800 + Math.floor(Math.random() * 900), log = { text: "" };
  const child = spawn(process.execPath, [join(dir, "server.cjs")], { env: { ...process.env, NODE_PATH, PORT: port, DATA: join(dir, "data.json"), ...env }, stdio: ["ignore", "pipe", "pipe"] });
  t.after(() => child.kill());
  for (const s of [child.stdout, child.stderr]) s.on("data", d => log.text += d);
  await new Promise(r => child.stdout.once("data", r));
  const post = client(port, "/gh/feedback");
  for (let i = 0; i < 100 && (await post(good({ kind: "?" }), { from: `10.0.0.${i}` })).status === 503; i++) await wait(30);
  return { post, dir, log, child, file: join(dir, "feedback.jsonl") };
}

server("the deployed server keeps good notes and refuses everything else", async t => {
  const { post, dir, log, file } = await running(t);
  let n = 0;
  const from = () => `20.0.${n >> 8}.${n++ & 255}`;   // a new visitor each time
  const status = async (body, o) => (await post(body, { from: from(), ...o })).status;

  for (const text of NASTY) assert.equal(await status(good({ text, game: "ur", name: "<b>x</b>" })), 204);
  assert.deepEqual(lines(file).map(l => l.text), NASTY);
  assert.deepEqual(Object.keys(lines(file)[0]), ["day", "kind", "text", "lang", "game", "name"]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const before = readFileSync(file, "utf8");

  for (const raw of ["", "x", "[]", "null", "1", "\"x\"", "{", '{"kind":"idea"}', '{"__proto__":{"kind":"idea","text":"x","lang":"en"}}',
    '{"kind":"idea","text":"x","lang":"en","__proto__":{"a":1}}', '{"kind":"idea","text":"x","lang":"en","constructor":{"prototype":{"a":1}}}',
    '{"kind":"idea","text":["x"],"lang":"en"}', '{"kind":"idea","text":"x","lang":"en","ip":"1.1.1.1"}', '{"kind":"idea","text":"x","lang":"en","day":"2099-01-01"}'])
    assert.equal(await status(undefined, { raw }), 400, raw);
  assert.equal(await status(good({ game: "nope" })), 422);
  assert.equal(await status(good({ text: "x".repeat(1001) })), 413);
  assert.equal(await status(good({ text: "x".repeat(1e6) })), 413);
  assert.equal(await status(undefined, { raw: "kind=idea&text=x&lang=en", headers: { "Content-Type": "application/x-www-form-urlencoded" } }), 400);
  assert.ok([400, 415].includes(await status(good(), { headers: { "Content-Encoding": "gzip" } })));

  // Only the hub's pages, and nothing to read.
  for (const Origin of ["https://evil.example", "null", "", HUB + ".evil.example", "http://ajccosta.github.io", HUB.toUpperCase()])
    assert.equal(await status(good({ text: "origin" }), { headers: { Origin } }), 403, Origin);
  for (const method of ["GET", "HEAD", "PUT", "DELETE", "PATCH"]) assert.equal(await status(undefined, { method }), 405, method);
  for (const path of ["/gh/feedback.jsonl", "/gh/feedback/../feedback.jsonl", "/gh/feedback/1", "/gh/feedback/%2e%2e/data.json", "/gh/feedback?x=1"]) {
    const r = await post(undefined, { method: "GET", path, from: from() });
    assert.ok(r.status >= 400 && !r.text.includes("DROP"), path);
  }
  const ask = await post(undefined, { method: "OPTIONS", from: from() });
  assert.equal(ask.status, 204);
  assert.equal(ask.headers["access-control-allow-origin"], HUB);
  assert.equal(readFileSync(file, "utf8"), before);

  // Another encoding is read before the rules see it, so it can't carry an escape character past them.
  const odd = { "Content-Type": "application/json; charset=utf-7" };
  assert.equal(await status(undefined, { raw: '{"kind":"idea","lang":"en","text":"a+AFwAdQAwADAAMQBiAFwAdQAwADAAMAAw-c"}', headers: odd }), 204);
  assert.equal(await status(undefined, { raw: '{"kind":"idea","lang":"en","text":"+ABs-"}', headers: odd }), 400);
  assert.equal(lines(file).at(-1).text, "ac");

  // Forged forwarding: Caddy adds the address it sees last, so what's written before it changes nothing.
  const forged = [];
  for (let i = 0; i < 9; i++) forged.push(await status(good({ text: "forged " + i }), { from: `${i}.${i}.${i}.${i}, 127.0.0.1, 66.6.6.6`, headers: { "X-Real-IP": `5.5.5.${i}`, Forwarded: `for=7.7.7.${i}` } }));
  assert.deepEqual(forged, [204, 204, 204, 204, 204, 204, 429, 429, 429]);
  const v6 = [];
  for (let i = 0; i < 7; i++) v6.push(await status(good({ text: "v6 " + i }), { from: `2001:db8:1:1::${i}` }));
  assert.equal(v6.at(-1), 429);

  // Nothing about who sent it, on disk or in the log; and what was sent isn't logged either.
  for (const f of readdirSync(dir).filter(f => f.startsWith("feedback.json"))) assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), /\b(66\.6\.6\.6|20\.0\.0\.|2001:db8)/);
  assert.doesNotMatch(log.text, /66\.6\.6\.6|20\.0\.0\.|2001:db8|DROP|forged|script/);

  // The rest of the server is as it was.
  const other = async (path, body, method) => { const r = await post(body, { path: "/gh" + path, method: method || (body ? "POST" : "GET"), headers: { Origin: "https://anyone.example" } }); return [r.status, r.headers["access-control-allow-origin"], r.text]; };
  assert.deepEqual(await other("/lobbies"), [200, "*", "[]"]);
  assert.equal((await other("/tournaments"))[0], 200);
  const ana = JSON.parse((await other("/players", { name: "Ana" }))[2]);
  assert.equal(JSON.parse((await other(`/players/${ana.id}`))[2]).name, "Ana");
});

server("a flood stops feedback only, and a day later it's open again", async t => {
  let at = NOW;
  const { post, file } = await mounted(t, { now: () => at, limits: { triesPerMinute: 1e6, notesPerDay: 4, allPerDay: 10 } });
  const many = async (count, from) => { const got = {}; for (const r of await Promise.all(Array.from({ length: count }, (_, i) => post(good({ text: `${from} ${i}` }), { from })))) got[r.status] = (got[r.status] || 0) + 1; return got; };
  assert.deepEqual(await many(15, "1.1.1.1"), { 204: 4, 429: 11 });
  await many(15, "1.1.1.2"); await many(15, "1.1.1.3");
  assert.equal(lines(file).length, 10);
  assert.equal((await post(good(), { from: "1.1.1.9" })).status, 429);
  assert.equal((await post(undefined, { path: "/else", method: "GET" })).text, "fine");
  at += DAY;
  assert.equal((await post(good(), { from: "1.1.1.1" })).status, 204);
});

server("a full or broken store answers so, and the rest carries on", async t => {
  const full = await mounted(t, { limits: { fileBytes: 50 } });
  assert.equal((await full.post(good())).status, 507);
  assert.equal(lines(full.file).length, 0);

  const file = join(folder(), "notes.jsonl");
  mkdirSync(file);   // can't be read or written
  const errors = t.mock.method(console, "error", () => {});
  const broken = await mounted(t, { file });
  assert.equal((await broken.post(good({ text: "secret words" }))).status, 503);
  assert.equal((await broken.post(undefined, { path: "/else", method: "GET" })).text, "fine");
  assert.ok(errors.mock.callCount() > 0);
  assert.ok(!JSON.stringify(errors.mock.calls.map(c => c.arguments)).includes("secret"));
  rmSync(file, { recursive: true });
  assert.equal((await broken.post(good())).status, 204);   // mended without a restart
});

server("killed while writing, the server comes back with every note it had said it kept", async t => {
  const dir = folder(), one = await running(t, dir), kept = [];
  const sending = Array.from({ length: 60 }, (_, i) => one.post(good({ text: `k${i}` }), { from: `30.0.0.${i}` }).then(r => { if (r.status === 204 && kept.push(`k${i}`) === 5) one.child.kill("SIGKILL"); }, () => {}));
  await Promise.all(sending);
  assert.ok(kept.length >= 5);
  const two = await running(t, dir);
  assert.equal((await two.post(good({ text: "back" }), { from: "30.0.1.1" })).status, 204);
  const now = lines(two.file).map(n => n.text);
  for (const k of [...kept, "back"]) assert.ok(now.includes(k), k);
});

server("without its files, feedback is off and the server still runs", async t => {
  const dir = folder(), a = await running(t, dir);
  a.child.kill();
  const port = 9100 + Math.floor(Math.random() * 100);
  rmSync(join(dir, "feedback.cjs"));
  const child = spawn(process.execPath, [join(dir, "server.cjs")], { env: { ...process.env, NODE_PATH, PORT: port, DATA: join(dir, "data.json") }, stdio: ["ignore", "pipe", "ignore"] });
  t.after(() => child.kill());
  await new Promise(r => child.stdout.once("data", r));
  assert.equal((await client(port, "/gh/lobbies")(undefined, { method: "GET" })).status, 200);
});
