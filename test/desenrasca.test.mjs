import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, removePlayer, turnOf, teamOf, mates, wordOf, winners, SETTINGS, WORD_MS, LOOK_MS } from "../src/games/desenrasca/rules.js";
import { penOp, point } from "../src/games/rabisco/ink.js";
import { LANGS } from "../src/games/rabisco/words.js";
import desenrasca from "../src/games/desenrasca/index.js";

const T0 = 1000;
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (n = 4, set = {}) => newGame(players(n), set, T0);
const play = (g, a, now = T0, seat = g.drawer) => act(g, seat, { turn: g.turn, ...a }, now);
const go = (g, now = T0) => play(g, { t: "go" }, now);
const drawing = (g, now = T0) => { g = go(g, now); while (g.phase !== "draw") g = play(g, { t: "skip" }, now); return g; };
const stroke = penOp(1, 1) + point(10, 20) + point(50, 60);
const ctx = { mine: [0, 1, 2, 3], you: () => false };

test("local players are allowed, and settings have number values with a default among them", () => {
  assert.ok(!desenrasca.onePerDevice);
  for (const s of SETTINGS) {
    const values = s.options(4).map(([v]) => v);
    assert.ok(values.includes(s.def) && values.every(Number.isInteger), s.key);
  }
  assert.equal(start().set.away, 5);
});

test("a turn: look away, the word, look again, then the drawing time", () => {
  let g = start();
  assert.equal(g.phase, "between");
  assert.equal(tick(g, T0 + 1e9), null);   // waits for the drawer as long as it takes
  g = go(g);
  assert.deepEqual([g.phase, g.ends], ["away", T0 + 5000]);
  assert.equal(tick(g, T0 + 4999), null);
  let now = g.ends;
  g = tick(g, now);
  assert.deepEqual([g.phase, g.ends], ["word", now + WORD_MS]);
  g = tick(g, now = g.ends);
  assert.deepEqual([g.phase, g.ends], ["look", now + LOOK_MS]);
  g = tick(g, now = g.ends);
  assert.deepEqual([g.phase, g.ends], ["draw", now + 60000]);
  assert.ok(LANGS[0].words.includes(wordOf(g)));
  const word = wordOf(g);
  g = tick(g, g.ends);
  assert.equal(g.phase, "between");
  assert.deepEqual(g.past, { drawer: 0, word, got: false });
  assert.deepEqual(g.scores, [0, 0]);
});

test("the status and notes never give the word away before the end", () => {
  let g = start();
  for (let k = 0; k < 5; k++) {
    if (wordOf(g)) for (const text of [desenrasca.status(g, ctx), ...g.players.map((_, i) => desenrasca.note(g, i) + desenrasca.score(g, i))]) assert.ok(!text.includes(wordOf(g)));
    g = k ? play(g, { t: "skip" }) || g : go(g);
  }
});

test("only the drawer acts, in the turn and phase they saw", () => {
  const g = drawing(start());
  assert.equal(play(g, { t: "got" }, T0, 1), null);
  assert.equal(act(g, 0, { t: "got", turn: g.turn - 1 }, T0), null);
  assert.equal(play(g, { t: "got" }, g.ends), null);
  for (const t of ["go", "skip", "swap", "show", "fix", "finish", "constructor"]) assert.equal(play(g, { t }), null, t);
});

test("another word can be had while first reading, not when seeing it again", () => {
  let g = play(go(start()), { t: "skip" });
  const seen = [wordOf(g)];
  g = play(g, { t: "swap" }, T0 + 3000);
  assert.equal(g.ends, T0 + 3000 + WORD_MS);
  seen.push(wordOf(g));
  g = play(g, { t: "swap" });
  seen.push(wordOf(g));
  assert.equal(new Set(seen).size, 3);
  assert.equal(play(g, { t: "swap" }), null);
  g = play(drawing(start()), { t: "peek" });
  assert.equal(play(play(g, { t: "skip" }), { t: "swap" }), null);
});

test("seeing the word again goes through looking away, with the time stopped and the drawing kept", () => {
  let g = drawing(start());
  g = play(g, { t: "draw", rev: 0, keep: 0, ops: [stroke] });
  const word = wordOf(g);
  g = play(g, { t: "peek" }, T0 + 20000);
  assert.deepEqual([g.phase, g.ends], ["away", T0 + 25000]);
  let now;
  while (g.phase !== "draw") g = tick(g, now = g.ends);
  assert.equal(g.ends - now, 40000);
  assert.equal(wordOf(g), word);
  assert.deepEqual(g.ops, [stroke]);
});

test("a drawer alone at their device reads the word at once", () => {
  let g = play(start(), { t: "go", alone: true });
  assert.equal(g.phase, "word");
  g = tick(g, g.ends);
  assert.equal(g.phase, "draw");
  assert.equal(play(g, { t: "peek" }, g.at), null);
});

test("a guess scores for the team, and a wrong call can be put right", () => {
  let g = play(drawing(start()), { t: "got" });
  assert.deepEqual(g.scores, [1, 0]);
  assert.equal(turnOf(g), 1);
  g = play(g, { t: "fix" });
  assert.deepEqual([g.scores, g.past.got], [[0, 0], false]);
  g = play(g, { t: "fix" });
  assert.deepEqual(g.scores, [1, 0]);
  assert.equal(play(start(), { t: "fix" }), null);
});

test("teams take turns and everyone draws in a round; a smaller team has somebody draw twice", () => {
  for (const [n, teams, order] of [[4, 2, [0, 1, 2, 3]], [5, 2, [0, 1, 2, 3, 4, 1]], [6, 3, [0, 1, 2, 3, 4, 5]], [5, 4, [0, 1, 2, 3, 4, 1]]]) {
    let g = start(n, { teams, rounds: 1 });
    const drew = [];
    while (!g.over) { drew.push(g.drawer); g = play(drawing(g), { t: "pass" }); }
    assert.deepEqual(drew, order);
  }
  assert.equal(start(8, { teams: 4 }).teams, 4);
});

test("the game ends with a result by team", () => {
  let g = start(4, { rounds: 1 });
  while (!g.over) g = play(drawing(g), { t: teamOf(g, g.drawer) === 1 ? "got" : "pass" });
  assert.equal(desenrasca.result(g), null);
  assert.equal(play(g, { t: "go" }), null);
  g = play(g, { t: "finish" });
  assert.deepEqual(desenrasca.result(g), { winners: [1, 3], title: "Team 2 won!", lines: ["Team 2 (P1, P3): 2", "Team 1 (P0, P2): 0"] });
  const tie = { ...g, scores: [2, 2] };
  assert.deepEqual(winners(tie), [0, 1, 2, 3]);
  assert.equal(desenrasca.result(tie).title, "It's a tie!");
});

test("a player leaving passes their turn on, and a team of one ends the game", () => {
  let g = removePlayer(drawing(start(6)), 0, T0);
  assert.deepEqual([g.phase, g.drawer, g.past.got], ["between", 1, false]);
  g = removePlayer(start(6), 0, T0);
  assert.deepEqual([g.phase, g.drawer], ["between", 2]);
  assert.deepEqual(mates(g, 0), [2, 4]);
  g = removePlayer(g, 4, T0);
  assert.ok(g.done);
  assert.equal(removePlayer(g, 1, T0), g);
  g = start(6, { rounds: 1 });
  while (!g.over) g = play(drawing(g), { t: "pass" });
  g = removePlayer(g, g.drawer, T0);
  assert.ok(play(g, { t: "finish" }).done);
});

test("a guesser leaving a team that can still play changes nothing else", () => {
  const g = drawing(start(6)), s = removePlayer(g, 2, T0);
  assert.deepEqual(s, { ...g, players: g.players.map((p, i) => i === 2 ? { ...p, out: true } : p) });
  assert.deepEqual(play(s, { t: "got" }).scores, [1, 0]);
});

test("the last turn can still be put right before the result, and may decide it", () => {
  let g = start(4, { rounds: 1 });
  while (!g.over) g = play(drawing(g), { t: "pass" });
  assert.deepEqual(winners(g), [0, 1, 2, 3]);
  g = play(play(g, { t: "fix" }), { t: "finish" });
  assert.deepEqual(g.scores, [0, 1]);
  assert.deepEqual(desenrasca.result(g).winners, [1, 3]);
  assert.equal(play(g, { t: "fix" }), null, "not after it");
});
