import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Recording, KINDS, BIG } from "../src/games/tabletennis/record.js";
import { Keep } from "../src/games/tabletennis/keep.js";
import { replay } from "../src/games/tabletennis/hand.js";
import { readings } from "../src/games/tabletennis/simulate.js";

const T0 = 5000, WAY = [1, 0, 0], ABOUT = { facing: WAY, id: "K7QM", made: "2026-12-27T10:00:00.000Z", phone: "test", seat: 0 };
const all = readings([{ at: 3000 }, { at: 21000 }], { from: T0, until: T0 + 40000, seed: 2 });
const POINTS = [[9000, 0, "missed"], [21000, 1, "net"], [33000, 0, "out"]];
// A match of three points; `each` sees every frame.
function game({ until = 36000, each = () => {}, before = () => {} } = {}) {
  const r = new Recording(T0, ABOUT, "whole"), how = { tally: { hit: 3 }, score: [[2, 1], [2, 1]] };
  before(r, how);
  let next = 0;
  for (let now = T0 + 20; now <= T0 + until; now += 20) {
    while (all[next] && all[next][1] <= now) r.read(all[next++], now);
    r.step(now, now - 20);
    r.frame(now, true, { x: 0, y: .1, z: .2 }, { at: [-1, 0, .2], n: [1, 0, 0] });
    if ((now - T0) % 4000 === 0) r.event(now, { k: "hit", seat: 0, v: 5 });
    for (const [t, seat, why] of POINTS) if (now === T0 + t) { r.event(now, { k: "point", seat, why }); how.score[1][seat]++; }
    each(r, now);
  }
  return { r, how, end: T0 + until };
}
const plain = v => JSON.parse(JSON.stringify(v));

test("a whole game is recorded at once and until the match ends, with nothing to do meanwhile", () => {
  const { r, how, end } = game({ each: (r, now) => { assert.ok(r.playing); assert.equal(r.tap(now), "", "a thumb ends nothing"); } });
  r.finish(end, "match");
  const f = r.file(how);
  assert.deepEqual([r.stage, f.kind, f.cut, f.score], ["done", "whole", undefined, [[2, 1], [4, 2]]]);
  assert.deepEqual(f.marks, [{ id: "game", from: T0, to: end, by: "match" }]);
  assert.equal(f.play.events.filter(e => e.k === "point").length, 3);
});

test("what became text on the way is the same as what didn't", () => {
  const { r, how, end } = game();
  assert.ok(r.pieces.length > 5 && r.readings.length < all.length / 4, "the phone holds only the last of it");
  r.finish(end);
  const f = r.file(how), whole = all.filter(x => x[1] <= end);
  assert.equal(f.readings.length, whole.length);
  assert.deepEqual(f.readings.map(x => x[0]), whole.map(x => x[0]));
  assert.ok(f.readings.every((x, i) => Math.abs(x[1] - whole[i][1]) < .01));
  assert.equal(f.play.rows.length, 36000 / 40, "every other frame");
  assert.ok(f.play.rows.every((x, i) => !i || x[0] > f.play.rows[i - 1][0]));
  assert.ok(replay(f).path.length > 1000);
});

test("a fast screen doesn't fill the file: a whole game has about thirty rows a second", () => {
  for (const hz of [60, 120, 288]) {
    const r = new Recording(0, {}, "whole");
    for (let i = 0; i < hz * 10; i++) r.frame(i * 1000 / hz, true, { x: 0, y: .1, z: .2 }, null);
    r.stop(10000);
    const n = r.file().play.rows.length;
    assert.ok(n >= 280 && n <= 340, `${hz} Hz: ${n}`);
  }
});

test("it stops by itself when it is too long or too big, says so, and keeps what there was", () => {
  const long = new Recording(0, ABOUT, "whole");
  assert.equal(long.step(KINDS.whole.longest - 1), "");
  assert.equal(long.step(KINDS.whole.longest + 1), "end");
  assert.deepEqual([long.stage, long.file({}).cut, long.file({}).marks.length], ["done", "long", 1]);
  const { r, how } = game({ each: (r, now) => { if (now === T0 + 20000) r.bytes = BIG + 1; } });
  const f = r.file(how);
  assert.deepEqual([r.stage, f.cut], ["done", "big"]);
  assert.ok(f.readings.length > 1000 && f.readings.at(-1)[1] <= T0 + 20100);
});

// A store and locks as a browser's, that outlive a page.
function device() {
  const kv = new Map(), pages = new Map();
  const store = { get: async k => plain(kv.get(k) ?? null), set: async (k, v) => { if (store.full) return false; kv.set(k, plain(v)); return true; }, all: async p => [...kv].filter(([k]) => k.startsWith(p)).map(([, v]) => plain(v)), drop: async p => { for (const k of [...kv.keys()]) if (k.startsWith(p)) kv.delete(k); } };
  return { kv, store, pages, page: name => new Keep({ kv: store, live: { hold: k => pages.set(k, name), held: async k => pages.has(k) } }), shut: name => { for (const [k, n] of pages) if (n === name) pages.delete(k); } };
}

test("a page that goes away in the middle leaves all but its last seconds behind", async () => {
  const d = device(), one = d.page("one");
  let drop;
  const { r, how } = game({ until: 23000, before: (r, how) => { drop = one.follow(r, () => plain(how), () => r.sealed); } });
  await one.queue;
  const two = d.page("two");
  assert.equal(await two.left(), null, "not while that page is there");
  d.shut("one");
  const was = await two.left(), f = JSON.parse(was.parts.join(""));
  assert.deepEqual([was.kind, was.id, was.over, f.cut, f.id], ["whole", "K7QM", false, "reload", "K7QM"]);
  assert.ok(f.readings.at(-1)[1] > T0 + 23000 - 9000 && f.play.rows.length > 300, "no more than some seconds are gone");
  assert.deepEqual([f.marks.length, f.score], [1, [[2, 1], [3, 1]]]);
  assert.ok(f.marks[0].to >= f.readings.at(-1)[1]);
  assert.ok(replay(f).path.length > 500);
  assert.equal(await two.left(), null, "once");
  await was.drop();
  assert.equal(d.kv.size, 0);
  // The first page, not gone after all, puts nothing back.
  await drop(); r.finish(T0 + 24000); await one.queue;
  assert.equal(d.kv.size, 0);
});

test("one that ended but was never sent is whole, and a store that was full for a while loses nothing", async () => {
  const d = device(), one = d.page("one");
  const { r, how, end } = game({ before: (r, how) => one.follow(r, () => how, () => r.sealed) });
  r.finish(end, "match");
  await one.queue; d.shut("one");
  const was = await d.page("two").left();
  assert.equal(was.over, true);
  assert.deepEqual(JSON.parse(was.parts.join("")), r.file(how));

  const e = device(), page = e.page("one"), s = new Recording(0, ABOUT, "whole");
  page.follow(s, () => how, () => s.sealed);
  e.store.full = true;
  for (let t = 20; t < 12000; t += 20) s.read(["o", t, 0, 0, 0], t);
  await page.queue;
  assert.equal(e.kv.size, 0);
  e.store.full = false;
  s.finish(12000); await page.queue; e.shut("one");
  assert.equal(JSON.parse((await e.page("two").left()).parts.join("")).readings.length, 599);
});

test("tools/swings.mjs tells a whole game point by point", () => {
  const { r, how, end } = game(), dir = mkdtempSync(join(tmpdir(), "tt-"));
  r.finish(end, "match");
  try {
    const f = join(dir, "g.json");
    writeFileSync(f, r.text(how).join(""));
    const said = execFileSync(process.execPath, ["tools/swings.mjs", f], { encoding: "utf8" });
    assert.match(said, /3 points, 2:1 to 4:2/);
    const lines = said.split("\n").filter(l => /^ +\d+:\d+ /.test(l)).map(l => l.trim().split(/ +/));
    assert.deepEqual(lines.map(l => [l[0], l[3], l[4], l[5]]), [["3:1", "me", "missed", "2"], ["3:2", "them", "net", "3"], ["4:2", "me", "out", "3"], ["4:2", "-", "1", "0"]], "and what came after the last");
    assert.doesNotMatch(said, /still claimed at rest/);
  } finally { rmSync(dir, { recursive: true }); }
});
