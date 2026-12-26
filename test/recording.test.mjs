import { test } from "node:test";
import assert from "node:assert/strict";
import { GAMES, gameById } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { diff, patch } from "../src/recording/patch.js";
import { GameLog, LIMITS, readPart, readRoom } from "../src/recording/log.js";
import { tell, wallAt, posAt, stepAt, sceneAt, TAIL, endAt } from "../src/recording/story.js";
import { Shelf, KEEP } from "../src/recording/shelf.js";
import { shelf, recordable, versionOf, setRecording, recordRoom, recordLive, stopRecording, lastRecording, hasRecording } from "../src/recording/recorder.js";
import { pack, unpack, playable } from "../src/recording/file.js";
import { mp4 } from "../src/recording/mp4.js";
import { shape } from "../src/recording/video.js";
import { saves, fileName } from "../src/save.js";
import { playDemo, SEATS } from "./recording-play.mjs";

// The browser's store, in memory, copying what goes in and out as IndexedDB does.
const memory = () => {
  const all = new Map();
  return {
    data: all,
    get: async (k, or) => all.has(k) ? structuredClone(all.get(k)) : or,
    set: async (k, v) => { all.set(k, structuredClone(v)); },
    all: async p => [...all].filter(([k]) => k.startsWith(p)).map(([, v]) => structuredClone(v)),
    drop: async p => { for (const k of [...all.keys()]) if (k.startsWith(p)) all.delete(k); },
  };
};
const json = v => JSON.parse(JSON.stringify(v));

test("a patch takes one state to the next, whatever changed", () => {
  const cases = [
    [{ a: 1, b: [1, 2, 3], c: { d: null } }, { a: 2, b: [1, 5], c: { d: 0, e: [] } }],
    [[1, 2], [1, 2, { x: 1 }]], [{ a: 1 }, {}], [{ a: [1] }, { a: { 0: 1 } }], [null, { a: 1 }], [{ a: 1 }, 3], [{ a: undefined, b: NaN }, { a: 1, b: 2 }],
  ];
  for (const [a, b] of cases) { const was = json(a); assert.deepEqual(patch(json(a), json(diff(json(a), b))), json(b)); assert.deepEqual(json(a), was); }
  assert.equal(diff({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), undefined);
});

for (const game of GAMES.filter(recordable)) test(`${game.name}: the recording ends in the game's own last state`, () => {
  const { parts, last } = playDemo(game, { max: 400 }), story = tell(parts, { waits: !!game.view.live, ...game.recording });
  assert.deepEqual(sceneAt(story, story.steps.length - 1).state, json(last));
  assert.ok(story.length > 0 && Number.isFinite(story.length));
  // Every part can be read by itself.
  const { state } = sceneAt(tell(parts.slice(-1)), tell(parts.slice(-1)).steps.length - 1);
  assert.deepEqual(state, json(last));
});

test("a log is cut into parts by time, lines and size", () => {
  const out = [], limits = { ...LIMITS, span: 1000, lines: 20, bytes: 3000 }, log = new GameLog({ limits, out: (n, text) => { out[n] = text; } });
  for (let i = 0; i < 500; i++) log.update({ seats: SEATS(2), game: { i, pad: "x".repeat(i % 50) } }, [0], {}, i * 10);
  log.end(5000);
  assert.ok(out.length > 10);
  for (const text of out) {
    const lines = text.split("\n");
    assert.ok(lines.length <= 20 && text.length < 3000 + 200, `${lines.length} lines, ${text.length} long`);
    const steps = readPart(text);
    assert.ok(steps.at(-1).at - steps[0].at <= 1000);
  }
  assert.equal(readPart(out.at(-1)).at(-1).state.i, 499);
});

test("live data where only the newest counts is thinned, but where a piece stopped is kept", () => {
  const texts = [], log = new GameLog({ latest: true, out: (n, text) => { texts[n] = text; } });
  log.update({ seats: SEATS(2), game: { a: 1 } }, [0], {}, 0);
  for (let i = 1; i <= 200; i++) log.live(0, { x: i }, i * 5, i * 5);
  log.live(1, { x: "y".repeat(LIMITS.item) }, 1000, 1001);
  log.end(2000);
  const lives = readPart(texts[0]).filter(s => s.live);
  assert.ok(lives.length < 30, `${lives.length} kept`);
  assert.equal(lives.at(-1).live.data.x, 200);
});

test("a recording holds the game, the seats' names and nothing else of the room", () => {
  const texts = [], log = new GameLog({ out: (n, text) => { texts[n] = text; } });
  const seats = SEATS(2).map((s, i) => ({ ...s, id: "SECRET-id" + i, token: "SECRET", owner: "SECRET", voice: { on: "SECRET" } }));
  log.update({ code: "SECRET", chat: [{ text: "SECRET" }], history: "SECRET", seats, game: { a: 1 }, last: "SECRET" }, [1], { fast: true }, 0);
  log.update({ code: "SECRET", chat: [{ text: "SECRET 2" }], seats, game: { a: 2 } }, [1], { fast: true }, 10);
  log.end(20);
  assert.ok(!texts.join().includes("SECRET"));
  assert.deepEqual(readPart(texts[0])[0].room, { seats: json(readRoom({ seats, mine: [] })).seats.map(s => ({ ...s, ai: undefined })), mine: [1], settings: { fast: true } });
});

test("whose hands may be shown comes from the device that recorded, and never shows a demo's open hand", () => {
  const seats = SEATS(3).map(s => ({ ...s, ctrl: "demo" }));   // a view shows a demo's hand face up
  const r = readRoom({ seats, mine: [1, 9, -1, "0"], settings: null });
  assert.deepEqual(r.mine, [1]);
  assert.ok(r.seats.every(s => !("ctrl" in s)));
  assert.equal(readRoom({ seats: [{ name: "a", color: "url(http://x)" }, { name: "b", color: "red;}" }], mine: [] }).seats[1].color, "");
});

test("long waits are cut, and the two times agree", () => {
  const log = [], l = new GameLog({ out: (n, text) => { log[n] = text; } });
  const at = [0, 1000, 11000, 12000, 3612000];
  at.forEach((ms, i) => l.update({ seats: SEATS(2), game: { i } }, [0], {}, ms));
  l.end(at.at(-1));
  const story = tell(log.filter(Boolean));
  assert.ok(story.length < 12000 + TAIL, story.length);
  for (const ms of at) assert.equal(wallAt(story, posAt(story, ms)), ms);
  for (let i = 0; i < at.length; i++) assert.equal(sceneAt(story, stepAt(story, at[i])).state.i, i);
  assert.ok(tell(log.filter(Boolean), { waits: true }).length > story.length);
});

test("the end moves with the last thing's own time, and nothing before it does", () => {
  const log = [], l = new GameLog({ out: (n, text) => { log[n] = text; } });
  [0, 1000, 30000].forEach((ms, i) => l.update({ seats: SEATS(2), game: { i } }, [0], {}, ms));
  l.end(30000);
  const story = tell(log.filter(Boolean)), last = posAt(story, 30000), end = last + 14000 + TAIL;
  endAt(story, end);
  assert.equal(story.length, end);
  assert.equal(posAt(story, 30000), last);
  assert.equal(wallAt(story, end), 30000 + 14000 + TAIL);
  assert.equal(posAt(story, 30000 + 14000), last + 14000);
  assert.equal(wallAt(story, posAt(story, 1000)), 1000);
});

test("the shelf keeps the last few games, each up to a size, and forgets on demand", async () => {
  const kv = memory(), s = new Shelf({ kv, max: 1000 });
  const put = (id, at, n, size, done = false) => { const c = cards[id] ||= { id, at, parts: [], bytes: 0 }; return s.put(c, n, "x".repeat(size), { at, until: at }, done); };
  const cards = {};
  for (let i = 0; i < KEEP + 3; i++) await put("g" + i, i, 0, 10);
  assert.deepEqual((await s.list()).map(c => c.id), Array.from({ length: KEEP }, (_, i) => "g" + (KEEP + 2 - i)));
  assert.equal([...kv.data.keys()].filter(k => k.startsWith("rec-part/")).length, KEEP);
  // Too big: its beginning goes.
  for (let n = 1; n < 6; n++) await put("g7", 7, n, 400);
  const big = await s.get("g7");
  assert.ok(big.bytes <= 1000 && big.cut);
  assert.equal((await s.parts(big)).length, big.parts.length);
  assert.equal([...kv.data.keys()].filter(k => k.startsWith("rec-part/g7/")).length, big.parts.length);
  // Deleted while it's still being played: it doesn't come back.
  await s.remove("g7");
  await put("g7", 7, 6, 10);
  assert.equal(await s.get("g7"), null);
  // Finished parts are gzipped, and read back the same.
  await put("g6", 6, 1, 5000, true);
  const c = await s.get("g6");
  assert.ok(c.bytes < 200);
  assert.equal((await s.parts(c))[1], "x".repeat(5000));
  await s.clear();
  assert.equal(kv.data.size, 0);
});

// A room as a guest's device has it.
const room = (gameId, game, more) => ({ phase: "game", gameId, code: "ABCDE", startedAt: 5, seats: SEATS(2), settings: {}, game, ...more });

test("a game is recorded without anybody asking, unless the player turned it off", async t => {
  t.after(() => setRecording(false));   // its timer would keep the tests from ending
  shelf.kv = memory();
  let r = 0;
  const game = gameById("chainpop"), rand = () => r = (r + 0.37) % 1, play = async (n, startedAt) => {
    let g = game.newGame(SEATS(2), Object.fromEntries(game.settings.map(s => [s.key, s.def])), 1000);
    recordRoom(room("chainpop", g, { startedAt }), [1], 1000);
    for (let i = 1; i <= n; i++) { const now = 1000 + i * 500, d = game.demo(g, rand); g = (d && game.act(g, d.seat ?? game.turnOf(g), d.action, now)) || (game.tick && game.tick(g, now)) || g; recordRoom(room("chainpop", g, { startedAt }), [1], 1000 + i * 500); }
    return g;
  };
  assert.equal(hasRecording(), false);
  setRecording(false);
  await play(5, 1);
  assert.equal((await shelf.list()).length, 0);

  setRecording(true);
  const g = await play(5, 2);
  recordLive(0, { x: 1 }, 3600, 3700);
  const card = await lastRecording(), steps = (await shelf.parts(card)).flatMap(readPart);
  assert.equal(card.v, versionOf(game));
  assert.deepEqual(card.mine, [1]);
  assert.ok(!card.over && playable(card));
  assert.deepEqual(sceneAt({ steps }, steps.length - 1).state, json(g));
  assert.ok(steps.some(s => s.live));
  // Back in the lobby it stays; a game nobody played doesn't.
  recordRoom({ phase: "lobby" }, [1], 5000);
  await play(0, 3);
  stopRecording(6000);
  assert.deepEqual((await shelf.list()).map(c => c.id), [card.id]);
  // Turning it off halfway forgets that game.
  await play(4, 4);
  assert.equal(hasRecording(), true);
  setRecording(false);
  assert.equal(hasRecording(), false);
  assert.deepEqual((await shelf.list()).map(c => c.id), [card.id]);
});

test("a game that isn't recorded doesn't offer the one before it", async t => {
  t.after(() => setRecording(false));
  shelf.kv = memory();
  setRecording(true);
  const g = { done: false }, ur = gameById("ur").newGame(SEATS(2), {}, 0);
  recordRoom(room("ur", ur, { startedAt: 7 }), [0], 0);
  assert.equal(hasRecording(), true);
  recordRoom(room("highway", g, { startedAt: 8 }), [0], 10);
  assert.equal(hasRecording(), false);
});

test("pages in a frame of their own aren't recorded", () => {
  assert.equal(recordable(gameById("highway")), false);
  assert.ok(GAMES.filter(recordable).length >= 30);
});

test("a file gives back the same recording, only of a finished game, and refuses anything else", async () => {
  const game = gameById("ur"), { parts } = playDemo(game), card = { v: versionOf(game), gameId: "ur", at: 1.7e12, over: true };
  const back = await unpack(await pack(card, parts));
  assert.deepEqual(back.parts, parts);
  assert.deepEqual(back.card, card);
  await assert.rejects(pack({ ...card, over: false }, parts));
  const raw = o => new Blob([JSON.stringify(o)]), good = { gamehub: "recording", v: "1.1", gameId: "ur", at: 0, parts };
  assert.ok(playable((await unpack(raw(good))).card));
  assert.equal(playable((await unpack(raw({ ...good, v: "0.9" }))).card), false);
  for (const bad of [{ ...good, gamehub: 1 }, { ...good, gameId: "nope" }, { ...good, gameId: "highway" }, { ...good, parts: [] }, { ...good, parts: [1] }, null])
    await assert.rejects(unpack(raw(bad)));
  await assert.rejects(unpack(new Blob(["hello"])));
});

test("a game whose state changed raises its version, and older recordings are refused", () => {
  assert.notEqual(versionOf({ recording: { v: 2 } }), versionOf({}));
});

test("a video file: its boxes add up, and it lasts as long as it should", () => {
  const frames = [0, 40, 1000].map((at, i) => ({ data: new Uint8Array(10 + i).fill(i + 1), at, key: !i }));
  const parts = mp4({ codec: "avc1.64001f", description: new Uint8Array([1, 100, 0, 31, 255]), width: 1280, height: 720, frames, length: 2000 });
  const bytes = Buffer.concat([].concat(parts).map(p => Buffer.from(p.buffer ? p : new Uint8Array(p))));
  const names = [];
  for (let i = 0; i < bytes.length; i += bytes.readUInt32BE(i)) names.push(bytes.toString("latin1", i + 4, i + 8));
  assert.deepEqual([...names].sort(), ["ftyp", "mdat", "moov"]);
  const mvhd = bytes.indexOf("mvhd") + 4;
  assert.equal(bytes.readUInt32BE(mvhd + 16) / bytes.readUInt32BE(mvhd + 12), 2);
  for (const f of frames) assert.ok(bytes.includes(Buffer.from(f.data)));
});

test("a video is wide or tall like the screen, 720 lines on its short side", () => {
  for (const s of [shape(1400, 900), shape(390, 844)]) assert.equal(Math.min(s.w, s.h) * s.scale, 720);
  assert.ok(shape(390, 844).h > shape(390, 844).w);
  assert.equal(fileName("Pool 2026-12-24 1530", "mp4"), "Pool-2026-12-24-1530.mp4");
  assert.ok(saves("mp4"));
});
