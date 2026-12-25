// Telhado's computer players: they fight on every rooftop with every weapon and in every twist, and a
// stronger level beats a weaker one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, advance } from "../src/games/telhado/rules.js";
import { ROOFS, WEAPONS, TWISTS } from "../src/games/telhado/tables.js";
import telhado from "../src/games/telhado/index.js";

// Plays a game out; `was(s)` sees it every quarter of a second.
function play(levels, settings, now, was = () => {}) {
  let g = newGame(levels.map(level => ({ name: level, ai: { level } })), settings, now);
  while (!g.done && g.t - now < 6e5) { g = advance(g, g.t + 250); was(g); }
  return g;
}

test("every level is offered and has one default", () => {
  assert.deepEqual(telhado.ai.levels.map(l => l.id), ["beginner", "gentle", "steady", "sharp", "pro"]);
  assert.equal(telhado.ai.levels.filter(l => l.def).length, 1);
});

test("the strongest beats the weakest nearly every time, from either side", () => {
  let won = 0;
  for (let k = 0; k < 12; k++) {
    const g = play(k % 2 ? ["pro", "beginner"] : ["beginner", "pro"], { target: 3 }, 1e6 + k * 7919);
    assert.ok(g.done);
    if (g.level[g.winner] === "pro") won++;
  }
  assert.ok(won >= 9, `pro won ${won} of 12`);
});

test("they shoot and score on every rooftop and with every weapon", () => {
  for (const [key, table] of [["roof", ROOFS], ["weapon", WEAPONS]]) for (const e of table) {
    let shots = 0;
    const g = play(["steady", "steady"], { target: 3, [key]: e.id }, 2e6, s => { shots = Math.max(shots, s.count); });
    assert.ok(g.done, `${e.id}: the game never ended`);
    assert.ok(shots > 2, `${e.id}: ${shots} shots`);
  }
});

test("every twist comes up, and rounds end in it", () => {
  const seen = new Set();
  for (let k = 0; k < 6; k++) play(["sharp", "sharp"], { target: 5, twists: "all" }, 3e6 + k * 7919, s => { if (s.over) seen.add(s.twist); });
  assert.deepEqual([...seen].sort(), TWISTS.map(t => t.id).sort());
});
