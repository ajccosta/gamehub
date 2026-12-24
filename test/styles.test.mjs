// All the stylesheets load together, so a class name two of them style is one game restyling another.
// Each game keeps its classes under a prefix of its own (.ch, .ch-dice, ...); this fails when two
// games share one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const games = new URL("../src/games/", import.meta.url), SHEETS = {};
for (const id of readdirSync(games)) {
  const css = new URL(`${id}/style.css`, games);
  if (existsSync(css)) SHEETS[id] = css;
}

// The prefixes a stylesheet styles on their own: "ch" for `.ch` and `.ch-dice.on`. A class inside
// another one's selector (`.st .hex`, `.dr > .rb-paper`) stays in that game, so it doesn't count.
function prefixes(css) {
  const found = new Set();
  let flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let was; was !== flat;) { was = flat; flat = flat.replace(/\([^()]*\)/g, ""); }   // :not(...), url(...)
  for (const [, selectors] of flat.matchAll(/([^{};]+)\{/g)) for (const s of selectors.split(",")) {
    const m = /^\.([a-z][a-z0-9]*)[^\s>+~]*$/i.exec(s.trim());
    if (m) found.add(m[1]);
  }
  return found;
}

test("prefixes are read from a stylesheet's own selectors", () => {
  assert.deepEqual([...prefixes(`/* .no {} */ .ab, .cd-x:not(.no, :is(.no)):hover { width: calc(1px * (2 + 3)); }
    @media (width > 1px) { .ef.on { top: 0; } } .gh .no, .on > .no { top: 0; } @keyframes no { 50% { top: 0; } }`)], ["ab", "cd", "ef"]);
});

test("no two games share a class prefix", () => {
  const owners = {};
  for (const [id, css] of Object.entries(SHEETS)) for (const p of prefixes(readFileSync(css, "utf8"))) (owners[p] ??= []).push(id);
  const shared = Object.entries(owners).filter(([, ids]) => ids.length > 1).map(([p, ids]) => `.${p}: ${ids.join(", ")}`);
  assert.deepEqual(shared, []);
});
