import { test } from "node:test";
import assert from "node:assert/strict";
import quiz from "../src/games/quiz/index.js";
import { newGame, act, tick, removePlayer, redact, winners, ranking, points, READY_MS, REVEAL_MS } from "../src/games/quiz/rules.js";
import { TYPES, SUBJECTS, typeById, ask, roman } from "../src/games/quiz/types.js";
import { KINDS, distance, FAR_KM } from "../src/games/quiz/kinds.js";
import { BOARDS } from "../src/games/quiz/boards.js";
import { SETTINGS, typeKey } from "../src/games/quiz/settings.js";
import { drawn, pictureKey, picture } from "../src/games/quiz/art.js";
import { random } from "../src/games/quiz/chance.js";
import { plan } from "../src/games/quiz/plan.js";
import { tidy } from "../src/tidy.js";

const T0 = 1e12;
const READY = TYPES.filter(x => x.items.length);
const only = (...ids) => Object.fromEntries(TYPES.map(x => [typeKey(x.id), ids.includes(x.id) ? 1 : 0]));
const people = (n, ai = 0) => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000", ...(i >= n - ai ? { ai: { level: "normal" } } : {}) }));
const start = (n = 3, set = {}, ai = 0, now = T0) => newGame(people(n, ai), set, now);
const play = (g, seat, a, now) => act(g, seat, { turn: g.n, ...a }, now);
const asked = (n, set, ai) => play(start(n, set, ai), 0, { t: "start" }, T0);
const wrongFor = q => (q.right + 1) % q.options.length;

test("every quiz type has a subject, a way to answer it, a board, a picture and enough questions of its own", () => {
  assert.equal(new Set(TYPES.map(x => x.id)).size, TYPES.length);
  assert.equal(new Set(TYPES.map(x => x.name.k)).size, TYPES.length);
  for (const x of TYPES) {
    assert.ok(SUBJECTS.some(s => s.id === x.subject), x.id);
    assert.ok(KINDS[x.kind] && BOARDS[x.kind], x.id);
    assert.ok(drawn().includes(x.id), `${x.id} has no picture`);
    assert.ok(x.items.length >= 15, `${x.id}: ${x.items.length} questions`);
    assert.ok(x.items.every(i => [1, 2, 3].includes(i.level)), x.id);
    assert.ok(x.items.some(i => i.level === 1), `${x.id} has nothing easy`);
  }
  assert.ok(READY.length >= 15);
  assert.ok(new Set(READY.map(x => x.kind)).size >= 5, "too few ways to answer");
});

test("each question of each type has different options and a right answer that scores full, and only that one", () => {
  for (const x of READY) {
    const kind = KINDS[x.kind];
    x.items.forEach((item, n) => {
      for (let k = 0; k < 4; k++) {
        const q = ask(x, item, random(n * 31 + k + 1)), what = `${x.id} ${JSON.stringify(q).slice(0, 200)}`;
        assert.deepEqual(JSON.parse(JSON.stringify(q)), q, `not plain JSON: ${what}`);
        assert.ok(q.ask, what);
        assert.ok(kind.fits(q, q.right) && kind.share(q, q.right) === 1, what);
        for (const o of [q.about, ...(q.options || [])]) if (o && pictureKey(o)) assert.ok(picture(o).includes("<"), what);
        if (!q.options) continue;
        // The tiles are alike on purpose: there only the right one must stand alone.
        const looks = q.options.map(o => JSON.stringify(o));
        if (x.id === "tile") assert.ok(looks.filter(o => o === looks[q.right]).length === 1 && new Set(looks).size === 2, what);
        else assert.equal(new Set(looks).size, looks.length, what);
        if (q.kind === "choice") for (let i = 0; i < q.options.length; i++) assert.equal(kind.share(q, i), i === q.right ? 1 : 0, what);
        if (Array.isArray(q.after)) assert.equal(q.after.length, q.options.length, what);
      }
    });
  }
});

test("answers that make no sense are refused", () => {
  const bad = [undefined, null, "", "1", -1, 1.5, NaN, Infinity, 99999999, {}, [], [0, 0], ["a", "b"], [NaN, 0], [91, 0], [0, 181], { length: 2 }];
  for (const x of READY) {
    const q = ask(x, x.items[0], random(3)), kind = KINDS[x.kind];
    for (const v of bad) if (!["many", "order", "map"].includes(x.kind) || !Array.isArray(v)) assert.ok(!kind.fits(q, v), `${x.id} takes ${JSON.stringify(v)}`);
    for (const v of [[0, 0], ["a", "b"], []]) if (x.kind !== "map") assert.ok(!kind.fits(q, v), x.id);
  }
  for (const v of bad) if (v !== undefined) assert.equal(KINDS.map.fits({}, v), Array.isArray(v) && v.length === 2 && v[0] === 0 && v[1] === 0);
});

test("part of a list or an order right is part of the points; picking everything earns nothing much", () => {
  const { many, order, number, map } = KINDS, four = { options: [0, 1, 2, 3], right: [0, 2] };
  assert.equal(many.share(four, [2]), .5);
  assert.equal(many.share(four, [2, 0]), 1);
  assert.equal(many.share(four, [0, 1, 2, 3]), 0);
  const line = { options: [0, 1, 2, 3], right: [3, 1, 0, 2] };
  assert.equal(order.share(line, [3, 1, 0, 2]), 1);
  assert.equal(order.share(line, [2, 0, 1, 3]), 0);
  assert.ok(order.share(line, [1, 3, 0, 2]) > .6);
  assert.equal(number.share({ right: 100, off: 50 }, 75), .5);
  assert.equal(number.share({ right: 100, off: 50 }, 500), 0);
  assert.ok(Math.abs(distance([38.72, -9.14], [40.42, -3.7]) - 503) < 5);
  assert.ok(Math.abs(distance([0, 179], [0, -179]) - 222) < 2);
  assert.equal(map.share({ right: [0, 0] }, [0, 0]), 1);
  assert.equal(map.share({ right: [0, 0] }, [0, 90]), 0);
  assert.ok(FAR_KM > 0);
});

test("right and fast beats right and slow, which beats wrong; near numbers count, the nearest more, whatever the time", () => {
  const q = { kind: "choice", options: [0, 1], right: 1 };
  const [fast, slow, wrong, none] = points(q, [{ v: 1, at: 0 }, { v: 1, at: 900 }, { v: 0, at: 0 }, null], 0, 1000);
  assert.deepEqual([fast.pts, slow.pts, wrong.pts, none], [1000, 550, 0, null]);
  const near = points({ kind: "number", right: 1900, off: 100 }, [{ v: 1910, at: 900 }, { v: 1950, at: 1 }, { v: 1200, at: 1 }], 0, 1000);
  assert.deepEqual(near.map(x => x.pts), [950, 250, 0]);
  assert.ok(near[0].best && !near[1].best);
  // Nobody near: nobody is the nearest.
  assert.ok(points({ kind: "number", right: 1900, off: 100 }, [{ v: 1, at: 1 }], 0, 1000).every(x => x.pts === 0 && !x.best));
  const steep = { ...q, steep: true };
  assert.ok(points(steep, [{ v: 1, at: 900 }], 0, 1000)[0].pts < points(q, [{ v: 1, at: 900 }], 0, 1000)[0].pts);
});

test("a question is asked, answered by all at once, shown and followed by the next", () => {
  let g = start(3, only("flag"));
  assert.equal(g.phase, "ready");
  assert.equal(g.q, null);
  assert.equal(tick(g, T0 + READY_MS - 1), null);
  g = tick(g, T0 + READY_MS);
  assert.equal(g.phase, "ask");
  const now = g.at + 1000;
  g = play(g, 0, { t: "answer", v: g.q.right }, now);
  assert.equal(play(g, 0, { t: "answer", v: wrongFor(g.q) }, now), null, "an answer stands");
  g = play(g, 2, { t: "answer", v: wrongFor(g.q) }, now + 1);
  assert.equal(g.phase, "ask");
  g = play(g, 1, { t: "answer", v: g.q.right }, now + 5000);
  assert.equal(g.phase, "reveal");
  assert.ok(g.scores[0] > g.scores[1] && g.scores[1] > 0 && g.scores[2] === 0);
  assert.deepEqual(g.hits, [1, 1, 0]);
  for (const i of [0, 1]) { g = play(g, i, { t: "next" }, now + 6000); assert.equal(g.n, 0); }
  assert.equal(play(g, 0, { t: "next" }, now + 6000), null);
  g = play(g, 2, { t: "next" }, now + 6000);
  assert.deepEqual([g.n, g.phase, g.q], [1, "ready", null]);
});

test("the clock alone closes a question, and a late, early or odd action does nothing", () => {
  let g = asked(2, only("capital"));
  const end = g.ends;
  assert.equal(play(g, 0, { t: "answer", v: 0 }, end), null, "too late");
  assert.equal(act(g, 0, { t: "answer", v: 0, turn: 1 }, T0 + 1), null, "another question");
  assert.equal(act(g, 0, { t: "answer", v: 0 }, T0 + 1), null);
  for (const a of [null, 1, "answer", { t: "next" }, { t: "start" }, { t: "constructor" }, { t: "toString" }, { t: ["answer"], v: 0 }, { t: "answer", v: 9 }]) assert.equal(act(g, 0, a && typeof a === "object" ? { turn: 0, ...a } : a, T0 + 1), null);
  for (const seat of [-1, 2, "x"]) assert.equal(play(g, seat, { t: "answer", v: 0 }, T0 + 1), null);
  const before = JSON.stringify(g);
  g = play(g, 0, { t: "answer", v: g.q.right }, T0 + 1);
  assert.equal(JSON.stringify(asked(2, only("capital"))), before, "the same game every time");
  g = tick(g, end);
  assert.equal(g.phase, "reveal");
  assert.equal(g.gains[1], null);
  g = tick(g, end + REVEAL_MS);
  assert.equal(g.n, 1);
});

test("while a question is open nobody is sent what is right, what others said or what comes next", () => {
  for (const x of READY) {
    let g = asked(3, only(x.id));
    g = play(g, 1, { t: "answer", v: KINDS[g.q.kind].guess(g.q, true, random(1)) }, T0 + 1);
    for (const seats of [[], [0], [1], [2]]) {
      const seen = redact(g, seats);
      for (const k of ["plan", "seed", "bots", "asked"]) assert.ok(!(k in seen), k);
      assert.deepEqual(Object.keys(seen.q).filter(k => !["type", "kind", "ask", "about", "options", "cols", "year", "steep", "unit"].includes(k)), [], x.id);
      assert.deepEqual(seen.answers[1], seats.includes(1) ? g.answers[1] : { in: true });
      assert.equal(seen.answers[0], null);
    }
    g = tick(g, g.ends);
    assert.deepEqual(redact(g, []).q, g.q);
    assert.ok(!("plan" in redact(g, [0])));
  }
  assert.equal(redact(start(2), [0]).q, null);
});

test("no question comes twice in a game, even in a long one of a single type", () => {
  const sets = [{}, ...READY.map(x => only(x.id))];
  for (const set of sets) for (const level of ["mixed", "hard"]) {
    let g = start(2, { questions: 30, level, ...set }), now = T0;
    while (!g.done) g = tick(g, now = g.ends);
    assert.equal(new Set(g.asked).size, g.asked.length);
    assert.equal(g.asked.length, g.total);
    assert.ok(g.total === 30 || g.total === typeById(g.plan[0][0]).items.length);
  }
});

test("games one after the other repeat few questions", () => {
  let now = T0, seen = [], again = 0, all = 0;
  for (let k = 0; k < 6; k++) {
    const set = Object.fromEntries(SETTINGS.map(s => [s.key, s.def])), p = plan(set, k + 1, now).map(([id, item]) => `${id} ${item}`);
    again += p.filter(x => seen.includes(x)).length; all += p.length;
    seen.push(...p);
    now += p.length * 15000;
  }
  assert.ok(again <= all * .1, `${again} of ${all}`);
});

test("the lobby's choices are kept: types, difficulty, length and time", () => {
  const g = start(2, { ...only("flag", "sums"), questions: 20, secs: 30, level: "easy" });
  assert.equal(g.total, 20);
  assert.deepEqual([...new Set(g.plan.map(p => p[0]))].sort(), ["flag", "sums"]);
  assert.ok(g.plan.every(([id, i]) => typeById(id).items[i].level === 1));
  g.plan.forEach((p, i) => assert.ok(!i || i % 2 === 0 || p[0] !== g.plan[i - 1][0], "they take turns"));
  const q = play(g, 0, { t: "start" }, T0);
  assert.equal(q.ends - q.at, 30000 * KINDS[q.q.kind].time);
  assert.equal(new Set(start(2, { ...only(), questions: 30 }).plan.map(p => p[0])).size, Math.min(30, READY.length), "none picked is all of them");
});

test("computers answer by themselves, better the higher their level, and a game of only computers ends", () => {
  const score = { easy: 0, normal: 0, hard: 0 }, levels = Object.keys(score);
  for (let k = 0; k < 8; k++) {
    let g = newGame(levels.map(level => ({ name: level, color: "#000", ai: { level } })), { questions: 30 }, T0 + k * 1e7), now = T0 + k * 1e7;
    for (let i = 0; !g.done; i++) { assert.ok(i < 200000); g = tick(g, now += 500) || g; }
    levels.forEach((l, i) => score[l] += g.scores[i]);
  }
  assert.ok(score.easy < score.normal && score.normal < score.hard, JSON.stringify(score));
  // With a person: the question closes once the person has answered, the computers' answers with it.
  let g = asked(3, only("flag"), 2);
  g = play(g, 0, { t: "answer", v: g.q.right }, T0 + 10);
  assert.equal(g.phase, "reveal");
  assert.ok(g.answers.every(Boolean));
});

test("someone leaving doesn't hold the others up, and the last one left wins", () => {
  let g = asked(3, only("flag"));
  g = play(g, 0, { t: "answer", v: g.q.right }, T0 + 1);
  g = play(g, 1, { t: "answer", v: g.q.right }, T0 + 1);
  g = removePlayer(g, 2, T0 + 2);
  assert.equal(g.phase, "reveal");
  g = removePlayer(g, 0, T0 + 3);
  assert.ok(g.done);
  assert.deepEqual(winners(g), [1]);
  assert.equal(removePlayer(g, 1, T0 + 4), g);
  assert.equal(ranking(g)[0], 1);
});

test("the most points win, then the most right answers, and equals share it", () => {
  const g = { ...start(3), scores: [900, 900, 100], hits: [1, 2, 5], done: true };
  assert.deepEqual(winners(g), [1]);
  assert.deepEqual(winners({ ...g, hits: [2, 2, 5] }), [0, 1]);
  assert.deepEqual(quiz.result(g).winners, [1]);
  assert.equal(quiz.result(g).lines.length, 3);
});

test("Roman numerals", () => {
  assert.deepEqual([4, 9, 14, 40, 90, 400, 1994, 2026].map(roman), ["IV", "IX", "XIV", "XL", "XC", "CD", "MCMXCIV", "MMXXVI"]);
});

// A text that changed on the way would lose its translation there: “these quotes”, not "these".
test("a question reaches another device just as it was made", () => {
  for (const x of TYPES) x.items.forEach((item, i) => {
    const q = JSON.parse(JSON.stringify(ask(x, item, random(i))));
    assert.deepEqual(tidy(structuredClone(q)), q, x.id);
  });
});
