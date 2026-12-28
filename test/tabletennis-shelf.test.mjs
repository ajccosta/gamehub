// What was recorded and isn't saved yet never keeps the result (and the way back to the lobby with it) from showing:
// it stays in reach beside the result, in the lobby and on the home page instead (view.shelf, files.js).
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
after(() => setTimeout(() => process.exit(), 100).unref());

// Just enough of a page to see what is where.
class Node {
  constructor() {
    this.kids = []; this.parentNode = null; this.style = { setProperty() {} }; this.dataset = {}; this.hidden = false; this.textContent = ""; this.className = "";
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  }
  append(...all) { for (const k of all) if (k instanceof Node) { k.remove(); k.parentNode = this; this.kids.push(k); } }
  replaceChildren(...all) { for (const k of [...this.kids]) k.remove(); this.append(...all); }
  remove() { if (this.parentNode) this.parentNode.kids = this.parentNode.kids.filter(k => k !== this); this.parentNode = null; }
  get children() { return this.kids; }
  get childElementCount() { return this.kids.length; }
  get clientWidth() { return 0; }
  get clientHeight() { return 0; }
  getContext() { return new Proxy({}, { get: (_, k) => k === "canvas" ? this : () => ({ addColorStop() {} }), set: () => true }); }
  has(cls) { return (" " + this.className + " ").includes(` ${cls} `) || this.kids.some(k => k.has(cls)); }
}
for (const k of ["addEventListener", "removeEventListener", "setAttribute", "removeAttribute", "toggleAttribute", "pause", "play", "load", "setPointerCapture"]) Node.prototype[k] = () => {};
const real = globalThis.document;
globalThis.document = new Proxy({}, { get: (_, k) => k === "createElement" || k === "createElementNS" ? () => new Node() : k === "body" ? page : real[k] });
const page = new Node();

const { view } = await import("../src/games/tabletennis/view.js");
const { default: game } = await import("../src/games/tabletennis/index.js");
const { addFile } = await import("../src/games/tabletennis/files.js");
const { state } = await import("../src/state.js");
const H = await import("../src/host.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();

test("unsaved recordings: the table isn't busy with them, and they are wherever the hub is", () => {
  const stage = new Node(), result = new Node(), lobby = new Node();
  const seats = [{ name: "A" }, { name: "B" }], g = game.newGame(seats, {}, 0);
  const ctx = { mine: [], seats, now: () => 0, redraw() {}, act() {}, live() {}, heard: () => [] };
  view.mount(stage, ctx);
  view.render(g, ctx);
  addFile(new Blob(["{}"]), "whole-game", ["AB23"], "json", "whole");
  assert.equal(view.busy(), false, "the result would never come");
  assert.ok(stage.has("tt-files"));

  view.shelf(result);
  assert.ok(result.has("tt-files") && !stage.has("tt-files"), "beside the result, which covers the table");
  view.shelf(null);
  assert.ok(stage.has("tt-files") && !result.has("tt-files"), "at the table again");

  view.shelf(result);
  view.gone();
  assert.ok(!stage.has("tt-table") && !stage.kids.length && !result.has("tt-files"), "nothing of the table is left running");
  view.shelf(lobby);
  assert.ok(lobby.has("tt-files"));
  view.shelf(lobby);
  assert.equal(lobby.kids.length, 1, "once");
  view.mount(stage, ctx);
  view.render(g, ctx);
  view.shelf(null);
  assert.ok(stage.has("tt-files") && !lobby.kids.length, "at the next match's table");
  view.gone();
});

test("the hub tells a view when its game leaves the screen", async () => {
  await H.createGame("tabletennis");
  if (!state.room.screen) H.setScreen(true);
  const was = { gone: view.gone, shelf: view.shelf }, told = [];
  view.gone = () => { told.push("gone"); was.gone(); };
  view.shelf = box => told.push(box ? "shelf" : "back");
  try {
    const on = {};
    H.accept({ open: true, on(k, f) { on[k] = f; }, send() {}, close() {} });
    on.data({ t: "hello", token: "one", name: "Eva" });
    H.startGame();
    assert.equal(state.room.phase, "game");
    assert.equal(told.at(-1), "back");
    told.length = 0;
    H.backToLobby();
    assert.deepEqual(told.filter((x, i) => x !== told[i - 1]), ["gone", "shelf"]);
  } finally { Object.assign(view, was); H.closeRoom(); }
});
