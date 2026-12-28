import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/cantiga/rules.js";
import { BAND, STAGES } from "../src/games/cantiga/music.js";
import { demo } from "../src/games/cantiga/demo.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const random = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test("demo writes whole songs by actions alone, as the preview has no tick", () => {
  for (const n of [1, 2, 3, 5, 8]) for (const mode of ["pass", "jam"]) {
    const rand = random(n * 77);
    let g = newGame(players(n), { mode }, 5000 + n), now = 5000 + n, moves = 0, refused = 0;
    while (!g.done) {
      assert.ok(++moves < 3000, "never ended");
      const m = demo(g, rand);
      if (!m && mode === "jam") break;   // which has no end of its own
      assert.ok(m, "demo gave no move in a running game");
      const next = act(g, m.seat, m.action, now += 1000);
      if (!next) { assert.ok(++refused < 25, `${JSON.stringify(m)} refused in ${g.phase}`); continue; }
      refused = 0; g = next;
    }
    // in a jam the demo writes a part per player
    for (const s of g.songs) for (const part of mode === "jam" ? BAND.slice(0, n) : STAGES) assert.ok(s.grid[part].flat().some(Boolean), `${mode} ${n}: no ${part}`);
  }
});
