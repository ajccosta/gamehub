import { test } from "node:test";
import assert from "node:assert/strict";
import { describeSettings, readSettings } from "../src/settings.js";
import darts from "../src/games/darts/index.js";
import { bedAt, centre, nameOf, BEDS, ORDER, R } from "../src/games/darts/board.js";
import { newGame, act, landing, checkout, hintFor, removePlayer, figure, average, CRICKET } from "../src/games/darts/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (settings, n = 2) => newGame(players(n), settings, 1000);
const bed = name => name === "Bull" ? { n: 25, m: 2 } : name === "-" ? null : { n: Number(name.replace(/\D/, "")), m: { T: 3, D: 2 }[name[0]] || 1 };
// Throws darts by name, right in the middle of their beds ("-" misses the board).
function hit(g, ...names) {
  for (const name of names) {
    const [x, y] = name === "-" ? [0, 250] : centre(bed(name)), next = act(g, g.turn, { type: "throw", x, y, push: 1, side: 0 });
    assert.ok(next, name);
    g = next;
  }
  return g;
}

test("the board has the real beds in the real places", () => {
  assert.deepEqual(bedAt(0, 103), { n: 20, m: 3 });
  assert.deepEqual(bedAt(0, -166), { n: 3, m: 2 });
  assert.deepEqual(bedAt(130, 0), { n: 6, m: 1 });
  assert.deepEqual(bedAt(-50, 0), { n: 11, m: 1 });
  assert.deepEqual(bedAt(0, 6), { n: 25, m: 2 });
  assert.deepEqual(bedAt(0, 10), { n: 25, m: 1 });
  assert.deepEqual(bedAt(0, 171), { n: 0, m: 0 });
  assert.equal(ORDER.reduce((a, b) => a + b), 210);
  for (const b of BEDS) assert.deepEqual(bedAt(...centre(b)), { n: b.n, m: b.m }, nameOf(b));
  assert.ok(R.double[1] < R.edge);
});

test("a throw lands on the mark when it's thrown just right, high when hard, low when soft", () => {
  assert.deepEqual(landing({ x: 12, y: 103, push: 1, side: 0 }), { x: 12, y: 103 });
  assert.ok(landing({ x: 0, y: 0, push: 1.05, side: 0 }).y > 20);
  assert.ok(landing({ x: 0, y: 0, push: .95, side: 0 }).y < -20);
  assert.equal(landing({ x: 0, y: 0, push: 1, side: -30 }).x, -30);
});

test("a visit is three darts, and the score comes down", () => {
  let g = hit(start({ variant: "501" }), "T20", "T20");
  assert.equal(figure(g, 0), 381);
  assert.equal(g.turn, 0);
  g = hit(g, "T20");
  assert.equal(figure(g, 0), 321);
  assert.equal(g.turn, 1);
  assert.equal(g.last.total, 180);
  assert.equal(g.stuck.length, 3);
  g = hit(g, "-");
  assert.equal(g.stuck.length, 1);
  assert.equal(figure(g, 1), 501);
  assert.equal(average(g, 0), 180);
});

test("going below zero, to one, or out on a single is bust and gives the visit back", () => {
  for (const last of [["T20"], ["T13"], ["20", "20"]]) {
    let g = start({ variant: "301" });
    g.sheets[0].left = g.before.left = 40;
    g = hit(g, ...last);
    assert.equal(g.last.end, "bust", last.join());
    assert.equal(g.sheets[0].left, 40);
    assert.equal(g.turn, 1);
    assert.equal(g.last.total, 0);
  }
  // A bust on the last dart takes the first two back as well.
  let g = start({ variant: "301" });
  g.sheets[0].left = g.before.left = 60;
  g = hit(g, "10", "10", "T20");
  assert.equal(g.sheets[0].left, 60);
});

test("a double or the bull finishes; with any finish so does a single", () => {
  for (const [left, name] of [[40, "D20"], [50, "Bull"], [2, "D1"]]) {
    const g = start({ variant: "301" });
    g.sheets[0].left = left;
    const end = hit(g, name);
    assert.equal(end.done, true);
    assert.equal(end.winner, 0);
    assert.equal(end.turn, -1);
  }
  let g = start({ variant: "301", finish: "any" });
  g.sheets[0].left = 21;
  g = hit(g, "20");
  assert.equal(g.sheets[0].left, 1);
  assert.equal(hit(g, "1").winner, 0);
});

test("legs: the start goes round and the sheets begin again", () => {
  let g = start({ variant: "301", legs: 2 }, 3);
  g.sheets[0].left = 40;
  g = hit(g, "D20");
  assert.equal(g.done, false);
  assert.deepEqual(g.won, [1, 0, 0]);
  assert.equal(g.turn, 1);
  assert.deepEqual(g.sheets.map(s => s.left), [301, 301, 301]);
  g = hit(g, "1", "1", "1", "1", "1", "1");
  g.sheets[0].left = 32;
  assert.equal(hit(g, "D16").winner, 0);
});

test("checkouts are the ones players know", () => {
  const out = (n, darts = 3, finish = "double") => { const w = checkout(n, darts, finish); return w && w.map(nameOf).join(" "); };
  assert.equal(out(170), "T20 T20 Bull");
  assert.equal(out(167), "T20 T19 Bull");
  assert.equal(out(100), "T20 D20");
  assert.equal(out(40), "D20");
  assert.equal(out(32), "D16");
  assert.equal(out(50, 1), "Bull");
  assert.equal(out(60), "20 D20");
  assert.equal(out(3, 2), "1 D1");
  for (const n of [169, 168, 166, 165, 163, 162, 159, 171, 180, 1]) assert.equal(out(n), null, n);
  for (let n = 2; n <= 158; n++) {
    const way = checkout(n, 3, "double");
    assert.equal(way.reduce((s, b) => s + b.n * b.m, 0), n);
    assert.equal(way.at(-1).m, 2);
  }
  assert.equal(out(20, 1, "any"), "20");
  assert.equal(out(180, 3, "any"), "T20 T20 T20");
  let g = start({ variant: "301" });
  assert.equal(hintFor(g), null);
  g.sheets[0].left = 80;
  assert.ok(hintFor(g));
  g.hint = false;
  assert.equal(hintFor(g), null);
});

test("cricket: three marks close, more score while someone's open, and points decide", () => {
  let g = hit(start({ variant: "cricket" }), "T20", "20", "D20");
  assert.equal(g.sheets[0].marks[0], 3);
  assert.equal(g.sheets[0].points, 60);
  g = hit(g, "T20", "20", "14");
  assert.equal(g.sheets[1].points, 0, "nobody left open");
  // All closed but behind on points: not won yet.
  g.sheets[0] = { marks: CRICKET.map((n, i) => i === 1 ? 2 : 3), points: 0 };
  g.sheets[1].points = 38;
  g.sheets[1].marks[1] = 0;
  g = hit(g, "19");
  assert.equal(g.done, false);
  g = hit(g, "19");
  assert.equal(g.done, false);
  assert.equal(hit(g, "19").winner, 0);
});

test("around the clock: in order, any part of the number, then the bull", () => {
  let g = hit(start({ variant: "clock" }), "1", "3", "T2");
  assert.equal(figure(g, 0), 3);
  g.turn = 0; g.sheets[0].at = 19; g.visit = [];
  g = hit(g, "D20");
  assert.equal(figure(g, 0), "Bull");
  assert.equal(hit(g, "25").winner, 0);
});

test("bad throws are refused and the state isn't touched", () => {
  const g = start({}), was = JSON.stringify(g), ok = { type: "throw", x: 0, y: 0, push: 1, side: 0 };
  for (const a of [null, {}, { ...ok, x: 1e9 }, { ...ok, push: 0 }, { ...ok, push: NaN }, { ...ok, side: "3" }, { ...ok, type: "move" }]) assert.equal(act(g, 0, a), null);
  assert.equal(act(g, 1, ok), null);
  assert.ok(act(g, 0, ok));
  assert.equal(JSON.stringify(g), was);
});

test("a player who leaves is skipped, and the last one left wins", () => {
  let g = removePlayer(start({}, 3), 0);
  assert.equal(g.turn, 1);
  g = hit(g, "20", "20", "20");
  assert.equal(g.turn, 2);
  g = hit(g, "20", "20", "20");
  assert.equal(g.turn, 1);
  g = removePlayer(g, 1);
  assert.equal(g.done, true);
  assert.equal(g.winner, 2);
  assert.equal(removePlayer(g, 2), g);
});

test("the line that sums up the settings says what's out of the ordinary", () => {
  const line = st => describeSettings(darts.settings, readSettings(darts.settings, st), 2);
  assert.equal(line({}), "501 · double out");
  assert.equal(line({ variant: "301", finish: "any", legs: "3", feel: "hard", hint: "off" }), "301 · finish on anything · first to 3 legs · By eye · no checkout hints");
  assert.equal(line({ variant: "cricket" }), "Cricket");
});

test("cricket: the bull's ring is one mark and its middle two, worth 25 each once closed", () => {
  let g = hit(start({ variant: "cricket" }), "Bull", "Bull");
  const bull = CRICKET.indexOf(25);
  assert.deepEqual([g.sheets[0].marks[bull], g.sheets[0].points], [3, 25]);
  g = hit(g, "25");
  assert.deepEqual([g.sheets[0].marks[bull], g.sheets[0].points], [3, 50]);
});

test("cricket: a number only somebody who left had open scores no more", () => {
  const twenty = left => {
    let g = start({ variant: "cricket" }, 3);
    g.sheets[0].marks[0] = g.sheets[1].marks[0] = 3;
    if (left) g = removePlayer(g, 2);
    return hit(g, "T20").sheets[0].points;
  };
  assert.deepEqual([twenty(false), twenty(true)], [60, 0]);
});

test("with any finish, going below zero is still bust", () => {
  const g = start({ variant: "301", finish: "any" });
  g.sheets[0].left = g.before.left = 10;
  const s = hit(g, "20");
  assert.deepEqual([s.last.end, s.sheets[0].left, s.turn], ["bust", 10, 1]);
});

test("somebody leaving out of turn keeps the thrower's visit, and the next leg starts past them", () => {
  let g = hit(start({ variant: "301", legs: 2 }, 3), "20", "20");
  g = removePlayer(g, 1);
  assert.deepEqual([g.turn, g.visit.length, g.sheets[0].left], [0, 2, 261]);
  g.sheets[0].left = 40;
  g = hit(g, "D20");
  assert.deepEqual([g.won[0], g.done, g.turn], [1, false, 2]);
});
