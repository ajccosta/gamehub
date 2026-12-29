import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, removePlayer, turnOf, hint, winners, guessing, teamOf, SETTINGS, PICK_MS, REVEAL_MS, LOG_KEEP } from "../src/games/rabisco/rules.js";
import { LANGS, LEVELS, plain, edits, judge } from "../src/games/rabisco/words.js";
import { makeBoard, validOp, validOps, carriesOn, penOp, fillOp, point, pointAt, W, H, BW, S, PALETTE, RADII, OP_CHARS, MAX_CHARS, MAX_OPS, MAX_FILLS } from "../src/games/rabisco/ink.js";
import rabisco from "../src/games/rabisco/index.js";

const T0 = 1000;
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (n = 3, set = {}) => newGame(players(n), set, T0);
const play = (g, seat, a, now = T0) => act(g, seat, { turn: g.turn, ...a }, now);
// A game with its first word picked, or one put in its place.
function drawn(n = 3, set = {}, word = null) {
  const g = play(start(n, set), 0, { t: "pick", i: 0 });
  return word ? { ...g, word } : g;
}
const guess = (g, seat, x = g.word, now = T0) => play(g, seat, { t: "guess", x }, now);
const stroke = (n = 3) => penOp(1, 1) + Array.from({ length: n }, (_, i) => point(10 * i % W, 20)).join("");
const draw = (g, ops, more = {}, seat = g.drawer) => play(g, seat, { t: "draw", rev: g.rev, keep: g.ops.length, ops, ...more });

test("the word lists are long, tidy and have no word twice", () => {
  assert.equal(LANGS.length, 2);
  for (const { name, words } of LANGS) {
    assert.ok(words.length >= 300, `${name.k}: ${words.length}`);
    assert.equal(new Set(words.map(plain)).size, words.length, name.k);
    for (const w of words) assert.ok(w === w.trim() && plain(w).length >= 2 && w.length <= 24 && !/\s\s/.test(w), w);
  }
});

test("every setting has number values and a default among them", () => {
  for (const s of SETTINGS) {
    const values = s.options().map(o => o[0]);
    assert.ok(values.every(Number.isInteger) && values.includes(s.def), s.key);
    for (const v of values) assert.equal(typeof s.summary(v), "string");
  }
});

test("matching ignores case, accents, punctuation, spaces and a leading article", () => {
  assert.equal(judge("  ICE-cream! ", "ice cream", 0), "right");
  assert.equal(judge("the cat", "cat", 0), "right");
  assert.equal(judge("Leao", "leão", 1), "right");
  assert.equal(judge("um cão", "cão", 1), "right");
  assert.equal(judge("aviao", "avião", 1), "right");
  assert.equal(judge("dog", "cat", 0), "wrong");
  assert.equal(judge("?!", "cat", 0), "wrong");
  // Every word matches itself, bare and in capitals.
  LANGS.forEach(({ words }, i) => { for (const w of words) { assert.equal(judge(w, w, i), "right"); assert.equal(judge(plain(w).toUpperCase(), w, i), "right"); } });
});

test("near misses are one letter out, two in a long word, and never in a tiny one", () => {
  assert.equal(edits("house", "huose"), 1);
  assert.equal(edits("house", "hose"), 1);
  assert.equal(edits("", "abc"), 3);
  assert.equal(judge("hause", "house", 0), "close");
  assert.equal(judge("houses", "house", 0), "close");
  assert.equal(judge("hats", "house", 0), "wrong");
  assert.equal(judge("cap", "cat", 0), "wrong");
  assert.equal(judge("elefant", "elephant", 0), "close");
  assert.equal(judge("elevent", "elephant", 0), "wrong");
});

test("the drawer alone picks one of three words", () => {
  const g = start();
  assert.equal(g.choices.length, 3);
  assert.equal(turnOf(g), 0);
  assert.equal(play(g, 1, { t: "pick", i: 0 }), null);
  for (const i of [-1, 3, 1.5, "0", "length", null, undefined]) assert.equal(play(g, 0, { t: "pick", i }), null);
  const d = play(g, 0, { t: "pick", i: 2 });
  assert.equal(d.word, g.choices[2]);
  assert.equal(d.phase, "draw");
  assert.deepEqual(d.choices, []);
});

test("a wrong guess is logged with its text, a right one without it", () => {
  let g = guess(drawn(3, {}, "house"), 1, "castle");
  assert.deepEqual(g.log[0], { n: 1, s: 1, k: "wrong", x: "castle" });
  assert.equal(guess(g, 1, "castle"), null, "the same again");
  g = guess(g, 1, "hous");
  assert.equal(g.log[1].k, "close");
  g = guess(g, 2, "HOUSE");
  assert.deepEqual(g.log[2], { n: 3, s: 2, k: "right" });
  assert.ok(!JSON.stringify(g.log).toLowerCase().includes("house"));
});

test("the drawer and those who have it can't guess", () => {
  let g = drawn(3);
  assert.equal(guess(g, 0), null);
  g = guess(g, 1);
  assert.equal(guess(g, 1), null);
  assert.equal(guess(g, 1, "something"), null);
  assert.deepEqual(guessing(g), [2]);
});

test("neither the status nor the chips give the word away while it is drawn", () => {
  let g = guess(drawn(3), 1);
  const ctx = mine => ({ mine, you: i => mine.includes(i) });
  for (const mine of [[], [0], [1], [2]]) assert.ok(!rabisco.status(g, ctx(mine)).includes(g.word));
  for (let i = 0; i < 3; i++) assert.ok(!rabisco.note(g, i).includes(g.word));
  g = guess(g, 2);
  assert.ok(rabisco.status(g, ctx([2])).includes(g.word));
});

test("an earlier guess scores more, and the drawer scores by how many got it", () => {
  let g = drawn(3, { secs: 100 });
  g = guess(g, 1);
  assert.equal(g.scores[1], 300);
  g = guess(g, 2, g.word, T0 + 50000);
  assert.equal(g.scores[2], 200);
  assert.equal(g.phase, "reveal");
  assert.equal(g.scores[0], 200);
  let half = guess(drawn(3), 1);
  half = tick(half, half.ends);
  assert.deepEqual(half.scores, [100, 300, 0]);
  const none = drawn(3);
  assert.deepEqual(tick(none, none.ends).scores, [0, 0, 0]);
});

test("letters come up as time runs, never most of them, and gaps always show", () => {
  const start = play({ ...newGame(players(2), {}, T0), choices: ["hot air balloon"] }, 0, { t: "pick", i: 0 });
  const shown = now => hint(start, now).filter((c, i) => c !== null && start.word[i] !== " ").length;
  assert.equal(shown(T0), 0);
  assert.equal(hint(start, T0)[3], " ");
  let last = 0;
  for (let t = T0; t <= start.ends; t += 1000) { assert.ok(shown(t) >= last); last = shown(t); }
  assert.equal(last, 5);
  hint(start, start.ends).forEach((c, i) => assert.ok(c === null || c === start.word[i]));
  LANGS.forEach(({ words }, lang) => { for (const w of words) {
    const g = play({ ...newGame(players(2), { lang }, T0), choices: [w] }, 0, { t: "pick", i: 0 });
    assert.ok(hint(g, g.ends).filter(c => c === null).length >= plain(w).length / 2, w);
  } });
});

test("only the drawer may draw, and the drawing only grows unless its rev goes up", () => {
  let g = drawn();
  assert.equal(draw(g, [stroke()], {}, 1), null);
  g = draw(g, [stroke(3)]);
  g = draw(g, [stroke(5), stroke()], { keep: 0 });
  assert.equal(g.ops.length, 2);
  assert.equal(draw(g, [stroke(2)], { keep: 0 }), null, "shorter with the same rev");
  assert.equal(draw(g, [], { keep: 2 }), null, "nothing new");
  const undone = draw(g, [], { keep: 1, rev: 1 });
  assert.deepEqual([undone.ops.length, undone.rev], [1, 1]);
  assert.equal(draw(undone, [stroke()], { rev: 0 }), null, "an old rev");
  assert.deepEqual(draw(undone, [], { keep: 0, rev: 2 }).ops, []);
  assert.equal(draw(start(), [stroke()]), null, "before the word is picked");
});

test("ops that are malformed or too big are refused", () => {
  const good = [stroke(), penOp(0, 3) + point(-50, 700), fillOp(2, 5, 5)];
  for (const op of good) assert.ok(validOp(op), op);
  const bad = [null, 5, {}, [], "", "B1", "B1AAA", "B1AAAAA", "B9AAAA", "BxAAAA", "_1AAAA", "B1----", "B1AA A", "BfAAAAAAAA", "<b>AAA", "B1AAAA\n",
    ABC(PALETTE.length) + "1AAAA", "B" + RADII.length + "AAAA", penOp(1, 1) + "AAAA".repeat(OP_CHARS / 4 + 1)];
  function ABC(i) { return String.fromCharCode(65 + i); }
  for (const op of bad) { assert.ok(!validOp(op), String(op).slice(0, 20)); assert.equal(draw(drawn(), [op]), null); }
  const g = drawn(), long = stroke(1000);
  assert.ok(draw(g, Array(5).fill(long)));
  assert.equal(draw(g, Array(Math.ceil(MAX_CHARS / long.length)).fill(long)), null);
  assert.equal(draw(g, Array(MAX_OPS + 1).fill("B1AAAA")), null);
  assert.equal(draw(g, Array(MAX_FILLS + 1).fill("BfAAAA")), null);
  assert.ok(validOps([]));
});

test("malformed and late actions are refused, and nothing changes the game passed in", () => {
  const g = drawn(), was = JSON.stringify(g);
  for (const a of [null, undefined, 3, "guess", {}, { t: "nope" }, { t: "constructor" }, { t: "__proto__" }, { t: "pick", i: 0 }, { t: "next" }, { t: "guess" }, { t: "guess", x: 4 }, { t: "guess", x: "  " }, { t: "guess", x: { length: 3 } }])
    for (const seat of [0, 1]) assert.equal(act(g, seat, a && typeof a === "object" ? { turn: 0, ...a } : a, T0), null, JSON.stringify(a));
  for (const more of [{ keep: 1 }, { keep: -1 }, { keep: "0" }, { rev: 1.5 }, { rev: -1 }, { rev: 1e9 }, { ops: "B1AAAA" }, { ops: null }]) assert.equal(draw(g, [stroke()], more), null, JSON.stringify(more));
  assert.equal(guess(g, 7), null);
  assert.equal(guess(g, -1), null);
  assert.equal(act(g, 1, { t: "guess", x: g.word, turn: 5 }, T0), null, "another turn's guess");
  assert.equal(guess(g, 1, g.word, g.ends), null, "too late");
  guess(g, 1); draw(g, [stroke()]); tick(g, g.ends); removePlayer(g, 0, T0);
  assert.equal(JSON.stringify(g), was);
});

test("guesses are cut to length and the log is bounded", () => {
  let g = drawn();
  g = guess(g, 1, "x\u0000y\n" + "z".repeat(500));
  assert.equal(g.log[0].x.length, 40);
  assert.ok(g.log[0].x.startsWith("x y z"));
  for (let i = 0; i < 100; i++) g = guess(g, 1 + i % 2, "wrong " + i * 1111);
  assert.equal(g.log.length, LOG_KEEP);
  assert.equal(g.log.at(-1).n, 101);
});

test("time runs out in each phase, and tick is quiet until then", () => {
  let g = start(3, { secs: 60 });
  assert.equal(tick(g, T0 + PICK_MS - 1), null);
  const first = g.choices[0];
  g = tick(g, T0 + PICK_MS);
  assert.deepEqual([g.phase, g.word, g.ends], ["draw", first, T0 + PICK_MS + 60000]);
  assert.equal(tick(g, g.ends - 1), null);
  g = tick(g, g.ends);
  assert.equal(g.phase, "reveal");
  assert.equal(tick(g, g.ends - 1), null);
  assert.equal(g.ends - g.at, REVEAL_MS);
  g = tick(g, g.ends);
  assert.deepEqual([g.phase, g.drawer, g.turn, g.ops.length, g.log.length], ["pick", 1, 1, 0, 0]);
});

test("everyone draws once a round, with new words each turn, and the best score wins", () => {
  let g = start(4, { rounds: 3 }), now = T0;
  const drew = [], offered = [];
  while (!g.done) {
    if (g.phase === "pick") { drew.push([g.round, g.drawer]); offered.push(...g.choices); }
    if (g.phase === "draw" && g.drawer !== 2) g = play(g, 2, { t: "guess", x: g.word }, now);
    now = g.ends;
    g = tick(g, now);
  }
  assert.deepEqual(drew, [1, 2, 3].flatMap(r => [0, 1, 2, 3].map(s => [r, s])));
  assert.equal(new Set(offered).size, offered.length);
  assert.deepEqual(rabisco.result(g).winners, [2]);
  assert.equal(tick(g, now + 1e9), null);
  assert.equal(turnOf(g), -1);
  assert.deepEqual(winners({ ...g, scores: [5, 9, 9, 1] }), [1, 2]);
});

test("the longest game never runs out of words", () => {
  let g = start(10, { rounds: 5 }), turns = 0;
  while (!g.done) { if (g.phase === "pick") { turns++; assert.equal(g.choices.length, 3); } g = tick(g, g.ends); }
  assert.equal(turns, 50);
});

test("a level says which list each word offered comes from", () => {
  for (const lang of [0, 1]) LEVELS.forEach(({ from }, level) => {
    let g = start(10, { rounds: 5, level, lang });
    const offered = [];
    while (!g.done) {
      if (g.phase === "pick") { g.choices.forEach((w, i) => assert.ok(LANGS[lang][from[i]].includes(w), w)); offered.push(...g.choices); }
      g = tick(g, g.ends);
    }
    assert.equal(offered.length, 150);
    assert.equal(new Set(offered).size, offered.length);
  });
});

test("with teams, only the drawer's team guesses and the first right one scores for all of it", () => {
  let g = drawn(5, { teams: 1 });
  assert.deepEqual([0, 1, 2, 3, 4].map(i => teamOf(g, i)), [0, 1, 0, 1, 0]);
  assert.deepEqual(guessing(g), [2, 4]);
  assert.equal(guess(g, 1), null);
  assert.match(rabisco.status(g, { mine: [1] }), /other team/);
  g = guess(g, 4);
  assert.equal(g.phase, "reveal");
  assert.deepEqual(g.scores, [300, 0, 300, 0, 300]);
  assert.equal(tick(g, g.ends).drawer, 1);
});

test("teams draw in turn, equally often, and win together", () => {
  let g = start(5, { teams: 1, rounds: 2 });
  const drew = [];
  while (!g.done) {
    if (g.phase === "pick") drew.push(g.drawer);
    if (g.phase === "draw" && g.drawer % 2) g = play(g, g.drawer === 1 ? 3 : 1, { t: "guess", x: g.word }, g.at);
    g = tick(g, g.ends);
  }
  assert.deepEqual(drew, [0, 1, 2, 3, 4, 1, 0, 3, 2, 1, 4, 3]);
  const r = rabisco.result(g);
  assert.deepEqual(r.winners, [1, 3]);
  assert.equal(r.title, "Team 2 won!");
  assert.equal(rabisco.result({ ...g, scores: [5, 5, 5, 5, 5] }).title, "The teams tied!");
  assert.deepEqual(r.lines, ["Team 2 (P1, P3): 1800", "Team 1 (P0, P2, P4): 0"]);
});

test("teams need four players, and end when one has nobody left to guess", () => {
  assert.deepEqual(guessing(drawn(3, { teams: 1 })), [1, 2]);
  let g = removePlayer(drawn(5, { teams: 1 }), 0, T0);
  assert.equal(g.phase, "reveal");
  assert.equal(g.done, false);
  g = tick(g, g.ends);
  assert.equal(g.drawer, 1);
  g = tick(tick(tick(g, g.ends), g.ends + 1e6), 1e9);
  assert.equal(g.drawer, 2);
  assert.equal(removePlayer(g, 3, T0).done, true);
});

test("a leaving drawer ends the turn, and a leaving guesser may", () => {
  let g = guess(drawn(4), 1);
  const gone = removePlayer(g, 0, T0);
  assert.equal(gone.phase, "reveal");
  assert.deepEqual(gone.scores, [0, 300, 0, 0]);
  assert.equal(play(gone, 0, { t: "next" }), null);
  assert.equal(tick(gone, gone.ends).drawer, 1);
  g = removePlayer(g, 2, T0);
  assert.equal(g.phase, "draw");
  assert.equal(guess(g, 2), null);
  g = removePlayer(g, 3, T0);
  assert.equal(g.phase, "reveal");
  assert.equal(g.scores[0], 200, "everyone still here had it");
  const picking = removePlayer(start(3), 0, T0);
  assert.deepEqual([picking.phase, picking.drawer], ["pick", 1]);
});

test("players who left are skipped, and one player alone ends the game", () => {
  let g = removePlayer(start(3, { rounds: 2 }), 1, T0);
  const drew = [];
  while (!g.done) { if (g.phase === "pick") drew.push(g.drawer); g = tick(g, g.ends); }
  assert.deepEqual(drew, [0, 2, 0, 2]);
  let two = removePlayer({ ...drawn(2), scores: [500, 0] }, 0, T0);
  assert.equal(two.done, true);
  assert.deepEqual(rabisco.result(two).winners, [1]);
});

test("leaving a finished game doesn't change who won", () => {
  for (const [set, scores] of [[{ teams: 1 }, [100, 200, 100, 200]], [{}, [100, 400, 200, 300]]]) {
    let g = { ...drawn(4, set), scores, done: true };
    const was = rabisco.result(g);
    for (const seat of [1, 3, 2]) g = removePlayer(g, seat, T0);
    assert.deepEqual(rabisco.result(g), was);
  }
});

test("the same start and moves give the same game", () => {
  const run = () => { let g = drawn(3, { lang: 1 }); g = guess(g, 1, "nada"); g = tick(g, g.ends); return tick(g, g.ends); };
  assert.deepEqual(run(), run());
  assert.notDeepEqual(newGame(players(3), {}, 1).choices, newGame(players(3), {}, 2).choices);
});

test("points survive being written down, and stay near the paper", () => {
  for (const [x, y] of [[0, 0], [W, H], [-100, -100], [W + 100, H + 100], [123, 456]]) assert.deepEqual(pointAt(point(x, y), 0), [x, y]);
  assert.deepEqual(pointAt(point(-5000, 5000), 0), [-100, H + 100]);
});

test("a drawing painted bit by bit is the same as painted at once", () => {
  const wave = penOp(4, 2) + Array.from({ length: 60 }, (_, i) => point(i * 14 - 20, 300 + 200 * Math.sin(i / 5))).join("");
  const ops = [wave, fillOp(9, 5, 5), penOp(1, 0) + point(50, 50) + point(750, 60) + point(700, 550), fillOp(6, 730, 100), penOp(0, 3) + point(400, 300)];
  const once = makeBoard(), bits = makeBoard();
  once.show(ops);
  for (let i = 0; i < ops.length; i++) for (let k = 6; k <= ops[i].length; k += 4) {
    const part = [...ops.slice(0, i), ops[i].slice(0, k)];
    assert.ok(carriesOn(ops, part));
    bits.show(part);
  }
  assert.ok(Buffer.from(once.px).equals(Buffer.from(bits.px)));
  bits.show([...ops, stroke()]);
  bits.show(ops);
  assert.ok(Buffer.from(once.px).equals(Buffer.from(bits.px)), "after an undo");
});

test("a fill stops at a closed line, and lines have no gaps", () => {
  const board = makeBoard(), at = (x, y) => board.px[y * S * BW + x * S];
  board.show([penOp(1, 0) + [[100, 100], [500, 130], [420, 400], [100, 100]].map(p => point(...p)).join(""), fillOp(4, 350, 200)]);
  assert.equal(at(350, 200), 4);
  assert.equal(at(300, 115), 1);
  assert.equal(at(50, 50), 0);
  assert.equal(at(600, 300), 0);
  board.show([fillOp(3, -50, 20)]);
  assert.ok(board.px.every(c => c === 0));
});

test("a guess in the last moment still scores a hundred", () => {
  const g = drawn(3);
  assert.equal(guess(g, 1, g.word, g.ends - 1).scores[1], 100);
  assert.equal(guess(g, 1, g.word, g.ends), null, "too late");
});

test("once the word is out, the drawer may go on to the next turn, and nobody else", () => {
  const g = guess(guess(drawn(3), 1), 2), next = seat => play(g, seat, { t: "next" }, T0 + 10);
  assert.equal(g.phase, "reveal");
  assert.equal(next(1), null); assert.equal(next(2), null);
  const s = next(0);
  assert.deepEqual([s.phase, s.drawer, s.ends], ["pick", 1, T0 + 10 + PICK_MS]);
});

test("someone who guessed it and then left still counts for the drawer", () => {
  let g = removePlayer(guess(drawn(4), 1), 1, T0);
  assert.equal(g.phase, "draw");
  g = tick(g, g.ends);
  assert.equal(g.scores[0], 70, "one of three, of 200");
});
