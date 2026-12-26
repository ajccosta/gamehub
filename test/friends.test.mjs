// Accounts and friends: the rules (src/friends-rules.js), what the server does with them (relay/friends.cjs,
// with a stand-in for the rest of the hub's server) and the deployed server as a whole. The server's tests
// skip when its packages aren't installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as rules from "../src/friends-rules.js";
import { forgetPlayer, isGone, newTournament, joinTournament, startTournament, reportMatch } from "../src/league.js";

const require = createRequire(new URL("../relay/matchmaker-server.cjs", import.meta.url));
let express = null, WebSocket = null;
try { express = require("express"); WebSocket = require("ws"); } catch { /* not installed */ }
const server = (name, f) => test(name, { skip: !express && "the server's packages aren't installed" }, f);
const HUB = "https://ajccosta.github.io", DAY = 864e5, NOW = Date.UTC(2026, 11, 26, 12), TODAY = rules.dayOf(NOW);
const wait = ms => new Promise(r => setTimeout(r, ms));
const NASTY = ["'; DROP TABLE people; --", "\" OR \"\"=\"", "$(rm -rf /)`reboot`", "<img src=x onerror=alert(1)>", "../../../etc/passwd",
  "__proto__", "constructor", "toString", "hasOwnProperty", "", " ", "x".repeat(5000), "\u0000", "%s%n"];

const code = n => rules.CODE_CHARS[n % 31].repeat(9) + rules.CODE_CHARS[Math.floor(n / 31)];
function bookOf(...ids) {
  const book = rules.newBook();
  ids.forEach((id, i) => book.people[id] = rules.newPerson(code(i)));
  return book;
}
const act = (book, what, a, b, day = TODAY) => rules.FRIEND_ACTIONS[what](book, a, b, day);
const see = (book, id, { here = {}, now = NOW } = {}) => rules.viewOf(book, id, { nameOf: x => book.people[x] ? x.toUpperCase() : undefined, devicesOf: x => here[x] || [], now });
const ids = list => list.map(x => x.id);

test("asking, answering, taking back and unfriending", () => {
  const book = bookOf("a", "b", "c");
  assert.equal(act(book, "add", "a", "a"), "you");
  assert.equal(act(book, "add", "a", "b"), "ok");
  assert.deepEqual([ids(see(book, "a").asked), ids(see(book, "b").asks), see(book, "a").friends], [["b"], ["a"], []]);
  assert.equal(act(book, "accept", "a", "b"), "none");   // only the one asked can say yes
  assert.equal(act(book, "accept", "c", "a"), "none");
  assert.equal(act(book, "accept", "b", "a"), "ok");
  assert.deepEqual([ids(see(book, "a").friends), ids(see(book, "b").friends), see(book, "a").asked, see(book, "b").asks], [["b"], ["a"], [], []]);
  assert.equal(act(book, "add", "a", "b"), "friend");
  assert.equal(act(book, "remove", "b", "a"), "ok");
  assert.deepEqual([see(book, "a").friends, see(book, "b").friends], [[], []]);
  assert.equal(act(book, "remove", "b", "a"), "none");
  act(book, "add", "a", "c");
  assert.equal(act(book, "cancel", "a", "c"), "ok");
  assert.deepEqual([see(book, "a").asked, see(book, "c").asks], [[], []]);
  act(book, "add", "a", "c"); act(book, "add", "c", "a");   // both asked: friends at once
  assert.deepEqual(ids(see(book, "c").friends), ["a"]);
});

test("declined, blocked and unanswered all look the same to the one who asked", () => {
  const views = ["nothing", "decline", "block"].map(what => {
    const book = bookOf("a", "b");
    act(book, "add", "a", "b");
    if (what !== "nothing") assert.equal(act(book, what, "b", "a"), "ok");
    const said = act(book, "add", "a", "b");               // asking again says nothing either
    return JSON.stringify([said, see(book, "a", { here: { b: [{ at: NOW }] } })]);
  });
  assert.equal(new Set(views).size, 1);
  // Someone already blocked asks for the first time: the same answer, and nothing arrives.
  const book = bookOf("a", "b");
  act(book, "add", "a", "b"); act(book, "block", "b", "a"); act(book, "cancel", "a", "b");
  assert.equal(act(book, "add", "a", "b"), "ok");
  assert.deepEqual([ids(see(book, "a").asked), see(book, "b").asks], [["b"], []]);
  // A full list says so whether or not one is blocked.
  book.people.b.asks = Object.fromEntries(Array.from({ length: rules.MAX.asks }, (_, i) => ["x" + i, TODAY]));
  act(book, "cancel", "a", "b");
  assert.equal(act(book, "add", "a", "b"), "full");
  // The one who blocked has to unblock before asking; then the old request, still waiting, makes them friends.
  book.people.b.asks = {};
  act(book, "add", "a", "b");
  assert.equal(act(book, "add", "b", "a"), "blocked");
  assert.equal(act(book, "unblock", "b", "a"), "ok");
  assert.equal(act(book, "add", "b", "a"), "ok");
  assert.deepEqual(ids(see(book, "b").friends), ["a"]);
});

test("nothing can be done to someone by their id alone", () => {
  for (const what of ["accept", "decline", "cancel", "remove", "block", "unblock"]) {
    const book = bookOf("a", "b"), before = JSON.stringify(book);
    for (const id of ["b", "nobody", "__proto__", "constructor"]) assert.equal(act(book, what, "a", id), "none", `${what} ${id}`);
    assert.equal(JSON.stringify(book), before, what);
  }
});

test("lists have limits, on both sides, and requests an end", () => {
  const many = n => Array.from({ length: n }, (_, i) => "p" + i), book = bookOf("a", "b", ...many(rules.MAX.asked + 1));
  for (const id of many(rules.MAX.asked)) assert.equal(act(book, "add", "a", id), "ok");
  assert.equal(act(book, "add", "a", "p" + rules.MAX.asked), "many");
  book.people.a.friends = many(rules.MAX.friends);
  act(book, "add", "b", "a");
  assert.equal(act(book, "accept", "a", "b"), "many");
  book.people.a.asks = {}; book.people.b.asked = {}; book.people.b.asks.a = TODAY;
  assert.equal(act(book, "accept", "b", "a"), "full");
  // Out of sight the day it expires, and out of the file at the next tidying.
  const old = bookOf("a", "b");
  act(old, "add", "a", "b", TODAY - rules.ASK_DAYS + 1);
  assert.equal(rules.tidy(old, TODAY), 0);
  assert.equal(see(old, "b").asks.length, 1);
  assert.equal(see(old, "b", { now: NOW + DAY }).asks.length, 0);
  assert.equal(rules.tidy(old, TODAY + 1), 2);
  assert.deepEqual([old.people.a.asked, old.people.b.asks], [{}, {}]);
});

test("status is for friends, expires, and hiding looks like being away", () => {
  const book = bookOf("a", "b", "c"), here = { b: [{ at: NOW }, { at: NOW, playing: "ur", room: "ABCDE" }], c: [{ at: NOW }] };
  act(book, "add", "a", "b"); act(book, "accept", "b", "a"); act(book, "add", "a", "c");
  const v = see(book, "a", { here });
  assert.deepEqual(v.friends[0], { id: "b", name: "B", pic: null, is: "playing", game: "ur", room: "ABCDE" });
  assert.deepEqual(v.asked[0], { id: "c", name: "C", pic: null });          // no status before they accept
  assert.ok(!JSON.stringify(see(book, "c", { here }).asks).includes("is"));
  const at = now => see(book, "a", { here, now }).friends[0];
  assert.equal(at(NOW + rules.AWAY_AFTER - 1).is, "playing");
  const away = at(NOW + rules.AWAY_AFTER);
  assert.deepEqual(away, { id: "b", name: "B", pic: null, is: "offline" });
  book.people.b.hidden = true;
  assert.deepEqual(at(NOW), away);
  book.people.b.hidden = false;
  book.people.b.friends = [];                                                // one-sided, however it came to be
  assert.deepEqual(at(NOW), away);
  assert.deepEqual(rules.statusOf([{ at: NOW, playing: "" }], false, NOW), { is: "playing" });
  assert.deepEqual(rules.statusOf([{ at: NOW, room: "ABCDE" }], false, NOW), { is: "online", room: "ABCDE" });
  // What a friend sees of someone holds none of their settings, code or lists.
  assert.deepEqual(Object.keys(v.friends[0]).sort(), ["game", "id", "is", "name", "pic", "room"]);
});

const who = { pid: "abcdefghij", secret: "s" };
test("a request holds only what its action takes, each exactly right", () => {
  const read = b => rules.readRequest({ ...who, ...b });
  const good = [{ do: "look" }, { do: "here", tab: "abcd1234", playing: "ur", peer: "gamehub-v1-abcde", token: "t" }, { do: "here", tab: "abcd1234", playing: "" },
    { do: "add", code: "x" }, { do: "block", who: "abcdefghij" }, { do: "set", hidden: true, pic: { figure: "cat", colour: "red" } },
    { do: "keep", kept: { theme: "dark", language: "pt-PT", sound: 0.5, talk: "hold", portals: ["1-lobby"] } },
    { do: "played", played: { ur: [3, 1] } }, { do: "delete", sure: true }];
  for (const b of good) {
    assert.deepEqual(read(b), { ...who, ...b });
    assert.equal(read({ ...b, extra: 1 }), null);
    assert.equal(rules.readRequest({ ...b, pid: who.pid }), null);
    for (const k of Object.keys(b)) for (const bad of [null, undefined, {}, [], 7, NaN, { toString: null }])
      if (!(["kept", "played"].includes(k) && JSON.stringify(bad) === "{}") && !(k !== "do" && bad === undefined && !(rules.REQUESTS[b.do].must || []).includes(k))) assert.equal(read({ ...b, [k]: bad }), null, `${b.do}.${k} ${JSON.stringify(bad)}`);
    for (const s of NASTY) for (const k of Object.keys(b)) if (!["code", "token"].includes(k) && !(k === "peer" && /^[a-z]+$/.test(s)) && !(k === "tab" && s === "toString") && !(k === "playing" && /^[a-z]*$/.test(s) && s.length < 25)) assert.equal(read({ ...b, [k]: s }), null, `${b.do}.${k} ${s.slice(0, 20)}`);
  }
  for (const s of NASTY) assert.equal(read({ do: "look", [s]: 1 }), null);
  assert.equal(read(JSON.parse('{"do":"look","__proto__":{"x":1}}')), null);
  for (const bad of [null, 1, "x", [], [good[0]]]) assert.equal(rules.readRequest(bad), null);
  for (const kept of [{ theme: "pink" }, { sound: 2 }, { sound: "1" }, { portals: ["A b"] }, { portals: Array(201).fill("a") }, { name: "x" }, JSON.parse('{"__proto__":1}')]) assert.equal(read({ do: "keep", kept }), null);
  for (const p of [[0, 0], [1, 2], [1.5, 0], [1001, 0], [1], [1, 0, 0], "11", [-1, 0]]) assert.equal(read({ do: "played", played: { ur: p } }), null);
  assert.equal(read({ do: "delete", sure: false }), null);
});

test("codes, however typed, and links", () => {
  const c = "ABCDE23456";
  for (const s of [c, "abcde 23456", " abcde-23456 ", "https://x.y/z/#friend=" + c, "#friend=abcde23456"]) assert.equal(rules.codeIn(s), c, s);
  for (const s of [...NASTY, "ABCDE2345", c + "7", "ABCDE2345O", null, 5]) assert.equal(rules.codeIn(s), "");
  assert.ok(new Set(rules.CODE_CHARS).size ** rules.CODE_LENGTH > 5e14);
});

test("what is kept joins, or the newer wins; totals only of known games", () => {
  const p = rules.newPerson("x");
  const known = { chambers: ["a", "b", "c"] };
  rules.keep(p, { theme: "dark", portals: ["a", "b", "made-up"] }, known);
  rules.keep(p, { theme: "light", portals: ["b", "c"] }, known);
  assert.deepEqual(p.kept, { theme: "light", portals: ["a", "b", "c"] });
  rules.addPlayed(p, { ur: [2, 1], nope: [5, 0] }, ["ur"]);
  rules.addPlayed(p, { ur: [1, 0] }, ["ur"]);
  assert.deepEqual(p.played, { ur: [3, 1] });
});

test("someone who deletes their account leaves everyone's lists, histories and tournaments", () => {
  const book = bookOf("a", "b", "c", "d");
  act(book, "add", "a", "b"); act(book, "accept", "b", "a"); act(book, "add", "c", "b"); act(book, "add", "b", "d");
  book.people.d.blocked = ["b"];
  rules.forget(book, "b");
  assert.ok(!JSON.stringify(book).includes('"b"'));

  const people = ["a", "b", "c", "d"].map(id => ({ id, name: id.toUpperCase() }));
  const made = (owner, start) => {
    let t = newTournament({ code: "AAAAA", name: "T", game: "ur", format: "knockout", owner: people.find(p => p.id === owner), at: NOW });
    for (const p of people) if (p.id !== owner) t = joinTournament(t, p) || t;
    return start ? startTournament(t, 1) : t;
  };
  const db = { players: Object.fromEntries(people.map(p => [p.id, { name: p.name, ratings: {}, history: p.id === "a" ? [{ game: "ur", vs: [{ id: "b", name: "B" }] }] : [] }])),
    secrets: { a: ["x"], b: ["y"] }, accounts: { "google:1": "b", "google:2": "a" }, results: [{ key: "k", ids: ["a", "b"], winners: [1] }],
    tournaments: { OPEN1: made("a"), OPEN2: made("b"), PLAY1: made("b", true) } };
  forgetPlayer(db, "b", "mark");
  assert.ok(!/"b"|"B"/.test(JSON.stringify(db)), JSON.stringify(db));
  assert.deepEqual([Object.keys(db.tournaments), Object.keys(db.accounts), db.players.a.history[0].vs], [["OPEN1", "PLAY1"], ["google:2"], [{ id: null, name: "" }]]);
  // The bracket goes on to its end: whoever meets the one who is gone goes through.
  let t = db.tournaments.PLAY1;
  assert.equal(t.players.filter(p => isGone(p.id)).length, 1);
  for (let i = 0; i < 9 && t.phase === "play"; i++) {
    const m = t.matches.find(x => !x.winner);
    assert.ok(m && !m.players.some(isGone), "nobody waits for someone who is gone");
    t = reportMatch(t, m.id, m.players[0]);
  }
  assert.equal(t.phase, "done");
});

// ---- the server

const folder = () => mkdtempSync(join(tmpdir(), "gh-friends-"));
const asker = port => async (body, { from = "9.9.9.9", origin = HUB, method = "POST", type = "text/plain" } = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/f`, { method, headers: { Origin: origin, "X-Forwarded-For": from, "Content-Type": type }, body: method === "POST" ? typeof body === "string" ? body : JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a bare status */ }
  return { status: r.status, json, text, headers: r.headers };
};
// Players named by a letter: id "aaaaaaaaaa", secret "sa". Peers and tokens as `peers` says.
const pid = l => l.repeat(10);
async function started(t, { limits, file = join(folder(), "friends.json"), now = () => NOW } = {}) {
  const app = express(), names = Object.fromEntries([..."abcdefgh"].map(l => [pid(l), l.toUpperCase()])), peers = {}, listed = new Set(), linked = new Set(), calls = [];
  app.set("trust proxy", true);
  const made = require("./friends.cjs").friends(app, "/f", { file, origins: [HUB], now, limits: { saveAfter: 5, ...limits }, load: async () => ({ rules, games: ["ur", "xadrez"], chambers: ["1-lobby", "1-a"] }),
    hub: { signedIn: () => linked, who: b => names[b.pid] !== undefined && b.secret === "s" + b.pid[0] ? b.pid : null, nameOf: id => Object.hasOwn(names, id) ? names[id] : undefined,
      hosting: (p, tok) => Object.hasOwn(peers, p) && peers[p] === tok ? p.slice(-5).toUpperCase() : null, peerIsOn: p => Object.hasOwn(peers, p), listed: p => listed.has(p),
      signOutOthers: (id, secret) => calls.push(["others", id, secret]), erase: async id => { calls.push(["erase", id]); delete names[id]; }, dataOf: id => ({ id, name: names[id] }) } });
  const srv = await new Promise(r => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const ask = asker(srv.address().port), as = (l, what, more = {}, opt) => ask({ pid: pid(l), secret: "s" + l, do: what, ...more }, opt);
  for (let i = 0; i < 50 && (await as("h", "look")).status === 503; i++) await wait(10);
  const begin = async (...ls) => { const out = {}; for (const l of ls) out[l] = (await as(l, "start")).json; return out; };
  const befriend = async (a, b) => { const c = (await as(b, "start")).json.code; await as(a, "start"); await as(a, "add", { code: c }); return as(b, "accept", { who: pid(a) }); };
  return { ask, as, begin, befriend, file, peers, listed, linked, calls, names, made };
}

server("a stranger's page, a wrong secret or a wrong shape gets nothing", async t => {
  const { ask, as, begin } = await started(t);
  const { a } = await begin("a", "b");
  for (const origin of ["https://evil.example", "null", HUB + ".evil.example", HUB.toUpperCase()]) {
    const r = await ask({ pid: pid("a"), secret: "sa", do: "look" }, { origin });
    assert.deepEqual([r.status, r.headers.get("access-control-allow-origin"), r.text.includes(a.code)], [403, null, false]);
  }
  assert.equal((await ask("", { method: "GET" })).status, 405);
  for (const secret of ["sb", "", "x", ...NASTY]) assert.ok([400, 403].includes((await ask({ pid: pid("a"), secret, do: "look" })).status));
  for (const id of ["nobody", ...NASTY]) assert.ok([400, 403].includes((await ask({ pid: id, secret: "sa", do: "look" })).status));
  // b's secret with a's id, for every action there is, changes nothing and tells nothing.
  const fields = { tab: "abcd1234", code: a.code, who: pid("b"), kept: { theme: "dark" }, played: { ur: [1, 0] }, sure: true };
  for (const [what, { must = [] }] of Object.entries(rules.REQUESTS)) {
    const r = await ask({ pid: pid("a"), secret: "sb", do: what, ...Object.fromEntries(must.map(k => [k, fields[k]])) });
    assert.deepEqual([r.status, r.json], [403, null], what);
  }
  assert.deepEqual((await as("a", "look")).json, a);
  for (const bad of ["", "{", "null", "[]", "1", '"x"', "x".repeat(20000)]) assert.ok([400, 413].includes((await ask(bad)).status), bad.slice(0, 9));
  assert.equal((await as("a", "nope")).status, 400);
  assert.equal((await as("a", "look")).headers.get("cache-control"), "no-store");
});

server("codes find people, ids don't, and a bad code is like an unknown one", async t => {
  const { as, begin } = await started(t, { limits: { own: [{ per: 6e4, each: 1e3, all: 1e3 }], codes: [{ per: 6e4, each: 1e3, all: 1e3 }] } });
  const { a, b } = await begin("a", "b");
  assert.match(b.code, /^[A-Z2-9]{10}$/);
  assert.notEqual(a.code, b.code);
  assert.deepEqual((await as("a", "peek", { code: b.code.toLowerCase() })).json, { name: "B", pic: null });
  const missing = await as("a", "peek", { code: "ABCDE23456" });
  for (const s of [pid("b"), "gone", ...NASTY.filter(s => s.length < 65)]) for (const what of ["peek", "add"]) {
    const r = await as("a", what, { code: s });
    assert.deepEqual([r.status, r.text], [missing.status, missing.text], s);
  }
  // A new code ends the old one.
  const fresh = (await as("b", "code")).json.code;
  assert.equal((await as("a", "add", { code: b.code })).status, 404);
  assert.equal((await as("a", "add", { code: fresh })).status, 200);
  assert.equal((await as("a", "add", { code: a.code })).json.why, "you");
});

server("friends see each other's status; nobody else does", async t => {
  let now = NOW;
  const { as, begin, befriend, peers, listed } = await started(t, { now: () => now });
  await befriend("a", "b"); await begin("c");
  const seen = async (l = "a") => { const { id, name, pic, ...rest } = (await as(l, "look")).json.friends[0]; return rest; };
  const here = more => as("b", "here", { tab: "abcd1234", ...more });
  assert.deepEqual(await seen(), { is: "offline" });
  await here(); assert.deepEqual(await seen(), { is: "online" });
  await here({ playing: "ur" }); assert.deepEqual(await seen(), { is: "playing", game: "ur" });
  await here({ playing: "secret-game" }); assert.deepEqual(await seen(), { is: "playing" });   // not one this server knows
  assert.deepEqual((await as("c", "look")).json.friends, []);
  // A room: only with its token, and only if it's on the open list or b said friends may join.
  peers["gamehub-v1-abcde"] = "tok";
  const room = token => here({ peer: "gamehub-v1-abcde", token });
  await room("wrong"); listed.add("gamehub-v1-abcde"); assert.deepEqual(await seen(), { is: "online" });
  await room("tok"); assert.deepEqual(await seen(), { is: "online", room: "ABCDE" });
  listed.clear(); assert.deepEqual(await seen(), { is: "online" });
  await as("b", "set", { open: true }); assert.deepEqual(await seen(), { is: "online", room: "ABCDE" });
  delete peers["gamehub-v1-abcde"]; assert.deepEqual(await seen(), { is: "online" });
  // Hiding, going, being away and unfriending all end it.
  await as("b", "set", { hidden: true }); await here(); assert.deepEqual(await seen(), { is: "offline" });
  await as("b", "set", { hidden: false }); await here(); assert.deepEqual(await seen(), { is: "online" });
  now += rules.AWAY_AFTER; assert.deepEqual(await seen(), { is: "offline" });
  await here(); assert.equal((await as("b", "bye", { tab: "abcd1234" })).status, 204); assert.deepEqual(await seen(), { is: "offline" });
  await here(); await as("b", "block", { who: pid("a") });
  assert.deepEqual((await as("a", "look")).json.friends, []);
});

server("one player can't act for, read or undo another", async t => {
  const { as, begin, befriend } = await started(t);
  await befriend("a", "b");
  const { c } = await begin("c", "d");
  await as("d", "add", { code: c.code });
  const before = JSON.stringify([(await as("a", "look")).json, (await as("c", "look")).json]);
  for (const what of ["accept", "decline", "cancel", "remove", "block", "unblock"]) for (const target of ["a", "c", "e"])
    assert.equal((await as("b", what, { who: pid(target === "a" ? "d" : target) })).status, 404);
  assert.equal((await as("b", "look", { who: pid("c") })).status, 400);
  assert.equal(JSON.stringify([(await as("a", "look")).json, (await as("c", "look")).json]), before);
  const data = (await as("b", "data")).text;
  for (const secret of [c.code, "sb", "online"]) assert.ok(!data.includes(secret));
});

server("the file: private, whole at every moment, nothing about who's online, back after a restart", async t => {
  const one = await started(t);
  await one.befriend("a", "b");
  await one.as("a", "here", { tab: "abcd1234", playing: "ur" });
  await one.as("a", "keep", { kept: { theme: "dark", portals: ["1-a"] } });
  await one.as("a", "played", { played: { ur: [2, 1], nope: [1, 0] } });
  const all = Array.from({ length: 30 }, (_, i) => one.as("a", "keep", { kept: { sound: i / 30 } }));
  for (let i = 0; i < 40; i++) { if (existsSync(one.file)) JSON.parse(readFileSync(one.file, "utf8")); await wait(2); }   // a copy taken any time
  await Promise.all(all); await wait(60);
  assert.equal(statSync(one.file).mode & 0o777, 0o600);
  assert.ok(!/abcd1234|playing|"at"/.test(readFileSync(one.file, "utf8")));
  const two = await started(t, { file: one.file }), v = (await two.as("a", "look")).json;
  assert.deepEqual([v.friends.map(f => f.name), v.played, v.kept.theme, v.kept.portals], [["B"], { ur: [2, 1] }, "dark", ["1-a"]]);
  assert.equal((await two.as("c", "start")).status, 200);
  assert.equal((await two.as("c", "add", { code: v.code })).status, 200);
});

server("a file it can't read is left as it is, and friends stay off", async t => {
  for (const bad of ["{", "[]", "null", '{"people":1}']) {
    const file = join(folder(), "friends.json");
    writeFileSync(file, bad);
    const quiet = console.error; console.error = () => {};
    try { const { as } = await started(t, { file }); assert.equal((await as("a", "start")).status, 503); } finally { console.error = quiet; }
    assert.equal(readFileSync(file, "utf8"), bad);
  }
});

server("limits: per account, per network, on codes tried, on people and on size", async t => {
  const window = each => [{ per: 60e3, each, all: 1e6 }];
  let s = await started(t, { limits: { own: window(5) } });
  let got = []; for (let i = 0; i < 7; i++) got.push((await s.as("a", "look", {}, { from: `9.9.${i}.1` })).status);
  assert.deepEqual(got, [200, 200, 200, 200, 200, 429, 429]);           // whatever address it comes from
  assert.equal((await s.as("b", "look")).status, 200);
  s = await started(t, { limits: { codes: window(3) } });
  await s.begin("a", "b");
  got = []; for (let i = 0; i < 5; i++) got.push((await s.as("a", i % 2 ? "peek" : "add", { code: "ABCDE23456" })).status);
  assert.deepEqual(got, [404, 404, 404, 429, 429]);
  s = await started(t, { limits: { requests: window(4) } });
  got = []; for (let i = 0; i < 5; i++) got.push((await s.as("a", "look", {}, { from: "8.8.8.8" })).status);
  assert.deepEqual(got.at(-1), 429);
  assert.equal((await s.as("a", "look", {}, { from: "8.8.4.4" })).status, 200);
  s = await started(t, { limits: { people: 1 } });
  await s.begin("a");
  assert.equal((await s.as("b", "start")).status, 507);
  s = await started(t, { limits: { fileBytes: 10 } });
  await s.begin("a"); await wait(60);
  assert.equal((await s.as("a", "keep", { kept: { theme: "dark" } })).status, 507);
  assert.equal((await s.as("a", "look")).status, 200);
  assert.equal((await s.as("a", "delete", { sure: true })).status, 204);   // leaving always works
});

server("deleting takes effect on disk before it's answered; signing others out names only this secret", async t => {
  const { as, befriend, file, calls } = await started(t, { limits: { saveAfter: 1e6 } });
  await befriend("a", "b");
  assert.equal((await as("b", "delete")).status, 400);                    // not without saying so
  assert.equal((await as("b", "others")).status, 204);
  assert.equal((await as("b", "delete", { sure: true })).status, 204);
  assert.ok(!readFileSync(file, "utf8").includes(pid("b")));
  assert.deepEqual(calls, [["others", pid("b"), "sb"], ["erase", pid("b")]]);
  assert.equal((await as("b", "look")).status, 403);
  assert.deepEqual((await as("a", "look")).json.friends, []);
});

server("the whole server: friends, a hosted room, and everything of a deleted player gone", async t => {
  const port = 14000 + Math.floor(Math.random() * 3000), dir = folder(), log = { text: "" };
  const child = spawn(process.execPath, ["relay/matchmaker-server.cjs"], { env: { ...process.env, PORT: port, DATA: join(dir, "data.json") }, stdio: ["ignore", "pipe", "pipe"] });
  t.after(() => child.kill());
  for (const s of [child.stdout, child.stderr]) s.on("data", d => log.text += d);
  await new Promise(r => child.stdout.once("data", r));
  const post = async (path, body) => { const r = await fetch(`http://127.0.0.1:${port}/gh${path}`, { method: "POST", headers: { Origin: HUB }, body: JSON.stringify(body) }), s = await r.text(); return { status: r.status, json: s.startsWith("{") ? JSON.parse(s) : null }; };
  for (let i = 0; i < 100 && ((await post("/players", {})).status === 503 || (await post("/friends", {})).status === 503); i++) await wait(50);
  const player = async name => { const { id, secret } = (await post("/players", { name })).json; return { id, secret, ask: (what, more) => post("/friends", { pid: id, secret, do: what, ...more }) }; };
  const ana = await player("Ana"), bo = await player("<b>Bo</b>");
  const { code } = (await ana.ask("start")).json;
  await bo.ask("start"); await bo.ask("add", { code });
  assert.deepEqual((await ana.ask("accept", { who: bo.id })).json.friends.map(f => f.name), ["<b>Bo</b>"]);
  const ws = new WebSocket(`ws://127.0.0.1:${port}/gh/peerjs?key=peerjs&id=gamehub-v1-abcde&token=tok`);
  t.after(() => ws.terminate());
  await new Promise(r => ws.once("message", r));
  await bo.ask("set", { open: true });
  await bo.ask("here", { tab: "abcd1234", playing: "ur", peer: "gamehub-v1-abcde", token: "tok" });
  const f = (await ana.ask("look")).json.friends[0];
  assert.deepEqual([f.is, f.game, f.room], ["playing", "ur", "ABCDE"]);
  // The public record of a player says nothing of any of this.
  const open = await (await fetch(`http://127.0.0.1:${port}/gh/players/${ana.id}`)).text();
  for (const word of [code, bo.id, "friends"]) assert.ok(!open.includes(word), word);
  // A second browser signed out by the first, then the player deleted.
  assert.equal((await bo.ask("others")).status, 204);
  assert.equal((await bo.ask("delete", { sure: true })).status, 204);
  const files = ["data.json", "friends.json"].map(n => readFileSync(join(dir, n), "utf8")).join("");
  assert.ok(files.includes(ana.id) && !files.includes(bo.id) && !files.includes("<b>Bo</b>"));
  assert.equal((await bo.ask("look")).status, 403);
  assert.ok(!log.text.includes(ana.id) && !log.text.includes(code) && !log.text.includes(ana.secret), log.text);
});

server("one network can't use up what everyone shares, and deleting always works", async t => {
  const from = l => ({ from: `10.0.0.${l.charCodeAt(0)}` }), per = 6e4;
  const { as, begin } = await started(t, { limits: { codes: [{ per, each: 9, all: 9 }], codesFrom: [{ per, each: 2, all: 4 }],
    data: [{ per, each: 1, all: 9 }], dataFrom: [{ per, each: 2, all: 2 }] } });
  await begin("a", "b", "c", "d");
  const code = "ABCDEFGHJK".slice(0, rules.CODE_LENGTH), peek = l => as(l, "peek", { code }, from(l));
  const one = [];
  for (const l of ["a", "b", "c"]) one.push((await as(l, "peek", { code }, from("a"))).status);
  assert.deepEqual([one[2], (await peek("d")).status === 429], [429, false]);
  assert.equal((await as("a", "data")).status, 200);
  assert.equal((await as("a", "data")).status, 429);
  assert.equal((await as("b", "data")).status, 200);
  assert.equal((await as("c", "data")).status, 429);
  assert.equal((await as("c", "delete", { sure: true })).status, 204);
});

server("accounts nobody uses end, but not those with Google; the last day is for its owner only", async t => {
  let at = NOW;
  const file = join(folder(), "friends.json"), first = await started(t, { file, now: () => at });
  await first.befriend("a", "b"); await first.begin("c");
  at += 100 * DAY;
  await first.as("a", "look");
  const day = new Date(at).toISOString().slice(0, 10);
  assert.equal((await first.as("a", "data")).json.friends.lastDay, day);
  assert.ok(!("seen" in (await first.as("b", "look")).json.friends[0]));
  assert.ok(!(await first.as("b", "look")).text.includes("lastDay"));
  await wait(60);
  const book = JSON.parse(readFileSync(file, "utf8")), today = rules.dayOf(at);
  assert.deepEqual([book.people[pid("a")].seen, book.people[pid("c")].seen], [today, today - 100]);
  assert.deepEqual(rules.idle(book, today + 80, new Set()), [pid("c")]);
  assert.deepEqual(rules.idle(book, today + 80, new Set([pid("c")])), []);
  assert.deepEqual(rules.idle(book, today + 79, new Set()), []);
  at += 200 * DAY;
  const later = await started(t, { file, now: () => at });
  await wait(60);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8")).people), []);
  assert.equal((await later.as("h", "look")).status, 200);
});
