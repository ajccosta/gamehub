// The quiz's facts, checked for slips a table can show: nothing twice, nothing that is right in two ways, no question
// that gives itself away. Where they come from is in src/games/quiz/SOURCES.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, CITIES, UNSURE, DISPUTED, country } from "../src/games/quiz/bank/countries.js";
import * as F from "../src/games/quiz/bank/facts.js";
import * as PT from "../src/games/quiz/bank/portugal.js";
import { FLAGS, ALIKE, lookAlike } from "../src/games/quiz/flags.js";
import { SHAPES } from "../src/games/quiz/bank/shapes.js";
import { TYPES, typeById, ask } from "../src/games/quiz/types.js";
import { KINDS } from "../src/games/quiz/kinds.js";
import { random } from "../src/games/quiz/chance.js";
import pt from "../src/games/quiz/lang/pt-PT.js";

const word = m => typeof m === "string" ? m : m.k;
const unique = (list, what) => assert.deepEqual(list.filter((x, i) => list.indexOf(x) !== i), [], `${what} twice`);
// Every question of a type, a few ways each.
const every = (id, see, times = 6) => typeById(id).items.forEach((item, n) => { for (let k = 0; k < times; k++) see(ask(typeById(id), item, random(n * 97 + k + 1)), item); });
const idOf = name => COUNTRIES.find(c => c.name.k === word(name)).id;

test("the country table is whole: no country, capital or place twice, all values in range", () => {
  assert.ok(COUNTRIES.length > 180);
  for (const f of [c => c.id, c => c.name.k]) unique(COUNTRIES.map(f), "country");
  unique(COUNTRIES.filter(c => c.capital).map(c => c.capital.k), "capital");
  for (const c of COUNTRIES) {
    assert.match(c.id, /^[a-z]{2}$/);
    assert.ok(["eu", "as", "af", "na", "sa", "oc"].includes(c.continent) && [1, 2, 3].includes(c.level), c.id);
    assert.ok(c.area > 0 && c.area < 17200 && c.people > 0 && c.people < 1500, c.id);
    assert.ok(Math.abs(c.lat) < 66 && Math.abs(c.lon) <= 180, c.id);
  }
  for (const id of [...DISPUTED, ...UNSURE.flatMap(p => p.split(" "))]) assert.ok(country(id), id);
  assert.ok(CITIES.length > 5);
});

test("neighbours are neighbours both ways", () => {
  for (const c of COUNTRIES) {
    unique(c.near, `${c.id}'s neighbour`);
    for (const o of c.near) { assert.ok(country(o), `${c.id}: ${o}`); assert.ok(country(o).near.includes(c.id), `${c.id} – ${o} one way only`); assert.notEqual(o, c.id); }
  }
});

test("every flag is a country's, small, flat and drawn like no other", () => {
  assert.ok(Object.keys(FLAGS).length >= 150);
  const drawn = Object.keys(FLAGS);
  drawn.forEach((a, i) => drawn.slice(i + 1).forEach(b => assert.ok(FLAGS[a] !== FLAGS[b] || lookAlike(a, b), `${a} and ${b} are the same`)));
  for (const [id, svg] of Object.entries(FLAGS)) {
    assert.ok(country(id), id);
    assert.ok(svg.length < 8000 && !/gradient|<image|href|script|filter/i.test(svg), id);
  }
  for (const id of ALIKE.flat()) assert.ok(FLAGS[id] || country(id), id);
  for (const [a, b] of ["td ro", "id mc", "mc pl", "ie ci", "nl lu", "au nz", "no is"].map(p => p.split(" "))) assert.ok(lookAlike(a, b) && lookAlike(b, a), `${a} ${b}`);
});

test("flags that look alike are never offered together", () => {
  const apart = ids => ids.forEach((a, i) => ids.slice(i + 1).forEach(b => assert.ok(!lookAlike(a, b), `${a} with ${b}`)));
  for (const id of ["flag", "peek"]) every(id, q => apart(q.options.map(o => idOf(o.text))), 20);
  every("whichflag", q => { apart(q.options.map(o => o.flag)); assert.equal(q.options[q.right].flag, idOf(q.about.text)); }, 20);
});

test("shapes belong to countries and are small", () => {
  assert.ok(Object.keys(SHAPES).length > 100);
  for (const [id, s] of Object.entries(SHAPES)) { assert.ok(country(id) && !DISPUTED.includes(id), id); assert.ok(s.d.length < 4000 && s.w > 0 && s.h > 0, id); }
});

test("a capital's name doesn't say its country, and wrong capitals are another country's", () => {
  every("capital", q => {
    const c = country(idOf(q.about.text));
    assert.equal(word(q.options[q.right].text), c.capital.k);
    assert.ok(!c.capital.k.includes(c.name.k) && !c.name.k.includes(c.capital.k), c.id);
  });
});

test("the neighbours asked for are all there are among the choices, and none is unsure", () => {
  const unsure = new Set(UNSURE.flatMap(p => { const [a, b] = p.split(" "); return [a + b, b + a]; }));
  every("border", q => {
    const c = country(idOf(q.about.text));
    q.options.forEach((o, i) => { const id = idOf(o.text); assert.equal(c.near.includes(id), q.right.includes(i), `${c.id} ${id}`); assert.ok(!unsure.has(c.id + id) && id !== c.id, `${c.id} ${id}`); });
  });
});

test("sizes that are compared are far enough apart to stay in that order for years", () => {
  for (const [id, by] of [["bigger", "area"], ["people", "people"], ["sizes", "area"]]) every(id, q => {
    const v = q.options.map(o => country(idOf(o.text))[by]), up = v.slice().sort((a, b) => a - b);
    up.forEach((x, i) => assert.ok(!i || x / up[i - 1] >= 1.3, `${id}: ${up}`));
    if (q.kind === "order") assert.deepEqual(q.right.map(i => v[i]), up); else assert.equal(v[q.right], up.at(-1));
  });
});

test("no fact is there twice", () => {
  for (const k of ["LANDMARKS", "FOOD", "ELEMENTS", "PLANETS", "PLANET_FACTS", "ANIMALS", "EVENTS", "WORKS", "NUMBERS", "STATEMENTS", "TEAMS", "SPORT_WORDS", "WORDS", "TRIVIA"]) unique(F[k].map(r => JSON.stringify(["PLANET_FACTS", "WORKS", "WORDS"].includes(k) ? r.slice(0, 2) : r[0])), k);
  unique(F.ELEMENTS.map(r => word(r[1])), "element");
});

test("chemical elements have their own symbol, and events a year that has been", () => {
  for (const [sign] of F.ELEMENTS) assert.match(word(sign), /^[A-Z][a-z]?$/);
  for (const r of F.EVENTS) assert.ok(Number.isInteger(r[1]) && r[1] > 0 && r[1] < 2027, JSON.stringify(r));
});

test("events put in order have different years", () => {
  every("timeline", q => { const y = q.right.map(i => F.EVENTS.find(e => word(e[0]) === word(q.options[i].text))[1]); assert.ok(y.every((x, i) => !i || x > y[i - 1]), `${y}`); });
});

test("there are about as many true statements as false ones", () => {
  for (const id of ["true", "pt-true"]) {
    const right = typeById(id).items.map(i => ask(typeById(id), i, random(1)).right), n = right.filter(x => x === 0).length;
    assert.ok(Math.abs(n / right.length - .5) < .12, `${id}: ${n} of ${right.length}`);
  }
});

test("the questions with three wrong answers have three, all different, and a level; none is asked twice", () => {
  const rows = [...F.TRIVIA, ...Object.values(PT.PT_TRIVIA).flat(), ...PT.PT_SAYINGS];
  unique(rows.map(r => word(r[0])), "question");
  for (const r of rows) {
    assert.equal(r[2].length, 3, word(r[0]));
    unique([r[1], ...r[2]].map(word), word(r[0]));
    assert.ok([1, 2, 3].includes(r.at(-1)), word(r[0]));
  }
});

test("the Portuguese numbers and years are in range, and there are plenty of questions about Portugal", () => {
  for (const [q, n, off, level] of PT.PT_NUMBERS) assert.ok(n >= 0 && off > 0 && [1, 2, 3].includes(level), word(q));
  for (const [e, y, level] of PT.PT_EVENTS) assert.ok(Number.isInteger(y) && y > 0 && y < 2027 && [1, 2, 3].includes(level), word(e));
  // Answers may be plain names, but whatever is a sentence has to be translatable.
  const sentences = [...Object.values(PT.PT_TRIVIA).flat().flatMap(r => [r[0], r[3]]), ...PT.PT_SAYINGS.flatMap(r => [r[1], ...r[2]]),
    ...["PT_STATEMENTS", "PT_NUMBERS", "PT_EVENTS"].flatMap(k => PT[k].map(r => r[0]))];
  assert.deepEqual(sentences.filter(x => typeof x === "string" && x), [], "not through msg()");
  for (const k of ["PT_STATEMENTS", "PT_NUMBERS", "PT_EVENTS"]) unique(PT[k].map(r => word(r[0])), k);
  assert.ok(TYPES.filter(x => x.subject === "portugal").reduce((n, x) => n + x.items.length, 0) >= 400);
});

test("sums and sequences work out", () => {
  every("sums", q => { const s = q.about.text.replace(/−/g, "-").replace(/×/g, "*").replace(/÷/g, "/"); assert.match(s, /^[-\d\s+*/()]+$/); assert.equal(Function(`return ${s}`)(), q.right, s); });
  every("next", q => { assert.ok(Number.isInteger(q.right) && q.right >= 0 && KINDS.exact.fits(q, q.right), q.about.text); });
  every("count", q => { const what = q.ask.k.match(/circle|square|triangle|star/)[0]; assert.equal(String(q.about.figures.filter(f => f[0] === what).length), q.options[q.right].text); });
});

test("no two choices of a question read the same in Portuguese", () => {
  const say = o => (o.text ? pt[word(o.text)] ?? word(o.text) : "") + JSON.stringify({ ...o, text: 0 });
  for (const id of ["flag", "capital", "capitalof", "landmark", "language", "element", "animal", "who", "food", "sport", "mix", "odd", "planet", "timeline", "pt-sayings", ...Object.keys(PT.PT_TRIVIA).map(k => `pt-${k}`)]) every(id, q => unique(q.options.map(say), id));
});
