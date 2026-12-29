// Somebody on the keyboard and somebody with a controller, or two controllers: whose instructions a game shows
// (src/pad/using.js), and what one does to the other.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeUsing, HANDS, SOON, LONG } from "../src/pad/using.js";
import { makeHand } from "../src/pad/pointer.js";

const FRAME = 16;
// Plays `turns`, each [who, how long it's used, how long before the next], frame by frame as pad.js does -> what
// was shown, each time it changed.
function play(u, turns, t = 0) {
  const seen = [];
  const look = () => { const s = JSON.stringify(u.shown(t)); if (s !== seen.at(-1)) seen.push(s); };
  for (const [who, held, rest] of turns) {
    for (const end = t + held; t < end; t += FRAME) { if (who === HANDS) u.handsUsed(t, true); else u.touch(who, t); look(); }
    for (const end = t + rest; t < end; t += FRAME) look();
  }
  return { t, seen: seen.map(s => JSON.parse(s)) };
}
const both = { hands: true, pads: [0] }, pad = { hands: false, pads: [0] }, keys = { hands: true, pads: [] };
const times = (n, ...turns) => Array.from({ length: n }, () => turns).flat();

test("two people, one on the keyboard and one on a controller: both kinds of instructions, without a change", () => {
  const u = makeUsing();
  u.people = 2;
  u.begin(0, [HANDS, 0]);
  assert.deepEqual(play(u, times(200, [0, 90, 110], [HANDS, 60, 140])).seen, [both]);
});

test("the same in a game of long turns, and through a pause nobody plays in", () => {
  const u = makeUsing();
  u.people = 2;
  u.begin(0, [HANDS, 0]);
  const { t, seen } = play(u, times(6, [0, 100, 40e3], [HANDS, 100, 40e3]));
  assert.deepEqual(seen, [both]);
  assert.deepEqual(u.shown(t + 30 * 60e3), both);
});

test("two people the hub counts as one are told apart by their alternating", () => {
  const u = makeUsing();
  u.begin(0, [0]);
  const { t, seen } = play(u, times(8, [0, 100, 400], [HANDS, 100, 400]));
  assert.deepEqual(seen, [pad, both], "the keyboard's come at its first key, and stay");
  assert.deepEqual(play(u, [[0, 100, 2 * SOON], [HANDS, 100, 2 * SOON], [0, 100, 0]], t).seen, [both]);
});

test("one person who changes sees the new instructions at once and only those soon, with nothing going back and forth", () => {
  const u = makeUsing();
  u.begin(0, [0]);
  let r = play(u, [[0, 3000, 500], ...times(20, [HANDS, 100, 300])]);
  assert.deepEqual(r.seen, [pad, both, keys]);
  r = play(u, times(20, [0, 100, 300]), r.t);
  assert.deepEqual(r.seen, [both, pad]);
  // Only touched once and left at that: it still settles.
  r = play(u, [[HANDS, 16, SOON + 100]], r.t);
  assert.deepEqual(r.seen, [both, keys]);
  assert.ok(SOON <= 5000);
});

test("somebody who leaves the game to the other takes their instructions along, in the end", () => {
  const u = makeUsing();
  u.people = 2;
  u.begin(0, [HANDS, 0]);
  assert.deepEqual(play(u, times(LONG / 1000 + 10, [0, 500, 500])).seen, [both, pad]);
});

test("two controllers of different kinds: both kinds of pictures, without a change", () => {
  const u = makeUsing();
  u.people = 2;
  u.begin(0, [0]);
  assert.deepEqual(play(u, times(100, [0, 90, 90], [1, 90, 90])).seen, [pad, { hands: false, pads: [0, 1] }]);
  u.drop(0);
  assert.deepEqual(u.shown(40e3), { hands: false, pads: [1] }, "one that's unplugged goes at once");
});

test("a key in a game never lets go of what a controller holds; over a menu it does, for one person", () => {
  const u = makeUsing();
  u.begin(0, [0]);
  assert.equal(u.handsUsed(100, true), false);
  assert.equal(u.handsUsed(200, false), true);
  u.people = 2;
  u.touch(0, 300);
  assert.equal(u.handsUsed(400, true), false);
  assert.equal(u.handsUsed(500, false), false);
});

test("the loop leaves all of this to the rule, and only controllers alone hide what a game says about its keys", () => {
  const read = f => readFileSync(new URL(`../src/pad/${f}`, import.meta.url), "utf8");
  assert.match(read("pad.js"), /if \(game && !using\.handsUsed\([^\n]*\) return;\n\s*use\(null\);/);
  assert.match(read("pad.css"), /\.pad-only \.pad-swap/);
  assert.doesNotMatch(read("pad.css"), /\.pad-on \.pad-swap/);
});

test("a controller pressing something keeps the focus on the board, where the keyboard's player holds keys", t => {
  const had = { document: globalThis.document, window: globalThis.window, MouseEvent: globalThis.MouseEvent, PointerEvent: globalThis.PointerEvent };
  t.after(() => Object.assign(globalThis, had));
  let blurs = 0;
  const thing = writes => ({ isConnected: true, parentElement: null, contains(e) { return e === this; }, dispatchEvent: () => true, matches: () => writes, blur: () => { blurs++; } });
  const button = thing(false);
  Object.assign(globalThis, { window: globalThis, MouseEvent: class {}, PointerEvent: class {}, document: { body: thing(false), activeElement: thing(false), elementFromPoint: () => button } });
  const hand = makeHand();
  hand.press(button); hand.release();
  assert.equal(blurs, 0, "a board");
  document.activeElement = thing(true);
  hand.press(button); hand.release();
  assert.equal(blurs, 1, "a box being written in");
});
