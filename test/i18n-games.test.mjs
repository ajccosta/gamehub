// Every game played by its demo twice, in English and in another language: the state must come out the
// same (nothing translated is kept in it, and no rule depends on the language), and all it says must
// have a translation.
// One game: node --test --test-name-pattern "^sueca " test/i18n-games.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { setLanguage, missing } from "../src/i18n.js";
import { GAMES, PROTOTYPES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { TRANSLATED } from "../tools/i18n.mjs";

const dice = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), seed | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
function play(game, seed, steps, said) {
  // Some games shuffle with these: the same numbers each time.
  const { random } = Math, { getRandomValues } = crypto, own = dice(seed + 77);
  Math.random = own;
  crypto.getRandomValues = a => a.map((_, i) => a[i] = own() * 2 ** 32);
  try { return playOn(game, seed, steps, said); } finally { Math.random = random; crypto.getRandomValues = getRandomValues; }
}
function playOn(game, seed, steps, said) {
  const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, 2 + seed % 3)), names = ["Ana", "Player 2", "Computer 1", "Rui"];
  const players = Array.from({ length: n }, (_, i) => ({ name: names[i % 4], color: "#123456" }));
  const settings = Object.fromEntries(game.settings.map(s => {
    const all = s.options(n); return [s.key, seed ? all[(seed + s.key.length) % all.length][0] : s.def]; }));
  const rand = dice(seed), ctx = seat => ({ mine: [seat], you: i => i === seat, seats: players.map(p => ({ ...p, ctrl: "demo" })), viewing: seat, now: () => now });
  let now = 1000, g = game.newGame(players, settings, now);
  const say = () => {
    for (let i = 0; i < n; i++) { said(game.status(g, ctx(i)), game.score(g, i), game.note ? game.note(g, i) : ""); }
    const r = game.result(g); if (r) said(r.title || "", ...(r.lines || []));
  };
  for (const s of game.settings) { said(...s.options(n).map(o => o[1])); if (s.summary) said(s.summary(settings[s.key], n, settings) || ""); }
  for (let k = 0; k < steps && !game.result(g); k++) {
    now += 200;
    const d = game.demo(g, rand);
    if (d) g = game.act(g, d.seat, d.action, now) || g;
    if (game.tick) g = game.tick(g, now) || g;
    if (k % 7 === 0) say();
  }
  say();
  return JSON.stringify(g);
}
for (const game of [...GAMES, ...PROTOTYPES]) test(`${game.id} plays the same in every language`, async () => {
  for (const seed of [0, 1, 2]) {
    const text = [], english = play(game, seed, 400, (...x) => text.push(...x));
    for (const x of text) assert.ok(typeof x === "string" || typeof x === "number" || x == null, `not text: ${JSON.stringify(x)}`);
    for (const lang of TRANSLATED) {
      await setLanguage(lang); missing.clear();
      try {
        const there = play(game, seed, 400, (...x) => { for (const y of x) assert.ok(!/undefined|\[object|\{\w+[|}]/.test(y), `says ${y}`); });
        assert.ok(there === english, "the state differs between languages");
        assert.deepEqual([...missing], [], "not translated");
      } finally { await setLanguage("en"); }
    }
  }
});
