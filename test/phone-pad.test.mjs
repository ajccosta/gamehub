// A phone as a controller (src/pad/): what goes over the link, and every game a controller plays, played by a phone.
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
const { GAMES, PROTOTYPES, gameById } = await import("../src/games/index.js");
const { PRIVATE } = await import("../src/private/games.js");
await (await import("../src/games/load.js")).loadAll();
const { missing, setLanguage, t } = await import("../src/i18n.js");
const { BUTTONS } = await import("../src/pad/layouts.js");
const { makePads } = await import("../src/pad/pads.js");
const { makeDirect } = await import("../src/pad/direct.js");
const { faceOf } = await import("../src/pad/pad.js");
const { makeLender } = await import("../src/pad/lend.js");
const { keysOf, waysAt, leanAt } = await import("../src/pad/keys.js");
const { START, LOCK, BACK, makeSteer, leanOf, past, spinOf } = await import("../src/pad/steer.js");
const { DEAD: MIDDLE } = await import("../src/pad/pads.js");
const { FEEL, KINDS, canUse, kindNow, likeKind } = await import("../src/pad/kinds.js");
const { DEAD, makeTilt, rollOf } = await import("../src/pad/tilt.js");
const { askMotion, upOf } = await import("../src/pad/motion.js");
const { keyAt } = await import("../src/pad/press.js");
const W = await import("../src/pad/wire.js");
after(() => setTimeout(() => process.exit(), 100).unref());

const overLink = x => JSON.parse(JSON.stringify(x));
// A phone page and its controller on the screen.
function pair(number = 1) {
  const hands = W.makeHands(), phone = W.makePhone(number);
  return { hands, phone, say: at => phone.take(overLink(hands.pack()), at) };
}
// Everything the phone draws for a part, touched: the names direct.js and nav.js know.
const touch = (hands, part) => {
  if (part === "steer") { const wheel = makeSteer(); wheel.press(1); hands.lean(0, wheel.step(0), 0); }
  else if (part === "left" || part === "right") hands.lean(part === "left" ? 0 : 1, 1, 0);
  else for (const b of part === "cross" ? waysAt(1, 0, true) : [part]) hands.press(b);
};

test("a code is read however it's typed, and nothing else is", () => {
  const code = W.codeText("ABCDE", "FGHJKM");
  for (const s of [code, "#" + code, code.replace("-", ""), " " + code.toLowerCase() + " "]) assert.deepEqual(W.readPhoneCode(s), { place: "ABCDE", key: "FGHJKM" }, s);
  for (const s of ["", "ABCDE", code + "X", "ABCDE-FGHJ<M", null, 5, {}]) assert.equal(W.readPhoneCode(s), null, String(s));
});

test("what a phone sends is checked: shape, range, order", () => {
  const good = { n: 1, b: 1, c: 1, s: [0, 0, 0, 0] };
  assert.ok(W.readState(good));
  for (const bad of [null, 1, "x", [], {}, { ...good, n: -1 }, { ...good, n: 1.5 }, { ...good, b: 2 ** 16 }, { ...good, b: -1 }, { ...good, b: "1" }, { ...good, c: 2 ** 48 }, { ...good, c: undefined },
    { ...good, s: [0, 0, 0] }, { ...good, s: [0, 0, 0, 101] }, { ...good, s: [0, 0, 0, NaN] }, { ...good, s: "0000" }, { ...good, s: [0, 0, 0, null] }]) assert.equal(W.readState(bad), null, JSON.stringify(bad));
  const phone = W.makePhone(1);
  assert.ok(phone.take({ ...good, n: 5 }, 0));
  assert.ok(!phone.take({ ...good, n: 5 }, 0) && !phone.take({ ...good, n: 4, b: 0 }, 0), "late or twice");
  assert.ok(phone.look(1).buttons[0].pressed);
  for (const bad of [null, {}, { phone: 1 }, { phone: 1, who: "<b>", key: "FGHJKM" }, { phone: 1, who: "a".repeat(500), key: "FGHJKM" }]) assert.equal(W.readHello(bad), null);
  // What the page itself says is let in.
  for (let i = 0; i < 50; i++) { const who = W.newWho(); assert.deepEqual(W.readHello(W.hello(who, "FGHJKM")), { who, key: "FGHJKM" }); }
  for (const bad of [null, 3, {}, { title: 3 }, { controls: "no" }]) assert.equal(W.readFace(bad), null);
});

test("only so many messages a second", () => {
  const allow = W.meter(0, 10, 5);
  assert.equal(Array.from({ length: 20 }, () => allow(0)).filter(Boolean).length, 5);
  assert.equal(Array.from({ length: 20 }, () => allow(1000)).filter(Boolean).length, 5);
});

test("a tap counts once, also when it's short, its message was lost, or two are close together", () => {
  const { hands, phone, say } = pair(), pads = makePads();
  const read = at => pads.read([phone.look(at)], at)[0];
  say(0); read(0);
  hands.press("a"); say(10); hands.release("a"); say(12);
  assert.ok(read(16).down("a")); assert.ok(!read(32).down("a")); read(100);
  hands.press("a"); hands.pack(); hands.release("a"); say(120);   // the press itself never arrived
  assert.ok(read(128).down("a")); assert.ok(!read(300).on("a"));
});

test("a phone that goes quiet, locks or drops lets go of everything", () => {
  const { hands, phone, say } = pair();
  hands.press("r2"); hands.lean(0, 1, 0); say(0);
  assert.ok(phone.look(500).buttons[7].pressed);
  const r = phone.look(1500);
  assert.ok(!r.buttons[7].pressed && !r.axes[0]);
  say(1600); assert.ok(phone.look(1610).axes[0]);
  hands.letGo(); say(1620);
  assert.ok(!phone.look(1700).axes[0] && !phone.look(1700).buttons[7].pressed);
  phone.again();
  const page = W.makeHands(); page.press("b");
  assert.ok(phone.take(page.pack(), 2000), "a reloaded page counts from 1 again");
  assert.ok(phone.look(2001).buttons[1].pressed);
});

test("the D-pad and the sticks", () => {
  assert.deepEqual(waysAt(0, .1, true), []);
  assert.deepEqual(waysAt(.9, .1, true), ["right"]);
  assert.deepEqual(waysAt(-.7, -.7, true), ["left", "up"]);
  assert.deepEqual(waysAt(-.7, -.8, false), ["up"]);
  assert.ok(Math.hypot(leanAt(3, 4).x, leanAt(3, 4).y) <= 1.0001);
});

test("steering with two keys: a tap is little, holding goes to the lock, the newer key wins", () => {
  const w = makeSteer(), over = ms => { let x, was = Math.abs(w.step(0)); for (let t = 0; t < ms; t += 10) { x = w.step(10); assert.ok(Math.abs(Math.abs(x) - was) < .12, "smoothly"); was = Math.abs(x); } return x; };
  w.press(1);
  assert.equal(w.step(0), START);
  assert.ok(over(80) < .45, "a tap");
  assert.ok(over(LOCK) === 1 && w.still);
  w.press(-1); assert.equal(w.step(0), -START);
  w.release(-1); assert.equal(w.step(0), START, "the other is still held");
  w.release(1); assert.ok(!w.still && w.step(20) > 0);
  assert.equal(w.step(BACK), 0); assert.ok(w.still);
  // The smallest tap still counts after a stick's dead middle.
  const { hands, phone, say } = pair(); touch(hands, "steer"); say(0);
  assert.ok(makePads().read([phone.look(1)], 1)[0].stick("move").x > 0);
});

// --- the ways to steer (kinds.js) ---

test("every way to steer reaches every game that steers, from its first touch to all the way", () => {
  const games = ALL.filter(g => { const c = (g.view.pad || {}).controls; return Array.isArray(c) && c.some(c => c.steer); });
  assert.ok(games.length > 1);
  for (const [name, kind] of Object.entries(KINDS)) {
    assert.ok(["stick", "turn"].includes(kind.feeds) && kind.picture && kind.name && typeof kind.make === "function", name);
    // What it says -> what the phone sends -> what a game reads. Its least: a key's first moment, or a hair past the middle.
    const sent = x => kind.feeds === "turn" ? past(x, MIDDLE) : x, least = kind.feeds === "turn" ? .02 : START;
    for (const way of [-1, 1]) for (const [x, ok] of [[least, v => v > 0 && v < .2], [1, v => v === 1], [0, v => v === 0]]) {
      const { hands, phone, say } = pair();
      hands.lean(0, sent(way * x), 0); say(0);
      const read = makePads().read([phone.look(1)], 1)[0].stick("move").x * way;
      assert.ok(ok(Math.abs(read) < 1e-9 ? 0 : read), `${name} ${way * x}: ${read}`);
    }
  }
});

test("the way to steer is remembered, with what a phone kept from before there were more", () => {
  localStorage.removeItem("gh-phone-steer"); assert.equal(kindNow(), "keys");
  for (const old of ["stick", "keys"]) { localStorage.setItem("gh-phone-steer", old); assert.equal(kindNow(), old); }
  for (const odd of ["nonsense", "constructor", ""]) { localStorage.setItem("gh-phone-steer", odd); assert.equal(kindNow(), "keys"); }
  likeKind("wheel"); assert.equal(kindNow(), "wheel");
  // Without sensors, or on a page that isn't secure, tilting isn't on the list.
  likeKind("tilt"); assert.equal(canUse("tilt"), false); assert.equal(kindNow(), "keys");
  likeKind("keys");
  assert.equal(FEEL.now(), "normal");
  FEEL.set("little"); assert.equal(FEEL.now(), "little"); FEEL.set("normal");
  assert.ok(FEEL.options.much.lock > FEEL.options.normal.lock && FEEL.options.normal.lock > FEEL.options.little.lock);
});

// Which way is up for a phone facing its player, leaning back by `back`, turned `right` degrees from upright.
const RAD = Math.PI / 180;
const held = (right, back = 30) => [-Math.sin(right * RAD) * Math.cos(back * RAD), Math.cos(right * RAD) * Math.cos(back * RAD), Math.sin(back * RAD)];
const steady = (tilt, up, from, screen, busy) => { let x; for (let t = from; t <= from + 400; t += 16) x = tilt.read(up, t, screen, busy); return x; };

test("turning the phone right steers right, however it's held", () => {
  assert.deepEqual(upOf(90, 0).map(v => Math.round(v * 1e6) / 1e6 + 0), [0, 1, 0], "upright");
  assert.deepEqual(upOf(0, 90).map(v => Math.round(v * 1e6) / 1e6 + 0), [-1, 0, 0], "on its right side: turned right a quarter");
  for (const straight of [0, 90, -90, 180]) for (const back of [0, 30, 60]) {
    const tilt = makeTilt(() => 34), say = `held at ${straight}, leaning ${back}`;
    assert.equal(tilt.read(held(straight, back), 0), 0, say);
    assert.equal(steady(tilt, held(straight + DEAD * .6, back), 16) + 0, 0, say + ": the dead middle");
    const some = steady(tilt, held(straight + 15, back), 500); assert.ok(some > .15 && some < .6, `${say}: ${some}`);
    // Leaning far back it's half lying down: a little more turning.
    const far = back > 45 ? 65 : 45;
    assert.equal(steady(tilt, held(straight + far, back), 1000), 1, say);
    assert.equal(steady(tilt, held(straight - far, back), 1500), -1, say);
    assert.ok(steady(tilt, held(straight + 130, back), 2000) > .9, say + ": past a quarter it's still all the way");
    assert.equal(Math.abs(steady(tilt, held(straight, back), 2500)) < .01, true, say + ": back in the middle");
  }
});

test("a phone lying flat steers by lowering a side, for each way the page is turned", () => {
  for (const [screen, right] of [[0, [-1, 0]], [90, [0, 1]], [270, [0, -1]]]) {
    const tilt = makeTilt(() => 34), s = Math.sin(25 * RAD), c = Math.cos(25 * RAD);
    // The right side goes down: up leans to the left of what the player sees.
    assert.equal(tilt.read([0, 0, 1], 0, screen), 0);
    assert.ok(steady(tilt, [right[0] * s, right[1] * s, c], 16, screen) > .7, `turned ${screen}`);
    assert.ok(steady(tilt, [-right[0] * s, -right[1] * s, c], 500, screen) < -.7, `turned ${screen}`);
  }
});

test("tilting: a quick turn is followed at once, a shake isn't, and more or less turning can be chosen", () => {
  const tilt = makeTilt(() => 34);
  tilt.read(held(90), 0);
  assert.ok(tilt.read(held(120), 16) > .7, "in one reading");
  const calm = makeTilt(() => 34); calm.read(held(90), 0);
  let most = 0; for (let i = 1; i < 60; i++) most = Math.max(most, Math.abs(calm.read(held(90 + (i % 2 ? 3.2 : -3.2)), i * 16)));
  assert.ok(most < .01, `a trembling hand: ${most}`);
  const by = Object.values(FEEL.options).map(o => { const t = makeTilt(() => o.lock); t.read(held(90), 0); return steady(t, held(108), 16); });
  assert.ok(by[0] < by[1] && by[1] < by[2], by.join());
});

test("tilting: straight is where it was first held, and can be set again", () => {
  const tilt = makeTilt(() => 34);
  tilt.read(held(80), 0);
  assert.ok(steady(tilt, held(100), 16) > .4);
  tilt.centre(); assert.equal(tilt.read(held(100), 500), 0);
  assert.ok(steady(tilt, held(80), 516) < -.4);
  // Readings that stop and come back: the same middle.
  tilt.lost(); assert.ok(tilt.read(held(120), 9000) > .4);
  // Turned the other way round and held there: that's straight now, but not while a key is held in a long bend.
  const other = makeTilt(() => 34), hold = (busy, from) => { let x; for (let t = from; t < from + 1000; t += 16) x = other.read(held(-90), t, 90, busy); return x; };
  other.read(held(90), 0, 90);
  assert.equal(Math.abs(hold(true, 16)), 1); assert.equal(hold(false, 2000), 0);
});

test("the motion sensors are asked for, and why they can't be used is known", async () => {
  const kind = said => ({ requestPermission: async () => { if (said === "no tap") throw new Error("NotAllowedError"); return said; } });
  const phone = (said, more) => ({ isSecureContext: true, DeviceMotionEvent: kind(said), DeviceOrientationEvent: kind(said), ...more });
  assert.equal(await askMotion(phone("granted")), "");
  assert.equal(await askMotion({ isSecureContext: true, DeviceMotionEvent: {}, DeviceOrientationEvent: {} }), "", "nobody to ask");
  assert.equal(await askMotion(phone("denied")), "denied");
  assert.equal(await askMotion(phone("no tap")), "tap");
  assert.equal(await askMotion(phone("granted", { isSecureContext: false })), "secure");
  assert.equal(await askMotion({ isSecureContext: true }), "none");
});

test("a wheel under a thumb goes round with it", () => {
  assert.ok(Math.abs(spinOf([0, -1], [.1, -1]) - 5.7) < .1, "along the top, to the right");
  assert.ok(spinOf([0, 1], [.1, 1]) < 0, "along the bottom it's the other way");
  assert.ok(Math.abs(spinOf([0, 0], [.1, 0])) < 1 && Math.abs(spinOf([.05, 0], [.05, .1])) < 5, "in the middle it doesn't spin");
  assert.equal(leanOf(1, 80, 2), 0); assert.equal(leanOf(-80, 80, 2), -1); assert.equal(leanOf(500, 80, 2), 1);
});

test("a thumb slides from one key to the next, and a near miss counts", () => {
  const spots = [{ name: "a", left: 0, top: 0, right: 60, bottom: 60 }, { name: "b", left: 70, top: 0, right: 130, bottom: 60 }];
  assert.equal(keyAt(spots, 30, 30), "a"); assert.equal(keyAt(spots, 100, 30, "a"), "b");
  assert.equal(keyAt(spots, 65, 30, "a"), "a"); assert.equal(keyAt(spots, 65, 30, "b"), "b", "halfway keeps what it had");
  assert.equal(keyAt(spots, 30, 70), "a"); assert.equal(keyAt(spots, 30, 80), null); assert.equal(keyAt(spots, 30, 80, "a"), "a"); assert.equal(keyAt(spots, 30, 95, "a"), null);
  assert.equal(keyAt([], 0, 0), null);
});

test("a part to steer with where a game steers; elsewhere the stick", () => {
  const face = (steer, kind = "play") => W.readFace({ title: "", kind, note: "", controls: [{ on: ["move"], text: "x", steer }] });
  assert.deepEqual(Object.keys(keysOf(face(true))), ["steer"]);
  assert.deepEqual(Object.keys(keysOf(face("yes"))), ["left"]);
  assert.deepEqual(Object.keys(keysOf(face(true, "menu"))), ["cross"]);
  assert.equal(face(true).buzz, true);
  const named = ["Steer"], steers = c => named.includes(typeof c.name === "function" ? (c.name({}, {}) || {}).k : (c.name || {}).k);
  for (const g of ALL) for (const c of Array.isArray((g.view.pad || {}).controls) ? g.view.pad.controls : []) if (steers(c)) assert.ok(c.steer, `${g.id} steers`);
});

test("a page that reads controllers itself finds phones in the free places, each keeping its own", () => {
  const lend = makeLender(), a = W.makePhone(1).raw, b = W.makePhone(2).raw, real = i => ({ id: "real", index: i });
  let list = lend([null, real(1), null, null], [a, b]);
  assert.deepEqual(list.map(p => p && [p.id, p.index]), [["GameHub phone 1", 0], ["real", 1], ["GameHub phone 2", 2], null]);
  assert.equal(list[0].buttons, a.buttons);
  list = lend([null, real(1), null, null], [b]);
  assert.equal(list[0], null); assert.equal(list[2].id, "GameHub phone 2");
  list = lend([null, real(1), real(2), null], [b]);
  assert.equal(list[0].id, "GameHub phone 2", "a real one took its place");
  assert.equal(list[2].id, "real");
  assert.equal(lend([], [a]).length, 1);
});

test("in the menus and in games of choosing a phone has the D-pad, press and back", () => {
  const face = W.readFace(overLink(faceOf({ g: null, play: null, menu: false, writing: false, lent: () => false })));
  const keys = keysOf(face);
  for (const part of ["cross", "a", "b", "right", "start"]) assert.ok(keys[part] && keys[part].text && !keys[part].off, part);
  assert.ok(!keys.left && !keys.x);
  assert.ok(keysOf(faceOf({ g: null, play: null, writing: true, lent: () => false })).x, "writing has its own");
});

// Every game with controller support, whatever its kind. A new one is here by itself.
const ALL = [...[...GAMES, ...PROTOTYPES].map(g => gameById(g.id)), ...PRIVATE].filter(g => !(g.view.pad && g.view.pad.none));
const LENT = {};
test("a race that had to open on another site leaves the phone the hub's buttons, and says so", async () => {
  const g = ALL.find(g => g.id === "highway"), spec = g.view.pad;
  const face = W.readFace(overLink(faceOf({ g, play: { spec: { ...spec, own: () => ({}) }, controls: spec.controls }, menu: false, writing: false, spec, lent: () => false })));
  assert.deepEqual(Object.keys(keysOf(face)), ["select"]);
  assert.ok(face.note);
});
for (const g of ALL) test(`${g.id}: a phone can play it`, async () => {
  const spec = g.view.pad || {}, direct = typeof spec.controls !== "function" && spec.controls;
  const frame = {}, seen = [];
  // The view's own table with what each control does replaced by a note of it: the phone's part ends there.
  const controls = direct ? direct.map((c, i) => ({ ...c, name: typeof c.name === "function" ? () => null : c.name,
    do: (...args) => { seen.push(i); return undefined; }, when: undefined })) : null;
  const play = direct ? { g: {}, ctx: {}, spec: { ...spec, controls, own: spec.own && (() => frame) } } : null;
  for (const lang of ["pt-PT", "en"]) {
    await setLanguage(lang);
    const before = new Set(missing);
    const made = faceOf({ g, play, menu: false, writing: false, point: spec.point, spec, lent: () => true });
    assert.deepEqual([...missing].filter(m => !before.has(m)), [], "translated");
    const face = W.readFace(overLink(made));
    assert.ok(face, "the phone takes it");
    assert.equal(face.controls.length, made.controls.length, "with every control");
    made.controls.forEach((c, i) => assert.equal(face.controls[i].text, c.text, "whole"));
    const keys = keysOf(face);
    if (!direct) { for (const part of ["cross", "a", "b"]) assert.ok(keys[part], part); continue; }
    // Touch each part that's drawn, alone, and see which controls hear it.
    if (spec.own) { for (const part of [...spec.controls.some(c => c.steer) ? ["steer", "cross"] : ["left"], "a", "start"]) assert.ok(keys[part], part); continue; }
    seen.length = 0;
    for (const part in keys) {
      if (part === "select" || part === "start") continue;
      const { hands, phone, say } = pair(), pads = makePads(), step = makeDirect();
      const run = at => step.step(pads.read([phone.look(at)], at), { ...play.spec, seats: undefined, turns: undefined }, g, {}, { mine: [0] }, .016);
      say(0); run(0);
      touch(hands, part); say(16); run(16); run(32);
    }
    // One entry can be on several buttons; each entry has to be reached by some part.
    controls.forEach((c, i) => assert.ok(seen.includes(i), `${[].concat(c.on)} reaches the game`));
  }
});
