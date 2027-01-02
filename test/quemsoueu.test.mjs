import { dealOf, readNotes, keepNotes, dropNotes } from "../src/games/quemsoueu/notes.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, removePlayer, redact, SETTINGS } from "../src/games/quemsoueu/rules.js";
import { GROUPS, groupOf, nameOf } from "../src/games/quemsoueu/characters.js";
import { SYMBOLS } from "../src/games/quemsoueu/art.js";
import game from "../src/games/quemsoueu/index.js";

const start = (n = 4, set = {}, seed = 1000) => newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" })), set, 1, seed);

test("every group has a picture and enough characters for a full table, and no character comes twice", () => {
  for (const g of GROUPS) assert.ok(SYMBOLS[g.id] && g.list.length >= game.maxPlayers, g.id);
  for (const lang of ["en", "pt-PT"]) {
    const names = GROUPS.flatMap(g => g.list.map(c => nameOf(c, lang)));
    assert.equal(new Set(names).size, names.length, lang);
    for (const x of names) assert.ok(x && x === x.trim() && x.length <= 30 && !/[=\n]/.test(x), x);
  }
  assert.equal(nameOf("Snow White", "pt-PT"), "Branca de Neve");
  assert.equal(nameOf("Shrek", "pt-PT"), "Shrek");
});

test("everyone gets a character of their own, from the groups picked or from all", () => {
  const seen = new Set();
  for (let seed = 1; seed < 60; seed++) {
    const all = start(12, {}, seed), some = start(12, { games: 1, tales: 1 }, seed);
    for (const g of [all, some]) assert.equal(new Set(g.chars).size, 12);
    all.chars.forEach(c => seen.add(groupOf(c)));
    assert.ok(some.chars.every(c => ["games", "tales"].includes(groupOf(c))));
  }
  assert.equal(seen.size, GROUPS.length);
  assert.deepEqual(start(4, {}, 7), start(4, {}, 7));
});

test("the time of the deal doesn't give the characters away", () => {
  const deals = Array.from({ length: 5 }, () => newGame(start().players, {}, 1000));
  assert.ok(new Set(deals.map(g => g.chars.join())).size > 1);
  assert.ok(!("seed" in deals[0]));
});

test("a device is sent everyone's character but its own, until the end", () => {
  const g = start(), full = JSON.stringify(g);
  g.chars.forEach((c, i) => {
    const mine = redact(g, [i]);
    assert.deepEqual(mine.chars, g.chars.map((x, k) => k === i ? null : x));
    assert.ok(!JSON.stringify(mine).includes(JSON.stringify(c)));
  });
  assert.deepEqual(redact(g, [0, 2]).chars, [null, g.chars[1], null, g.chars[3]]);
  assert.deepEqual(redact(g, []).chars, [null, null, null, null], "a screen everybody sees");
  assert.equal(JSON.stringify(g), full);
  const over = act(g, 1, { t: "won", seats: [1] });
  assert.deepEqual(redact(over, []).chars, g.chars);
});

test("any player says who won, one or several, and the game is over", () => {
  const g = start();
  assert.equal(game.result(g), null);
  const over = act(g, 3, { t: "won", seats: [2, 0] });
  assert.deepEqual(game.result(over).winners, [0, 2]);
  assert.equal(game.result(over).lines.length, 4);
  assert.ok(game.result(over).lines[0].includes(g.chars[0]));
  assert.equal(act(over, 0, { t: "won", seats: [1] }), null);
});

test("what makes no sense is refused", () => {
  const g = removePlayer(start(), 2);
  for (const a of [null, {}, { t: "won" }, { t: "won", seats: [] }, { t: "won", seats: [9] }, { t: "won", seats: [0, 0] }, { t: "won", seats: ["0"] }, { t: "won", seats: [2] }, { t: "guess", seats: [0] }]) assert.equal(act(g, 0, a), null, JSON.stringify(a));
  for (const seat of [-1, 2, 4]) assert.equal(act(g, seat, { t: "won", seats: [0] }), null);
});

test("the game goes on without who leaves, and stops with one left", () => {
  let g = removePlayer(start(3), 0);
  assert.equal(g.done, false);
  g = removePlayer(g, 1);
  assert.ok(g.done);
  assert.deepEqual(game.result(g).winners, []);
  assert.ok(game.result(g).title);
});

test("the settings say what's picked", () => {
  assert.equal(SETTINGS[0].summary(0, 2, {}), "All characters");
  assert.equal(SETTINGS[0].summary(0, 2, { games: 1, portugal: 1 }), "Video games, Portugal");
});

test("notes are found again after a reload, and never in another deal", () => {
  const box = new Map(), kept = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  const g = start(), deal = dealOf(redact(g, [1]), 1);
  keepNotes(deal, "real, a singer", kept);
  assert.equal(readNotes(dealOf(removePlayer(redact(g, [1]), 3), 1), kept), "real, a singer", "somebody leaving changes nothing");
  assert.equal(readNotes(dealOf(redact(g, [2]), 2), kept), "");
  assert.equal(readNotes(dealOf(redact({ ...g, chars: [...g.chars].reverse() }, [1]), 1), kept), "");
  assert.ok(!deal.includes(JSON.stringify(g.chars[1])));
  dropNotes(kept);
  assert.equal(readNotes(deal, kept), "");
  assert.equal(readNotes(deal, null), "", "where the browser keeps nothing");
});
