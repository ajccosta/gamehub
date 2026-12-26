// Translations (src/i18n.js): the machinery, and that every language covers everything the code says.
import test from "node:test";
import assert from "node:assert/strict";
import { t, msg, tr, many, who, num, scope, language, setLanguage, browserLanguage, missing, onLanguage, LANGUAGES } from "../src/i18n.js";
import { GAMES, PROTOTYPES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { TRANSLATED, folders, check, stray, literals } from "../tools/i18n.mjs";

const inPt = async f => { await setLanguage("pt-PT"); try { await f(); } finally { await setLanguage("en"); } };

test("English is the text in the code", () => {
  assert.equal(language(), "en");
  assert.equal(t("Start"), "Start");
  assert.equal(t("draw##result"), "draw");
  assert.equal(t("{n} {n|game|games}", { n: 1 }), "1 game");
  assert.equal(t("{n} {n|game|games}", { n: 2 }), "2 games");
  assert.equal(t("{name} left", { name: "Player 2" }), "Player 2 left");
  assert.equal(num(1.5, 2), "1.50");
});

test("another language, and English for what it lacks", () => inPt(async () => {
  assert.equal(t("Send"), "Enviar");
  assert.equal(t("draw##result"), "empate");
  assert.equal(t("{n} {n|player|players}", { n: 1 }), "1 jogador");
  assert.equal(t("{n} {n|player|players}", { n: 0 }), "0 jogadores");
  assert.equal(num(1.5), "1,5");
  assert.equal(t("Nothing translates {this}##ever", { this: "Ana" }), "Nothing translates Ana");
  assert.ok(missing.delete(": Nothing translates {this}##ever"));
  assert.equal(scope("no-such-game").t("Send"), "Enviar", "a game falls back to the hub's words");
}));

test("default names are translated, players' own never", () => inPt(async () => {
  assert.equal(who("Player 2"), "Jogador 2");
  assert.equal(who("Computer 1"), "Computador 1");
  assert.equal(who("Send"), "Send");
  assert.equal(t("{name} left the call", { name: "Start" }), "Start saiu da chamada");
}));

test("a sentence kept in the state is plain JSON, read in each device's language", async () => {
  const kept = JSON.parse(JSON.stringify(msg("{names} tie!", { names: many(["Ana", "Rui", "Player 3"], ", ", " & ") })));
  assert.equal(tr(kept), "Ana, Rui & Player 3 tie!");
  await inPt(() => {
    assert.equal(tr(kept), "Empate entre Ana, Rui e Jogador 3!");
    assert.equal(tr(msg("{problem} Local players still work.", { problem: msg("Joining…") })), "A entrar… Neste dispositivo podes continuar a jogar.");
    assert.equal(tr("Ana drew two cards."), "Ana drew two cards.", "a line saved before translations");
    assert.equal(tr(""), "");
    assert.equal(tr(null), "");
  });
});

test("the browser's language picks one the hub has", () => {
  assert.equal(browserLanguage(["pt-PT", "en"]), "pt-PT");
  assert.equal(browserLanguage(["pt-BR"]), "pt-PT");
  assert.equal(browserLanguage(["fr-FR", "en-GB", "pt"]), "en");
  assert.equal(browserLanguage(["fr"]), "en");
  assert.equal(browserLanguage([]), "en");
});

test("switching tells who listens, once per change", async () => {
  const seen = [], off = onLanguage(id => seen.push(id));
  await setLanguage("pt-PT"); await setLanguage("pt-PT"); await setLanguage("en"); off(); await setLanguage("en");
  assert.deepEqual(seen, ["pt-PT", "en"]);
});

test("every game's folder is where its translations are looked for", () => {
  const all = folders();
  for (const g of [...GAMES, ...PROTOTYPES]) assert.ok(all.includes(g.lang || g.id), `${g.id}: set lang to its folder's name`);
});

test("the check itself reads code right", () => {
  const src = 'f("a b") // "no"\n/* "no" */ const r = /"no"/g, x = a / b; t(`x ${t("in ner")} y`); y ? t("yes\\u2026") : "\\"q\\"";';
  assert.deepEqual(literals(src).map(l => l.text), ["a b", "in ner", "x ${} y", "yes…", '"q"']);
});

// Placeholders of a text, and how many forms each plural has.
const holes = s => [...new Set([...s.matchAll(/\{(\w+)[^{}]*\}/g)].map(m => m[1]))].sort().join();
const forms = s => [...s.matchAll(/\{\w+((?:\|[^{}|]*)+)\}/g)].map(m => m[1].split("|").length - 1);
const tags = s => [...s.matchAll(/<\/?\w+/g)].map(m => m[0]).sort().join();

const PARTS = ["", ...folders()];
for (const lang of TRANSLATED) for (const dir of PARTS)
  test(`${lang}: ${dir || "the hub"}`, async () => {
    const c = await check(dir, lang), plurals = LANGUAGES.find(l => l.id === lang).plurals.length;
    assert.deepEqual(c.missing, [], "not translated");
    assert.deepEqual(c.unused, [], "translated but no longer in the code");
    for (const [en, text] of Object.entries(c.own)) {
      assert.ok(typeof text === "string" && text.trim() || !en.trim(), `empty: ${en}`);
      // A translation may count what English needn't ("the column", "the columns"), if the game passes the number as n.
      const counted = /\{n\b/.test(en) ? text : text.replace(/\{n\|[^{}]*\}/g, "");
      assert.equal(holes(counted), holes(en), `placeholders of: ${en}`);
      assert.equal(tags(text), tags(en), `markup of: ${en}`);
      for (const n of forms(text)) assert.equal(n, plurals, `plural forms of: ${en}`);
    }
  });

for (const dir of PARTS)
  test(`text for players goes through translation: ${dir || "the hub"}`, async () => {
    assert.deepEqual((await stray(dir)).map(s => `${s.where} ${s.text}`), []);
  });
