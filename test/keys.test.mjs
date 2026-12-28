// The keyboard (src/keys.js): games take it back after a click elsewhere, never from someone who is writing.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { takeKeys } from "../src/keys.js";

// An element inside the ones that `inside` names, which is all closest() is asked about.
const at = (...inside) => ({ closest: q => q.split(",").some(s => inside.includes(s)) || null });
function asks(active, holds = false) {
  let took = 0;
  const root = { contains: () => holds, focus() { took++; } };
  globalThis.document = { activeElement: active === "root" ? root : active };
  takeKeys(root);
  return took === 1;
}

test("A game takes the keyboard from the page and its buttons", () => {
  assert.ok(asks(null));
  assert.ok(asks(at()));
});
test("A game that has the keyboard doesn't ask again", () => {
  assert.ok(!asks("root"));
  assert.ok(!asks(at(), true));
});
test("A game leaves the keyboard to whoever writes, or uses a sheet or a dialog", () => {
  for (const place of ["input", "textarea", "select", "[contenteditable]", ".sheet", "dialog", "[role=dialog]"]) assert.ok(!asks(at(place)), place);
});
test("Every game that asks for the keyboard as it draws does so through takeKeys", () => {
  const dir = new URL("../src/games/", import.meta.url);
  for (const g of readdirSync(dir)) {
    const view = new URL(g + "/view.js", dir);
    if (existsSync(view)) assert.doesNotMatch(readFileSync(view, "utf8"), /contains\([^)]*\)[^\n]*\)\s*root\.focus\(/, g);
  }
});
