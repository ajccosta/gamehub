import { test } from "node:test";
import assert from "node:assert/strict";
import { GAMES, CATEGORIES, byCategory } from "../src/games/index.js";

test("every game sits under one of the card headings", () => {
  const ids = CATEGORIES.map(c => c.id);
  for (const g of GAMES) assert.ok(ids.includes(g.category), `${g.id}: category ${g.category}`);
  assert.equal(new Set(ids).size, ids.length);
});

test("a game's smaller heading is one its category has, and every game shows exactly once", () => {
  for (const g of GAMES) if (g.sub) assert.ok(CATEGORIES.find(c => c.id === g.category).subs?.some(s => s.id === g.sub), `${g.id}: sub ${g.sub}`);
  const shown = byCategory(GAMES).flatMap(c => c.groups.flatMap(s => s.games.map(g => g.id)));
  assert.deepEqual([...shown].sort(), GAMES.map(g => g.id).sort());
});

test("Action splits into 2D and 3D, and a heading with no games is left out", () => {
  const action = byCategory(GAMES).find(c => c.name === "Action");
  assert.deepEqual(action.groups.map(s => s.name), ["2D and 2.5D", "3D"]);
  assert.ok(action.groups[1].games.some(g => g.id === "highway"));
  const flat = byCategory(GAMES.filter(g => g.category === "action" && !g.sub));
  assert.deepEqual(flat.map(c => c.groups.length), [1]);
});
