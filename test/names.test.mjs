// A player's name is always shown as text, never read as HTML: every game is played by its demo with
// markup for names, and nothing its view hands to the page as HTML may hold that markup unescaped.
import "./page-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { readSettings } from "../src/settings.js";

const NAME = "<img src=x onerror=alert(1)>";
let html = [], text = [], made = 0;

// The stand-in page, but its elements note what they're given as HTML and what as text.
const blank = globalThis.document;
const noted = () => new Proxy(function () {}, {
  get: (_, k) => k === "insertAdjacentHTML" ? (_where, s) => { html.push(String(s)); }
    : ["append", "prepend", "replaceChildren", "before", "after", "replaceWith"].includes(k) ? (...a) => { text.push(...a.filter(x => typeof x === "string")); }
    : k === "cloneNode" ? noted : blank[k],
  set: (_, k, v) => { if (k === "innerHTML" || k === "outerHTML") html.push(String(v)); else if (k === "textContent") text.push(String(v)); return true; },
  has: () => true, deleteProperty: () => true,
});
globalThis.document = new Proxy(function () {}, { get: (_, k) => k === "createElement" || k === "createElementNS" ? () => (made++, noted()) : blank[k], set: () => true });
// Animations run at once, a step at a time between the moves, and never keep the process waiting.
// Those of a game already played stop.
const later = globalThis.setTimeout;
let playing = 0;
const soon = f => { const mine = playing; return later(() => { if (mine === playing) f(); }, 0).unref(); };
globalThis.setTimeout = (f, _ms, ...a) => soon(() => f(...a));
globalThis.setInterval = () => 0;
globalThis.requestAnimationFrame = f => { soon(() => f(performance.now())); return 0; };

async function play(game, moves) {
  playing++; html = []; text = []; made = 0;
  const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, 3));
  const seats = Array.from({ length: n }, (_, i) => ({ name: NAME, color: "#e8473f", ctrl: "demo", online: true }));
  let g = game.newGame(seats.map(({ name, color }) => ({ name, color })), readSettings(game.settings), 1);
  // Seats the game added itself (computers) are named in the state, which comes from the host.
  g = { ...g, players: g.players.map(p => ({ ...p, name: NAME })) };
  let now = 1;
  const ctx = { mine: [0], seats, you: i => i === 0, viewing: 0, quiet: true, now: () => now, act() {}, live() {}, redraw() {} };
  game.view.mount(noted(), ctx);
  game.view.render(g, ctx);
  for (let k = 0; k < moves && !game.result(g); k++) {
    now += 5000;
    const d = game.demo(g, Math.random), next = d && game.act(g, d.seat ?? game.turnOf(g), d.action, now);
    if (next) { g = next; game.view.render(g, ctx); }
    await new Promise(done => later(done, 1));
  }
  return g;
}

for (const game of GAMES) test(`${game.id}: names never reach the page as HTML`, async () => {
  await play(game, 60);
  assert.ok(made, "the view drew nothing");
  assert.deepEqual(html.filter(s => s.includes("<img")), []);
});

test("avelar's record and minigolf's computer scores show the name as it was typed", async () => {
  const by = id => GAMES.find(g => g.id === id);
  assert.ok((await play(by("avelar"), 60)).proposals.length);
  assert.ok(text.some(s => s.startsWith("Quest 1:") && s.includes(NAME)));
  const golf = by("minigolf");
  await play({ ...golf, newGame: (p, st, now) => golf.newGame(p, { ...st, cpus: 1 }, now) }, 5);
  assert.ok(text.some(s => s.startsWith(NAME + ": ")));
});
