// The "New!" on a game's card: from the day it was added, for a few days.
import test from "node:test";
import assert from "node:assert/strict";
import { GAMES, NEW_DAYS, isNew } from "../src/games/index.js";
import { NEWS, newsNow } from "../src/news.js";

test("a game is new for a few days after it was added", () => {
  const g = { added: "2026-12-24" }, at = Date.parse(g.added);
  assert.ok(isNew(g, at));
  assert.ok(isNew(g, at + NEW_DAYS * 864e5 - 1));
  assert.ok(!isNew(g, at + NEW_DAYS * 864e5));
  assert.ok(!isNew({}, at), "a game without a date never is");
});

test("the dates in the catalogue are real days", () => {
  for (const g of GAMES) if (g.added !== undefined) {
    assert.match(g.added, /^\d{4}-\d\d-\d\d$/, g.id);
    assert.equal(new Date(g.added).toISOString().slice(0, 10), g.added, g.id);
  }
});

test("news about the hub goes away by itself, like a game's label", () => {
  for (const n of NEWS) {
    assert.equal(new Date(n.added).toISOString().slice(0, 10), n.added);
    assert.ok(n.text && n.icon.startsWith("<svg"));
    assert.ok(newsNow(Date.parse(n.added)));
  }
  const last = Math.max(...NEWS.map(n => Date.parse(n.added)));
  assert.equal(newsNow(last + NEW_DAYS * 864e5), null);
});
