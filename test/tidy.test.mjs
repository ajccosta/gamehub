// What another device sends is made safe where it arrives (src/tidy.js): nothing in it may reach the page
// as markup, whatever the sender put there. Every game is played by its demo with markup for the colours
// and again with markup in every text and key of its state, and drawn as a guest would draw it.
import "./page-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import { GAMES, gameById } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { readSettings } from "../src/settings.js";
import { colorFor } from "../src/utils.js";
import { safeColor, tidy, tidyMessage } from "../src/tidy.js";
import { readPart } from "../src/recording/log.js";
import { roomView } from "../src/private/view.js";

const BAD = '"><img src=x onerror=alert(1)>';
let html = [];

// The stand-in page, whose elements note what they're given as HTML.
const blank = globalThis.document;
const noted = () => new Proxy(function () {}, {
  get: (_, k) => k === "insertAdjacentHTML" ? (_where, s) => { html.push(String(s)); } : k === "cloneNode" ? noted : blank[k],
  set: (_, k, v) => { if (k === "innerHTML" || k === "outerHTML") html.push(String(v)); return true; },
  has: () => true, deleteProperty: () => true,
});
globalThis.document = new Proxy(function () {}, { get: (_, k) => k === "createElement" || k === "createElementNS" ? noted : blank[k], set: () => true });
globalThis.setInterval = () => 0;
globalThis.requestAnimationFrame = () => 0;

const colour = g => { for (const p of g.players) p.color = BAD; return g; };
const everything = v => typeof v === "string" ? v + BAD : Array.isArray(v) ? v.map(everything)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, everything(x)])) : v;
const copy = v => JSON.parse(JSON.stringify(v));

// Every few moves the guest draws the state as `spoil` left it. A view may give up on nonsense, but
// must not have put it on the page.
function play(game, spoil, arrive) {
  html = [];
  const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, 3));
  const seats = Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: colorFor(i), ctrl: "demo", online: true }));
  let g = game.newGame(seats.map(({ name, color }) => ({ name, color })), readSettings(game.settings), 1), now = 1, drawn = 0;
  const draw = () => {
    const room = arrive({ t: "room", room: { gameId: game.id, seats: copy(seats), game: spoil(copy(g)), chat: [] } }).room;
    const ctx = { mine: [0], seats: room.seats, you: i => i === 0, viewing: 0, quiet: true, now: () => now, act() {}, live() {}, redraw() {} };
    try { game.view.mount(noted(), ctx); game.view.render(room.game, ctx); drawn++; } catch {}
  };
  draw();
  for (let k = 1; k < 40 && !game.result(g); k++) {
    now += 5000;
    const d = game.demo(g, Math.random), next = d && game.act(g, d.seat ?? game.turnOf(g), d.action, now);
    if (next) g = next;
    if (k % 8 === 0) draw();
  }
  return drawn;
}
const marked = () => html.filter(s => s.includes("<img"));

for (const game of GAMES) test(`${game.id}: what a host sends never reaches the page as markup`, () => {
  assert.ok(play(game, colour, tidyMessage), "the view drew nothing");
  assert.deepEqual(marked(), []);
  play(game, everything, tidyMessage);
  assert.deepEqual(marked(), []);
});

test("the check above sees markup when nothing is made safe", () => {
  play(gameById("airhockey"), colour, m => m);
  assert.ok(marked().length);
});

test("a room that's in order arrives as it was sent", () => {
  for (const game of GAMES) {
    const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, 3));
    const seats = Array.from({ length: n }, (_, i) => ({ name: `Zé O'Neill & ${i}`, color: colorFor(i + 9), ctrl: "x", online: true }));
    const room = { gameId: game.id, seats, settings: { [game.id]: readSettings(game.settings) }, game: game.newGame(seats.map(({ name, color }) => ({ name, color })), readSettings(game.settings), 1), chat: [{ id: 1, name: "Zé", color: colorFor(12), text: 'I <3 "this"' }] };
    const sent = copy({ t: "room", room, mine: [0], now: 5 });
    assert.deepEqual(tidyMessage(copy(sent)), sent, game.id);
  }
});

test("colours: those the hub gives pass, anything else is dropped", () => {
  for (let i = 0; i < 40; i++) assert.equal(safeColor(colorFor(i)), colorFor(i));
  for (const c of [BAD, "red;background:url(//x)", "a".repeat(41), 5, null, undefined, {}, ["red"]]) assert.equal(safeColor(c), "");
});

test("markup goes from texts and keys at any depth; numbers and bytes stay", () => {
  const bytes = new Uint8Array([60, 62]);
  assert.deepEqual(tidy({ a: [{ "<b>": '<i x="1">' }], n: 1.5, no: null, yes: true }), { a: [{ "‹b›": "‹i x=”1”›" }], n: 1.5, no: null, yes: true });
  assert.equal(tidy(bytes), bytes);
});

test("messages: chat stays as typed, moves and live data are made safe, a private game's pass as sent", () => {
  assert.equal(tidyMessage({ t: "chat", text: "<3" }).text, "<3");
  assert.equal(tidyMessage({ t: "act", action: { word: BAD } }).action.word.includes("<"), false);
  assert.equal(tidyMessage({ t: "live", data: { w: BAD } }).data.w.includes('"'), false);
  const view = roomView({ name: "x" });
  assert.deepEqual(tidyMessage({ t: "live", data: { k: 0, p: '{"a":"<"}' } }, view).data, { k: 0, p: '{"a":"<"}' });
  for (const none of [null, undefined, 0, "room"]) assert.equal(tidyMessage(none), null);
});

test("a recording's states, seats and live data are made safe", () => {
  const steps = readPart([
    { at: 1, state: { players: [{ color: BAD }] }, room: { seats: [{ name: "A", color: BAD }], mine: [0] } },
    [5, "s", [1, { players: [2, 1, { 0: [1, { color: [0, BAD], w: [0, BAD] }] }] }]],
    [5, "l", 0, { w: BAD }, 0],
  ].map(l => JSON.stringify(l)).join("\n"));
  assert.equal(/<|\\"/.test(JSON.stringify(steps)), false);
  assert.equal(steps[1].state.players[0].color, "");
});
