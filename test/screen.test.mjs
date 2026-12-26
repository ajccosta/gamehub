import { test } from "node:test";
import assert from "node:assert/strict";
import { makeScreen } from "../src/screen.js";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();

// Just enough of a page: elements with a parent, classes, and a stack of full screen elements.
// `api`: "works", "ignores" (asks lead nowhere) or "none" (an iPhone).
function page(api) {
  const listeners = {}, stack = [], asked = [];
  const doc = { addEventListener: (t, f) => (listeners[t] ||= []).push(f) };
  const changed = () => { doc.fullscreenElement = stack.at(-1) || null; for (const f of listeners.fullscreenchange) f(); };
  const node = parent => {
    const classes = new Set(), e = { parent, style: { setProperty(k, v) { this[k] = v; } }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
      classList: { contains: c => classes.has(c), add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) },
      contains(x) { for (; x; x = x.parent) if (x === e) return true; return false; }, querySelector: () => null };
    if (api !== "none") e.requestFullscreen = () => { asked.push(e); return api === "works" ? Promise.resolve().then(() => { stack.push(e); changed(); }) : Promise.reject(new Error("no")); };
    return e;
  };
  const root = node(null), body = node(root), stage = node(body), button = node(body), frame = node(stage);
  frame.focused = 0; frame.focus = () => frame.focused++;
  stage.querySelector = () => frame;
  Object.assign(doc, { documentElement: root, body, fullscreenElement: null, getElementById: id => ({ stage, fullscreen: button })[id],
    exitFullscreen: async () => { stack.pop(); changed(); } });
  const has = () => ["fullscreen", "stage-only", "immersive"].filter(c => body.classList.contains(c)).join(" ");
  return { doc, root, stage, button, frame, asked, has, esc: () => { stack.pop(); changed(); }, screen: makeScreen(doc, 5) };
}
const settle = () => new Promise(r => setTimeout(r, 25));
const GAME = { exitTop: "40px" };

test("a game without the option gets the whole page, as ever", async () => {
  const p = page("works");
  p.screen.toggle(null); await settle();
  assert.deepEqual(p.asked, [p.root]);
  assert.equal(p.has(), "fullscreen");
  p.screen.holdStage(null); await settle();
  assert.equal(p.has(), "fullscreen", "a result leaves the page full screen");
  p.screen.toggle(null); await settle();
  assert.equal(p.has(), "");
  assert.equal(p.frame.focused, 0);

  const q = page("none");
  q.screen.toggle(null);
  assert.equal(q.has(), "fullscreen immersive");
  q.screen.holdStage(null);
  assert.equal(q.has(), "fullscreen immersive");
});

test("a stage game puts its stage on the screen, and Esc leaves it", async () => {
  const p = page("works");
  p.screen.toggle(GAME); await settle();
  assert.deepEqual(p.asked, [p.stage]);
  assert.equal(p.has(), "fullscreen stage-only");
  assert.equal(p.button.attrs["aria-pressed"], true);
  assert.equal(p.frame.focused, 1, "the keyboard goes to the game");
  p.screen.holdStage(GAME); await settle();
  assert.equal(p.has(), "fullscreen stage-only", "moves in the game change nothing");
  p.esc(); await settle();
  assert.equal(p.has(), "");
  assert.equal(p.button.attrs["aria-pressed"], false);
  assert.equal(p.frame.focused, 2);
});

for (const api of ["none", "ignores"]) test(`where full screen ${api === "none" ? "doesn't exist" : "is ignored"}, the stage takes the window`, async () => {
  const p = page(api);
  p.screen.toggle(GAME); await settle();
  assert.equal(p.has(), "fullscreen stage-only immersive");
  assert.equal(p.stage.style["--fs-exit-top"], "40px");
  assert.equal(p.frame.focused, 1);
  p.screen.toggle(GAME); await settle();
  assert.equal(p.has(), "");
});

test("the hub comes back when the game ends or goes, however full screen came about", async () => {
  for (const api of ["works", "ignores", "none"]) {
    const p = page(api);
    p.screen.toggle(GAME); await settle();
    p.screen.holdStage(null); await settle();
    assert.equal(p.has(), "", api);
    assert.equal(p.doc.fullscreenElement, null);
    // The race ended before the browser got there.
    p.screen.toggle(GAME); p.screen.holdStage(null); await settle();
    assert.equal(p.has(), "", api + ", late");
    assert.equal(p.doc.fullscreenElement, null);
  }
  // The game's own frame went full screen, on top of the stage.
  const p = page("works");
  p.screen.toggle(GAME); await settle();
  p.frame.requestFullscreen(); await settle();
  assert.equal(p.has(), "fullscreen stage-only");
  p.screen.holdStage(null); await settle();
  assert.equal(p.has(), "");
  assert.equal(p.doc.fullscreenElement, null);
});

test("an exit that the browser refuses doesn't hang the page", async () => {
  const p = page("works");
  p.doc.exitFullscreen = () => Promise.reject(new Error("no"));
  p.screen.toggle(GAME); p.screen.holdStage(null); await settle();
  assert.ok(p.screen.isFullscreen());
});

test("The High Way has the screen to itself; games that turn to face players don't", () => {
  assert.ok(GAMES.find(g => g.id === "highway").stageFullscreen);
  for (const g of GAMES) if (g.stageFullscreen) assert.ok(g.onePerDevice, g.id);
});
