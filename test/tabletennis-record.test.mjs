import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Recording, MOVES, COUNT_MS, COLUMNS, stretches, minute } from "../src/games/tabletennis/record.js";
import { replay } from "../src/games/tabletennis/hand.js";
import { readings, motionOf } from "../src/games/tabletennis/simulate.js";
import * as R from "../src/games/tabletennis/rules.js";

const T0 = 5000, WAY = [1, 0, 0];
// Goes through all the moves as a player would, a frame every 20 ms, with a made-up phone's readings.
function record({ clock = 0, playFor = 9000 } = {}) {
  const r = new Recording(T0, { facing: WAY, phone: "test", seat: 0 }), heard = [], all = readings([{ at: 3000 }], { from: T0, until: 260000, seed: 2 });
  let now = T0, was = now, next = 0;
  while (r.stage !== "done" && now < T0 + 250000) {
    was = now; now += 20;
    while (all[next] && all[next][1] <= now) { const [k, t, ...v] = all[next++]; r.read([k, t + clock, ...v], now); }
    if (r.stage === "say") r.go(now);
    else if (r.move.taps) { if (now % 400 === 0) r.tap(now); }
    else if (r.playing && now - r.since > playFor) r.finish(now);
    if (r.stage === "done") break;
    const cue = r.step(now, was);
    if (cue) heard.push(cue);
    if (cue === "start" && r.move.centre) r.centre(now, WAY);
    r.frame(now, true, { x: 0, y: .1, z: .2 }, { at: [-1, 0, .2], n: [1, 0, 0] });
    if (now % 1000 === 0) r.event(now, { k: "hit", seat: 0, at: 1e6 + now });
  }
  return { r, heard, data: JSON.parse(JSON.stringify(r.file({ tally: { hit: 3 } }))) };
}

test("a recording has every move, one after another, each as long as it should be", () => {
  const { data, heard } = record();
  assert.deepEqual(data.marks.map(m => m.id), MOVES.map(m => m.id));
  data.marks.forEach((m, i) => {
    assert.ok(m.to > m.from && (!i || m.from >= data.marks[i - 1].to), JSON.stringify(m));
    if (MOVES[i].secs && !MOVES[i].play) assert.ok(Math.abs(m.to - m.from - MOVES[i].secs * 1000) <= 20, JSON.stringify(m));
    if (MOVES[i].secs) assert.ok(m.from - data.marks[i - 1].to >= COUNT_MS);
  });
  const timed = MOVES.filter(m => m.secs).length;
  assert.deepEqual(["tick", "start", "end"].map(k => heard.filter(h => h === k).length), [timed * 3, timed, timed - 1], "play was ended by hand");
  assert.equal(data.taps.length, 6);
});

test("the game's side is kept while it is played only, on the readings' clock", () => {
  const { data } = record(), play = data.marks.find(m => m.id === "play"), { columns, rows, events } = data.play;
  assert.deepEqual(columns, COLUMNS);
  assert.ok(rows.length > 400 && rows.every(r => r.length === COLUMNS.length && r[0] >= play.from && r[0] <= play.to));
  assert.ok(events.length >= 8 && events.every(e => e.t >= play.from && e.t <= play.to && e.k === "hit"));
  assert.ok(data.readings[0][1] < data.marks[0].to && data.readings.at(-1)[1] > data.marks.at(-1).from);
});

test("a phone whose sensors keep another clock is put on the page's", () => {
  const { data } = record({ clock: 1.7e12 });
  assert.ok(data.readings.every(r => r[1] >= T0 - 50 && r[1] < T0 + 250000), String(data.readings[0]));
});

test("a move can be done again, skipped, or all of it stopped", () => {
  const r = new Recording(0);
  assert.equal(r.canRedo, false);
  for (const t of [1, 2, 3]) assert.ok(r.tap(t));
  assert.equal(r.tap(4), "");
  r.go(10); r.step(10 + COUNT_MS); r.step(10 + COUNT_MS + 6000);
  assert.equal(r.move.id, "side");
  r.redo(10000);
  assert.equal(r.move.id, "still");
  r.go(10000); r.step(14000); r.step(20000);
  r.skip(20001);
  assert.equal(r.move.id, "up");
  r.go(20001); r.step(24000); r.stop(25000);
  assert.equal(r.stage, "done");
  const f = r.file();
  assert.deepEqual(f.marks.map(m => [m.id, !!m.redone]), [["taps", false], ["still", true], ["still", false], ["up", false]]);
  assert.deepEqual(stretches(f).map(m => m.id), ["taps", "still", "up"]);
  assert.equal(f.marks.at(-1).to, 25000);
  r.read(["o", 25001, 0, 0, 0], 25001);
  assert.equal(r.readings.length, 0);
});

test("both kinds of file play back, and tools/swings.mjs reads them", () => {
  const { data } = record(), old = JSON.parse(JSON.stringify(minute(readings([{ at: 2000 }], { until: 4000 }), WAY, { hit: 1 })));
  assert.ok(replay(data).path.length > 1000 && replay(old).path.length > 100);
  const at = t => replay(data).path.find(h => h.t >= t).p;
  for (const [t] of data.faced) assert.ok(Math.hypot(...at(t)) < .02, "the middle is where the player said");
  const dir = mkdtempSync(join(tmpdir(), "tt-"));
  try {
    const lists = [data, old].map((d, i) => { const f = join(dir, `${i}.json`); writeFileSync(f, JSON.stringify(d)); return execFileSync(process.execPath, ["tools/swings.mjs", f], { encoding: "utf8" }); });
    for (const m of MOVES) assert.match(lists[0], new RegExp(`== ${m.id}\\n`));
    assert.doesNotMatch(lists[1], /==/);
    assert.match(lists[1], /moves from rest to rest/);
    const seen = join(dir, "seen.json");
    writeFileSync(seen, JSON.stringify(minute(motionOf([{ at: 2000 }], { until: 4000, eye: {} }).readings, WAY, {})));
    assert.match(execFileSync(process.execPath, ["tools/swings.mjs", seen], { encoding: "utf8" }), /motion alone strays from the camera by 0\.\d\d m usually/);
    assert.ok(lists.every(l => !/camera/.test(l)));
  } finally { rmSync(dir, { recursive: true }); }
});

test("the match waits while a player isn't ready, and plays the point again afterwards", () => {
  const NOW = 1e6, on = { ...R.newGame([{ name: "Ana" }], { target: 5 }, NOW), ready: [true, true] };
  on.by = 1; on.score = [2, 0]; on.ball.x = 1.55;               // the computer's serve
  const mid = R.advance(on, on.serveAt + 300);
  assert.equal(R.act(mid, 1, { t: "wait" }, mid.t), null, "the computer never waits");
  const held = R.act(mid, 0, { t: "wait" }, mid.t);
  assert.deepEqual(held.ready, [false, true]);
  assert.equal(R.act(held, 0, { t: "wait" }, mid.t), null);
  const later = R.advance(held, mid.t + 60000);
  assert.deepEqual([later.score, later.ball], [[2, 0], held.ball]);
  const again = R.act(later, 0, { t: "ready" }, later.t), next = R.advance(again, again.t + 4000);
  assert.equal(next.ev.filter(e => e.k === "serve").length, 2);
  assert.ok(R.waiting(held) && !R.waiting(again));
});

test("a saved minute can carry the settings, the camera's state and what happened, and reads as before", () => {
  const list = readings([{ at: 2000 }], { until: 4000 }), more = { settings: { help: "lots" }, camera: { state: "unsupported", why: "", places: 0, changes: [{ t: 5, state: "unsupported" }] }, events: [{ t: 1234.56789, k: "lift" }] };
  const data = JSON.parse(JSON.stringify(minute(list, WAY, { hit: 1 }, more)));
  assert.deepEqual([data.v, data.settings.help, data.camera.state, data.events], [1, "lots", "unsupported", [{ t: 1234.568, k: "lift" }]]);
  assert.equal(replay(data).path.length, replay(minute(list, WAY, {})).path.length);
});

test("the camera says why it is off", async () => {
  const { Camera, STATES } = await import("../src/games/tabletennis/camera.js"), nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const withXR = async (secure, xr, start) => {
    Object.defineProperty(globalThis, "navigator", { value: { xr }, configurable: true }); globalThis.isSecureContext = secure;
    globalThis.document ||= { body: {} };
    const c = new Camera(); await c.able(); if (start) await c.start();
    assert.ok(c.changes.every(o => STATES.includes(o.state)));
    return [c.state, c.can];
  };
  const no = name => ({ isSessionSupported: async () => true, requestSession: async () => { throw Object.assign(new Error(), { name }); } });
  try {
    assert.deepEqual(await withXR(false, undefined), ["insecure", false]);
    assert.deepEqual(await withXR(true, undefined), ["missing", false]);
    assert.deepEqual(await withXR(true, { isSessionSupported: async () => false }), ["unsupported", false]);
    assert.deepEqual(await withXR(true, no("x")), ["ready", true]);
    assert.deepEqual(await withXR(true, no("NotAllowedError"), true), ["refused", true]);
    assert.deepEqual(await withXR(true, no("InvalidStateError"), true), ["failed", true]);
  } finally { if (nav) Object.defineProperty(globalThis, "navigator", nav); delete globalThis.isSecureContext; }
});

test("three quick taps end a move, and aren't part of it", () => {
  const r = new Recording(0, {}), at = id => MOVES.findIndex(m => m.id === id), begin = (id, t) => { r.enter(at(id), t); r.go(t); r.step(t + COUNT_MS, t); return t + COUNT_MS; };
  const last = () => r.file().marks.at(-1);
  let t = begin("side", 10000);
  for (const d of [1000, 1300, 2000, 2700]) assert.equal(r.tap(t + d), "", "too slow to count together");
  assert.equal(r.tap(t + 3000), "");
  assert.equal(r.tap(t + 3300), "end");
  assert.deepEqual(last(), { id: "side", from: t, to: t + 2600, by: "taps", taps: [t + 2700, t + 3000, t + 3300] });
  assert.deepEqual([r.move.id, r.stage, r.taps], ["up", "say", []]);
  // Straight after the start: never ends before it began.
  t = begin("up", 30000);
  for (const d of [10, 20, 30]) r.tap(t + d);
  assert.equal(last().to, t);
  // Time still ends one.
  t = begin("wrist", 40000);
  assert.equal(r.step(t + 12000, t + 11980), "end");
  assert.equal(last().by, "time");
  // In play: what the game knew after the taps began is left out, and a fourth tap isn't a closing one.
  t = begin("play", 60000);
  for (const d of [1000, 4950, 5050]) { r.frame(t + d, true, { x: 0, y: 0, z: 0 }, null); r.event(t + d, { k: "hit" }); }
  for (const d of [5000, 5200, 5400]) r.tap(t + d);
  const { play } = r.file();
  assert.deepEqual([play.rows.length, play.events.length, r.move.id], [1, 1, "tapsend"]);
  assert.equal(r.tap(t + 5600), "");
  for (const d of [7000, 7500, 8000]) assert.equal(r.tap(t + d), "tap");
  assert.deepEqual([r.stage, r.taps.length, last().by], ["done", 3, undefined]);
});
