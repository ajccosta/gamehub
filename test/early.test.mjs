// Taps made before the hub's code is here (src/early.js) are done once it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// The script on a page of its own, with elements that count what's done to them.
function page() {
  const on = {}, box = {
    addEventListener: (type, f) => { on[type] = f; },
    removeEventListener: (type, f) => { if (on[type] === f) delete on[type]; },
    KeyboardEvent: class { constructor(type, o) { Object.assign(this, { type }, o); } },
  };
  box.window = box;
  vm.runInNewContext(read("src/early.js"), box);
  const thing = tag => {
    const e = { done: [], attrs: {}, shown: true, isConnected: true, closest: t => t === tag ? e : null,
      setAttribute: (k, v) => { e.attrs[k] = v; }, removeAttribute: k => { delete e.attrs[k]; },
      getClientRects: () => e.shown ? [1] : [], click: () => e.done.push("click"), dispatchEvent: v => e.done.push(v.type + " " + v.key) };
    return e;
  };
  const fire = (type, target, more = {}) => {
    const e = { type, target, ...more, stopped: false, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } };
    if (on[type]) on[type](e);
    return e.stopped;
  };
  return { thing, fire, on, taps: box.earlyTaps };
}

test("an early tap is kept, shown as busy and done once", () => {
  const p = page(), scan = p.thing("button");
  assert.ok(p.fire("click", scan));
  p.fire("click", scan);
  assert.deepEqual(scan.attrs, { "aria-busy": "true" });
  assert.deepEqual(scan.done, []);
  p.taps.replay();
  assert.deepEqual(scan.done, ["click"]);
  assert.deepEqual(scan.attrs, {});
  assert.deepEqual(p.on, {}, "taps go straight to the buttons now");
  p.taps.replay();
  assert.deepEqual(scan.done, ["click"]);
});

test("the last of several counts, and Enter in a box too", () => {
  const p = page(), create = p.thing("button"), code = p.thing("input");
  p.fire("click", create);
  assert.ok(!p.fire("keydown", code, { key: "A" }), "typing goes on as usual");
  assert.ok(!p.fire("click", code));
  assert.ok(p.fire("keydown", code, { key: "Enter" }));
  assert.deepEqual(create.attrs, {});
  p.taps.replay();
  assert.deepEqual([create.done, code.done], [[], ["keydown Enter"]]);
});

test("a tap on something no longer there or no longer wanted is dropped", () => {
  for (const [change, wanted] of [[b => { b.shown = false; }], [b => { b.isConnected = false; }], [() => {}, () => false]]) {
    const p = page(), b = p.thing("button");
    p.fire("click", b);
    change(b);
    p.taps.replay(wanted);
    assert.deepEqual([b.done, b.attrs], [[], {}]);
  }
});

test("the page loads it first, and main.js wires every button before it waits for anything", () => {
  const html = read("index.html"), main = read("src/main.js");
  assert.equal(html.match(/<script\b[^>]*src="([^"]+)"/)[1], "src/early.js");
  assert.ok(html.indexOf("src/early.js") < html.indexOf("<body>"));
  const wait = main.search(/^(const .*= )?await /m), late = [...main.matchAll(/^\$\("([\w-]+)"\)\.addEventListener\("(click|submit|keydown)"/gm)].filter(m => m.index > wait);
  assert.ok(wait > 0);
  assert.deepEqual(late.map(m => m[1]), []);
  assert.ok(main.lastIndexOf("earlyTaps.replay(") > main.lastIndexOf("\nawait "));
});
