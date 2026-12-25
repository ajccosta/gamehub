// Where people sit round the device: spots, edges, starting places, old saves, and the turning screen.
import "./page-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEVICE, PLACES, at, clockwise, deviceOn, edgeMarks, freeSpot, isFree, keysOf, nameTags, placeNear, seatEveryone, sideAt, spotOf, stepToward, turnTo, widestGap } from "../src/table.js";
import { facingDeg, placeAt, readSaved, renameSpot, setFacingOn, showsTable, spotsOf } from "../src/facing.js";

const apart = (a, b) => Math.abs(turnTo(a, b));
const closest = spots => Math.min(...spots.flatMap((a, i) => spots.slice(i + 1).map(b => apart(a, b))));

test("a spot is faced from the nearest edge", () => {
  const ids = { 0: "bottom", 44: "bottom", 46: "left", 90: "left", 134: "left", 136: "top", 224: "top", 226: "right", 314: "right", 316: "bottom", 359: "bottom", "-90": "right" };
  for (const [deg, id] of Object.entries(ids)) assert.equal(sideAt(+deg).id, id, deg);
  assert.equal(placeNear(350), PLACES[0]);
  assert.equal(placeNear(130).label, "Top left corner");
});

test("a point in the drawing and a spot are the same place", () => {
  for (let d = 0; d < 360; d += 7) { const { x, y } = at(d, 30); assert.equal(spotOf(x, y), d); }
  assert.ok(at(90, 30).x < 50, "90 is on the left");
  assert.ok(at(0, 30).y > 50, "0 is at the bottom");
});

test("new players start opposite, then between, and never move anyone", () => {
  assert.deepEqual(seatEveryone(["A", "B", "C", "D"], {}, {}).spots, [0, 180, 90, 270]);
  let given = {}, before = [];
  const placed = { P1: 37, P3: 200 };
  for (let n = 1; n <= 13; n++) {
    const keys = Array.from({ length: n }, (_, i) => "P" + i), r = seatEveryone(keys, placed, given);
    if (n > 4) assert.deepEqual(r.spots.slice(0, n - 1), before, `${n} players`);
    if (n > 1) assert.equal(r.spots[1], 37);
    assert.ok(n < 2 || closest(r.spots) >= 10, `${n} players: ${r.spots}`);
    ({ given } = r); before = r.spots;
  }
  assert.equal(widestGap([]), 0);
});

test("someone placed where a new player was given a place gets it", () => {
  const { given } = seatEveryone(["A", "B"], {}, {});
  const r = seatEveryone(["A", "B"], { A: 180 }, given);
  assert.equal(r.spots[0], 180);
  assert.ok(apart(r.spots[1], 180) > 90);
});

test("people saved on the same side share it", () => {
  const keys = ["A", "B", "C", "D"], { spots } = seatEveryone(keys, { A: 90, B: 90, C: 90, D: 90 }, {});
  assert.ok(spots.every(s => sideAt(s).id === "left"), String(spots));
  assert.ok(closest(spots) >= 12, String(spots));
});

test("a drop lands on the nearest free spot; the arrows step past people", () => {
  assert.equal(freeSpot(100, [0, 180]), 100);
  assert.equal(freeSpot(5, [0]), 26);
  assert.equal(freeSpot(355, [0]), 334);
  assert.equal(stepToward(0, 90, []), 15);
  assert.equal(stepToward(80, 90, []), 90);
  assert.equal(stepToward(90, 90, []), 90);
  const past = stepToward(0, 90, [20]);
  assert.ok(past > 20 && isFree(past, [20], 16));
});

test("clockwise order starts from the first player", () => {
  assert.deepEqual(clockwise([90, 0, 180, 45]), [0, 2, 1, 3]);
  assert.deepEqual(clockwise([0, 90, 180]), [0, 1, 2]);
});

test("the drawn device keeps its shape and the way it's held", () => {
  const phone = deviceOn(390, 844), side = deviceOn(390, 844, true);
  assert.ok(phone.h > phone.w && side.w > side.h);
  assert.ok(Math.abs(phone.h / phone.w - 844 / 390) < 1e-9);
  assert.ok(Math.abs(Math.hypot(phone.w, phone.h) - 2 * DEVICE) < 1e-9);
  assert.ok(deviceOn(undefined, undefined).h > 0);
});

test("everyone has their own stretch of the edge they're faced from", () => {
  const device = deviceOn(390, 844), spots = [340, 20, 90, 180], marks = edgeMarks(spots, device);
  assert.deepEqual(marks.map(m => m.deg), [0, 0, 90, 180]);
  // Seen from above, 20 is left of the bottom's middle and 340 right of it.
  assert.ok(marks[1].x + marks[1].w <= marks[0].x);
});

test("names stay on the drawing and clear of each other", () => {
  const [alone] = nameTags([0]);
  assert.deepEqual([alone.above, Math.round(alone.x), alone.w], [false, 50, 44]);
  for (let n = 2; n <= 8; n++) {
    const tags = nameTags(Array.from({ length: n }, (_, i) => i * 360 / n));
    for (const g of tags) assert.ok(g.w >= 13 && g.x - g.w / 2 >= -1 && g.x + g.w / 2 <= 101, `${n}: ${g.x} ${g.w}`);
  }
  assert.ok(nameTags([180])[0].above);
});

test("two players with the same name are remembered apart", () => {
  const keys = keysOf(["Ana", "Rui", "Ana"]);
  assert.equal(new Set(keys).size, 3);
  assert.equal(keys[0], "Ana");
});

test("sides saved by the old picker become spots", () => {
  const v = readSaved(JSON.stringify({ on: true, sides: { Ana: "top", Rui: "left", Eva: "nowhere" } }));
  assert.deepEqual(v, { on: true, placed: { Ana: 180, Rui: 90 }, given: {} });
  assert.deepEqual(readSaved(JSON.stringify({ on: false, placed: { Ana: 33, Rui: "x" }, given: { Eva: 9 } })), { on: false, placed: { Ana: 33 }, given: { Eva: 9 } });
  for (const bad of [null, "", "{", "null", "3"]) assert.deepEqual(readSaved(bad), { on: undefined, placed: {}, given: {} });
});

test("the screen turns to whoever's turn it is, once the table is laid", () => {
  const seats = [{ name: "Ana" }, { name: "Far" }, { name: "Rui" }], mine = [0, 2], names = ["Ana", "Rui"];
  assert.equal(facingDeg(seats, mine, 2), 0, "not on a computer until someone says");
  assert.ok(showsTable());
  assert.deepEqual(spotsOf(names), [0, 180]);
  placeAt(names, 1, 250);
  assert.equal(facingDeg(seats, mine, 2), -90);
  assert.equal(facingDeg(seats, mine, 1), -90, "stays put on somebody else's turn");
  assert.equal(facingDeg(seats, mine, 0), 0);
  placeAt(names, 1, 180);
  assert.equal(facingDeg(seats, mine, 2), 180);
  placeAt(names, 1, 250);
  renameSpot("Rui", "Rita");
  assert.deepEqual(spotsOf(["Ana", "Rita"]), [0, 250]);
  setFacingOn(false);
  assert.ok(!showsTable());
  assert.equal(facingDeg(seats, mine, 2), 0);
});
