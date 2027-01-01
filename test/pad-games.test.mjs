// Every game can be played with a game controller, or says why not. A new game fails here until it is in one of
// the groups: things to choose (add its id to CHOSEN and try it with a controller: the highlight has to get to
// every move), a `pad` table of controls in its view (src/games/index.js says how), or `pad.none`, the reason.
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
const { GAMES, PROTOTYPES, gameById } = await import("../src/games/index.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();
const { gameText, missing, setLanguage } = await import("../src/i18n.js");
const { BUTTONS, STICKS } = await import("../src/pad/layouts.js");
after(() => setTimeout(() => process.exit(), 100).unref());

// Played by choosing among things on the screen, each tried from start to end with a made-up controller.
const CHOSEN = ["charlatan", "settlers", "lissabonne", "cascais", "agricouve", "ur", "hive", "snakes", "chainpop", "azulem", "cantanhede",
  "cinfaes", "setubal", "pandemonio", "ribatejo", "canasta", "sueca", "avelar", "aldeia", "rabisco", "desenrasca", "cantiga", "quiz", "quemsoueu"];
const ALL = [...GAMES, ...PROTOTYPES].map(g => gameById(g.id));
const padOf = g => g.view.pad || {};
const kindOf = g => padOf(g).none ? "none" : padOf(g).controls ? "direct" : CHOSEN.includes(g.id) ? "chosen" : null;
const folderOf = g => new URL(`../src/games/${g.id}/`, import.meta.url);
const text = m => typeof m === "string" ? m : m && m.k;

test("every game says how it is played with a controller", () => {
  for (const g of ALL) assert.ok(kindOf(g), `${g.id}: nothing says how it's played with a controller. See the top of this file.`);
  for (const id of CHOSEN) assert.ok(gameById(id) && kindOf(gameById(id)) === "chosen", `${id} is in CHOSEN and has controls of its own, or is gone`);
  assert.deepEqual(ALL.filter(g => kindOf(g) === "none").map(g => g.id), ["tabletennis"], "the games a controller can't play");
});

test("a game of choosing asks for nothing the highlight can't do", () => {
  for (const id of CHOSEN) for (const f of readdirSync(folderOf({ id })).filter(f => f.endsWith(".js"))) {
    const odd = readFileSync(new URL(f, folderOf({ id })), "utf8").match(/["'](dblclick|mousemove|dragstart|wheel)["']/);
    assert.ok(!odd || padOf(gameById(id)).note, `${id}/${f} listens to ${odd && odd[1]}: give it a \`pad\` with that control`);
  }
});

for (const g of ALL.filter(g => padOf(g).controls)) test(`${g.id}: its controls are complete`, () => {
  const spec = padOf(g);
  const list = typeof spec.controls === "function" ? null : spec.controls;
  if (!list) return assert.ok(spec.controls.length <= 1);
  assert.ok(list.length > 0);
  for (const c of list) {
    const on = [].concat(c.on);
    assert.ok(on.length && on.every(b => BUTTONS[b] || STICKS[b]), `${on} is no button or stick`);
    assert.ok(text(c.name) || typeof c.name === "function", `${on} has a name to show`);
    assert.ok(spec.own || typeof c.do === "function", `${text(c.name)} does something`);
  }
});

// Names and notes are words on the screen like any other.
test("what a controller shows for a game is in its Portuguese catalogue", async () => {
  await setLanguage("pt-PT");
  for (const g of ALL.filter(g => g.view.pad)) {
    const spec = padOf(g), list = Array.isArray(spec.controls) ? spec.controls : [];
    const tr = spec.tr || gameText(g).tr, words = [...list.map(c => c.all || c.name), spec.note, spec.none].filter(w => w && typeof w === "object");
    if (spec.point) assert.ok(spec.point.at && spec.point.tr && spec.point.aim && spec.point.a, `${g.id}: pad.point is whole`);
    // As the hub says them: what has no translation is counted as missing.
    const before = new Set(missing);
    words.forEach(tr);
    if (spec.point) [spec.point.aim, spec.point.a].forEach(spec.point.tr);
    assert.deepEqual([...missing].filter(m => !before.has(m)), [], `${g.id}: not in lang/pt-PT.js`);
  }
  await setLanguage("en");
});
