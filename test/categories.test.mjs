import { test } from "node:test";
import assert from "node:assert/strict";
import { GAMES, CATEGORIES } from "../src/games/index.js";

test("every game sits under one of the card headings", () => {
  const ids = CATEGORIES.map(c => c.id);
  for (const g of GAMES) assert.ok(ids.includes(g.category), `${g.id}: category ${g.category}`);
  assert.equal(new Set(ids).size, ids.length);
});
