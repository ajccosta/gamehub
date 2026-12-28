// The game controller layer (src/pad/), fed made-up controllers.
import test from "node:test";
import assert from "node:assert/strict";
import { makePads, settle, valueAt, pressedNow, restOf, letGo, DEAD } from "../src/pad/pads.js";
import { makeDirect, seatFor } from "../src/pad/direct.js";
import { BUTTONS, NAMES, STICKS, KINDS, kindOf, glyph } from "../src/pad/layouts.js";
import { toward, nearest } from "../src/pad/nav.js";

const PS4 = "DualShock 4 (STANDARD GAMEPAD Vendor: 054c Product: 09cc)";
const raw = (more = {}) => ({ id: PS4, index: 0, mapping: "standard", connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...more });
const set = (r, name, value) => { r.buttons[BUTTONS[name].at] = { pressed: value > .3, value }; };

test("every button has a number of its own, words and a picture on each kind of controller", () => {
  assert.equal(new Set(NAMES.map(n => BUTTONS[n].at)).size, NAMES.length);
  for (const kind of [...KINDS.map(k => k[0]), "other"]) for (const n of [...NAMES, ...Object.keys(STICKS), "updown", "leftright"])
    assert.match(glyph(n, kind), /^<svg[^]*<\/svg>$/, `${n} on ${kind}`);
  for (const n of NAMES) assert.ok(BUTTONS[n].label.k, n);
  assert.notEqual(glyph("a", "ps"), glyph("a", "xbox"));
});

test("the controller's name says which pictures to show", () => {
  for (const [id, kind] of [[PS4, "ps"], ["054c-05c4-Wireless Controller", "ps"], ["Wireless Controller", "ps"], ["DualSense Wireless Controller", "ps"],
    ["Xbox 360 Controller (XInput STANDARD GAMEPAD)", "xbox"], ["045e-02ea-Microsoft X-Box One S pad", "xbox"], ["Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", "other"], ["", "other"]])
    assert.equal(kindOf(id), kind, id);
});

test("a stick's middle is dead, and it grows smoothly from there to 1", () => {
  assert.deepEqual(settle(DEAD * .7, DEAD * .6), { x: 0, y: 0 });
  assert.ok(settle(DEAD + .01, 0).x < .05);
  assert.equal(settle(1, 0).x, 1);
  const d = settle(.8, .8);
  assert.ok(Math.hypot(d.x, d.y) <= 1.0001, "never more than 1 on a diagonal");
});

test("buttons: down once, held, up once; the triggers say how far", () => {
  const pads = makePads(), r = raw();
  assert.equal(pads.read([r], 0)[0].any, false);
  set(r, "a", 1); set(r, "r2", .5);
  let [p] = pads.read([r], 16);
  assert.ok(p.down("a") && p.on("a") && p.any);
  assert.equal(p.amount("r2"), .5);
  [p] = pads.read([r], 32);
  assert.ok(!p.down("a") && p.on("a"));
  set(r, "a", 0);
  [p] = pads.read([r], 48);
  assert.ok(p.up("a") && !p.on("a"));
});

test("a held direction repeats, from the stick or the D-pad, one way at a time", () => {
  const pads = makePads(), r = raw({ axes: [1, .3, 0, 0] });
  let right = 0, down = 0;
  for (let t = 0; t <= 1000; t += 20) { const [p] = pads.read([r], t); right += p.again("right"); down += p.again("down"); }
  assert.ok(right >= 5 && right <= 8, String(right));
  assert.equal(down, 0);
  r.axes[0] = r.axes[1] = 0; set(r, "up", 1);
  assert.ok(pads.read([r], 1020)[0].again("up"));
  assert.equal(pads.read([r], 1040)[0].stick("move").y, -1, "the D-pad is the move stick too");
  assert.equal(pads.read([r], 1060)[0].stick("lstick").y, 0);
});

test("nothing comes in from the background, and what's still held on return waits to be let go", () => {
  const pads = makePads(), r = raw({ axes: [1, 0, 0, 0] });
  set(r, "a", 1);
  let [p] = pads.read([r], 0, false);
  assert.ok(!p.on("a") && !p.any && !p.stick("move").x);
  [p] = pads.read([r], 16, true);
  assert.ok(!p.on("a") && !p.stick("move").x);
  set(r, "a", 0); r.axes[0] = 0; pads.read([r], 32);
  set(r, "a", 1); r.axes[0] = 1;
  [p] = pads.read([r], 48);
  assert.ok(p.down("a") && p.stick("move").x === 1);
});

test("controllers come and go; things that only call themselves one don't count", () => {
  const pads = makePads();
  assert.equal(pads.read([null, raw({ index: 1 }), raw({ index: 2, buttons: [] })], 0).length, 1);
  assert.equal(pads.read([null, null], 16).length, 0);
  assert.equal(pads.read(undefined, 32).length, 0);
});

test("one the browser doesn't know says nothing until its buttons are assigned", () => {
  const strange = raw({ id: "USB Gamepad", mapping: "", axes: [0, 0, 3.29], buttons: Array.from({ length: 8 }, () => ({ pressed: false, value: 0 })) });
  const rest = restOf(strange);
  strange.buttons[2] = { pressed: true, value: 1 };
  assert.equal(makePads().read([strange], 0)[0].known, false);
  assert.equal(makePads().read([strange], 0)[0].on("a"), false);
  const map = { a: pressedNow(strange, rest) };
  strange.buttons[2] = { pressed: false, value: 0 };
  assert.deepEqual(map.a, { b: 2 });
  strange.axes[0] = 1; map["lx+"] = pressedNow(strange, rest); strange.axes[0] = 0;
  strange.axes[2] = -1; map.up = pressedNow(strange, rest);          // a D-pad on one eight-way axis
  assert.equal(valueAt(strange, map.up), 1);
  strange.axes[2] = 1 / 7; assert.equal(valueAt(strange, map.up), 0, "down");
  strange.axes[2] = 3.29; strange.axes[0] = -1; strange.buttons[2] = { pressed: true, value: 1 };
  const [p] = makePads(id => id === "USB Gamepad" ? map : null).read([strange], 0);
  assert.ok(p.known && p.on("a"));
  assert.equal(p.stick("move").x, -1, "the other way of an assigned stick");
});

test("the button that opened the assigning can be assigned too, once it's been let go", () => {
  const r = raw(), held = { pressed: true, value: 1 };
  r.buttons[1] = held;
  const rest = restOf(r);
  letGo(rest, r); assert.equal(pressedNow(r, rest), null);
  r.buttons[1] = { pressed: false, value: 0 }; letGo(rest, r);
  r.buttons[1] = held; letGo(rest, r); assert.deepEqual(pressedNow(r, rest), { b: 1 });
});

// --- a game played directly ---------------------------------------------------------------------------------------

function table() {
  const log = [], say = name => (seat, v) => log.push([name, seat, v]);
  const spec = { controls: [
    { on: "move", name: "go", do: say("go") }, { on: ["a", "r2"], name: "jump", do: say("jump") },
    { on: "l2", amount: true, name: "power", do: say("power") }, { on: "x", every: true, name: "hold", do: say("hold") },
    { on: "y", name: "only in the overview" },
  ] };
  const r = raw(), r2 = raw({ index: 1 }), pads = makePads(), direct = makeDirect();
  let t = 0;
  const look = (raws = [r], ctx = { mine: [0, 1] }, game = {}, s = spec) => { log.length = 0; direct.step(pads.read(raws, t += 16), s, game, {}, ctx, .016); return log.map(l => [...l]); };
  return { r, r2, spec, look, direct, log };
}

test("a button starts and ends, whichever of the two it's on", () => {
  const { r, look } = table();
  set(r, "a", 1); assert.deepEqual(look(), [["jump", 0, true]]);
  set(r, "r2", 1); assert.deepEqual(look(), []);
  set(r, "a", 0); assert.deepEqual(look(), [], "still held by the other");
  set(r, "r2", 0); assert.deepEqual(look(), [["jump", 0, false]]);
});

test("a stick is told on every frame and once more with zeros; a trigger by how far", () => {
  const { r, look } = table();
  r.axes[0] = 1; assert.deepEqual(look(), [["go", 0, { x: 1, y: 0 }]]);
  assert.equal(look().length, 1);
  r.axes[0] = 0; assert.deepEqual(look(), [["go", 0, { x: 0, y: 0 }]]);
  assert.deepEqual(look(), []);
  set(r, "l2", .5); assert.deepEqual(look(), [["power", 0, .5]]);
  assert.deepEqual(look(), []);
  set(r, "l2", 0); assert.deepEqual(look(), [["power", 0, 0]]);
  set(r, "x", 1); look(); assert.deepEqual(look(), [["hold", 0, true]]);
});

test("nothing stays held when the controller drops out or the game stops taking input", () => {
  const { r, look, direct, log } = table();
  set(r, "a", 1); r.axes[1] = 1; look();
  assert.deepEqual(look([null]), [["go", 0, { x: 0, y: 0 }], ["jump", 0, false]]);
  look([null]); set(r, "a", 0); r.axes[1] = 0; look(); set(r, "a", 1); look();
  log.length = 0; direct.release();
  assert.deepEqual(log, [["jump", 0, false]]);
});

test("two controllers play two of the device's seats; with one seat both play it", () => {
  const { r, r2, look } = table();
  set(r2, "a", 1); assert.deepEqual(look([r, r2]), [["jump", 1, true]]);
  set(r2, "a", 0); look([r, r2]); set(r2, "a", 1);
  assert.deepEqual(look([r, r2], { mine: [3] }), [["jump", 3, true]]);
});

test("taking turns, a controller plays whoever's turn it is on this device", () => {
  const game = { turnOf: s => s.turn }, turns = { turns: true };
  assert.equal(seatFor(turns, 0, game, { turn: 1 }, { mine: [0, 1] }), 1);
  assert.equal(seatFor(turns, 0, game, { turn: 2 }, { mine: [0, 1] }), -1);
  assert.equal(seatFor({ turns: "any" }, 0, game, { turn: 2 }, { mine: [0, 1] }), 0);
  assert.equal(seatFor({}, 0, game, {}, { mine: [] }), -1);
  assert.equal(seatFor({ seats: () => [4] }, 0, game, {}, { mine: [0] }), 4);
});

// --- the highlight ------------------------------------------------------------------------------------------------

const box = (x, y, w = 40, h = 40) => ({ r: { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h } });

test("the highlight goes to the next thing in line, then to what's near", () => {
  const a = box(0, 0), b = box(50, 0), c = box(100, 0), low = box(50, 60), all = [a, b, c, low];
  const from = it => all.filter(x => x !== it);
  assert.equal(toward(a.r, from(a), 1, 0), b);
  assert.equal(toward(b.r, from(b), 0, 1), low);
  assert.equal(toward(c.r, from(c), -1, 0), b);
  assert.equal(toward(low.r, from(low), 0, 1), null);
  assert.equal(nearest(all, 110, 10), c);
});

test("sideways from a button stays in its row, not up to a board just above it", () => {
  const foot = {}, board = {}, btn = (parentElement, x, y, w, h) => ({ e: { tagName: "BUTTON", parentElement }, r: { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h } });
  const play = btn(foot, 0, 110, 120, 44), clear = btn(foot, 320, 110, 70, 44), done = btn(foot, 1100, 110, 70, 44);
  const cells = Array.from({ length: 16 }, (_, i) => btn(board, 110 + i * 67, 40, 63, 60)), all = [play, clear, done, ...cells];
  const go = (it, dx, dy) => toward(it.r, all.filter(i => i !== it), dx, dy, it.e);
  assert.equal(go(clear, -1, 0), play);
  assert.equal(go(clear, 1, 0), done);
  assert.equal(go(done, -1, 0), clear);
  assert.ok(cells.includes(go(clear, 0, -1)), "up still goes to the board");
  assert.ok(cells.includes(go(play, 0, -1)));
  assert.equal(go(cells[4], 1, 0), cells[5]);
});

test("from any place in a grid, every other can be reached", () => {
  const all = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) all.push(box(x * 44 + (y % 2) * 22, y * 38));
  const seen = new Set([all[0]]), todo = [all[0]];
  while (todo.length) { const at = todo.pop(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = toward(at.r, all.filter(i => i !== at), x, y); if (to && !seen.has(to)) { seen.add(to); todo.push(to); } } }
  assert.equal(seen.size, all.length);
});
