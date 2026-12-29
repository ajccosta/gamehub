import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, legal, cubesAt, cubesIn, ROLES, CUBES, N, EPIDEMIC, LEVELS, HAND, MAX_OUTBREAKS } from "../src/games/pandemonio/rules.js";
import { CITIES, NB, START } from "../src/games/pandemonio/map.js";
import { ai } from "../src/games/pandemonio/ai.js";
import { search } from "../src/ai/search.js";
import game from "../src/games/pandemonio/index.js";
import { scope } from "../src/i18n.js";

const { tr } = scope("pandemonio");

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const city = name => CITIES.findIndex(c => c[0] === name);
const role = id => ROLES.findIndex(r => r.id === id);
// A game with no cubes on the board, these roles, and a player deck of plain cards on top.
function blank(roles, extra = {}) {
  const g = newGame(players(roles.length), {}, 7);
  g.roles = roles.map(role);
  g.cubes.fill(0); g.supply.fill(CUBES);
  g.pdeck = [...Array(20).keys()].map(i => i + 10);
  g.hands = roles.map(() => []);
  return Object.assign(g, extra);
}
const run = (g, ...acts) => acts.reduce((s, a) => { const n = act(s, s.turn, a, 0); assert.ok(n, `refused ${JSON.stringify(a)}`); return n; }, g);
const set = (g, c, d, k) => { g.cubes[c * 4 + d] = k; g.supply[d] -= k; };

test("the setup: roles apart, everyone in Madrid with a station, twelve cubes (fewer by the warden), the epidemics in the deck", () => {
  for (let n = 1; n <= 4; n++) for (const level of LEVELS) {
    const g = newGame(players(n), { level: level.id }, 1234 + n);
    assert.equal(new Set(g.roles).size, n);
    assert.deepEqual(g.at, Array(n).fill(START));
    assert.deepEqual(g.stations, [START]);
    // The warden, in Madrid from the start, keeps cubes off it and its neighbours.
    const cubes = g.cubes.reduce((a, b) => a + b, 0);
    if (g.roles.includes(role("warden"))) assert.ok(cubes <= 12); else assert.equal(cubes, 12);
    assert.equal(g.pdeck.filter(c => c === EPIDEMIC).length, level.epidemics);
    const cards = g.hands.flat().concat(g.pdeck.filter(c => c !== EPIDEMIC));
    assert.equal(new Set(cards).size, N);
    assert.equal(cards.length, N);
  }
  assert.deepEqual(newGame(players(3), {}, 99), newGame(players(3), {}, 99));
  assert.notDeepEqual(newGame(players(3), {}, 99).pdeck, newGame(players(3), {}, 100).pdeck);
});

test("every city has at least two roads, and the map is one piece", () => {
  for (let c = 0; c < N; c++) assert.ok(NB[c].length >= 2, CITIES[c][0]);
  const seen = new Set([0]), q = [0];
  while (q.length) for (const n of NB[q.shift()]) if (!seen.has(n)) { seen.add(n); q.push(n); }
  assert.equal(seen.size, N);
});

test("moving: drive along roads, fly by spending cards, shuttle between stations; only on your turn", () => {
  let g = blank(["warden", "virologist"]);
  g.hands[0] = [city("Sevilla"), START];
  assert.equal(act(g, 1, { t: "drive", to: city("Toledo") }, 0), null);
  assert.equal(act(g, 0, { t: "drive", to: city("Sevilla") }, 0), null);
  g = run(g, { t: "drive", to: city("Toledo") }, { t: "direct", to: city("Sevilla") });
  assert.equal(g.at[0], city("Sevilla"));
  assert.deepEqual(g.hands[0], [START]);
  assert.ok(g.pdis.includes(city("Sevilla")));
  g = blank(["warden", "virologist"], { stations: [START, city("Faro")] });
  g.hands[0] = [START];
  g = run(g, { t: "shuttle", to: city("Faro") });
  assert.equal(g.at[0], city("Faro"));
  g = blank(["warden", "virologist"]);
  g.hands[0] = [START];
  g = run(g, { t: "charter", to: city("A Coruña") });
  assert.equal(g.at[0], city("A Coruña"));
  assert.deepEqual(g.hands[0], []);
});

test("treating takes one cube off, the medic takes them all, a cure makes it all for anyone", () => {
  let g = blank(["warden", "medic"]);
  set(g, START, 3, 3);
  g = run(g, { t: "treat", d: 3 });
  assert.equal(cubesAt(g, START, 3), 2);
  g = blank(["medic", "warden"]);
  set(g, START, 3, 3);
  g = run(g, { t: "treat", d: 3 });
  assert.equal(cubesAt(g, START, 3), 0);
  assert.equal(g.supply[3], CUBES);
  g = blank(["warden", "medic"], { cured: [0, 0, 0, 1] });
  set(g, START, 3, 2); set(g, city("Lisboa"), 3, 1);
  g = run(g, { t: "treat", d: 3 });
  assert.equal(cubesAt(g, START, 3), 0);
  assert.equal(g.cured[3], 1, "cubes still out elsewhere");
  g = blank(["warden", "medic"], { cured: [0, 0, 0, 1] });
  set(g, START, 3, 2);
  g = run(g, { t: "treat", d: 3 });
  assert.equal(g.cured[3], 2, "the last cube off: eradicated");
});

test("a cure takes four cards of a colour at a station (three for the virologist); four cures win", () => {
  const purple = CITIES.map((c, i) => [c[3], i]).filter(([d]) => d === 3).map(([, i]) => i);
  let g = blank(["warden", "medic"]);
  g.hands[0] = purple.slice(0, 3);
  assert.ok(!legal(g).some(a => a.t === "cure"));
  g.hands[0] = purple.slice(0, 4);
  g = run(g, { t: "cure", d: 3 });
  assert.equal(g.cured[3], 2, "no purple cubes out: eradicated at once");
  assert.deepEqual(g.hands[0], []);
  g = blank(["virologist", "medic"], { cured: [1, 1, 1, 0] });
  set(g, city("Bilbao"), 3, 1);
  g.hands[0] = purple.slice(0, 3);
  g = run(g, { t: "cure", d: 3 });
  assert.ok(g.done && g.won);
  assert.deepEqual(game.result(g).winners, [0, 1]);
  assert.equal(game.result(g).title, "Everyone wins!");
});

test("sharing: give or take the card of the city you're both in; the archivist any card", () => {
  let g = blank(["warden", "medic"]);
  g.hands[0] = [START, city("Faro")];
  assert.deepEqual(legal(g).filter(a => a.t === "give").map(a => a.card), [START]);
  g = run(g, { t: "give", card: START, to: 1 });
  assert.deepEqual(g.hands[1], [START]);
  g = blank(["archivist", "medic"]);
  g.hands[0] = [START, city("Faro")];
  g.hands[1] = [city("Porto")];
  g = run(g, { t: "give", card: city("Faro"), to: 1 });
  assert.equal(act(g, 0, { t: "take", card: city("Porto"), from: 1 }, 0), null, "only the archivist's cards can be taken freely");
});

test("the turn ends after four actions: two cards drawn, cities infected, the next player up", () => {
  let g = blank(["warden", "medic"]);
  g.at[0] = city("Faro");
  g.ideck = [city("Porto"), city("Lugo")];
  g = run(g, { t: "pass" });
  assert.equal(g.turn, 1);
  assert.equal(g.actions, 4);
  assert.equal(g.hands[0].length, 2);
  assert.equal(cubesAt(g, city("Porto"), 0), 1);
  assert.equal(cubesAt(g, city("Lugo"), 0), 1);
});

test("a fourth cube breaks out into every neighbour, each city once a chain", () => {
  let g = blank(["medic", "virologist"]);
  g.at = [city("Faro"), city("Faro")];
  const lugo = city("Lugo"), coruna = city("A Coruña");
  set(g, lugo, 0, 3); set(g, coruna, 0, 3);
  g.ideck = [city("Murcia"), lugo];
  g = run(g, { t: "pass" });
  assert.equal(g.outbreaks, 2, "Lugo breaks into A Coruña, which breaks out too");
  for (const n of NB[lugo]) assert.ok(cubesAt(g, n, 0) >= 1, CITIES[n][0]);
  assert.equal(cubesAt(g, lugo, 0), 3);
  assert.equal(cubesAt(g, coruna, 0), 3);
});

test("the warden keeps cubes off their city and its neighbours", () => {
  let g = blank(["warden", "medic"]);
  g.at[1] = city("Faro");
  g.ideck = [city("Toledo"), START];
  g = run(g, { t: "pass" });
  assert.equal(cubesIn(g, START), 0);
  assert.equal(cubesIn(g, city("Toledo")), 0);
});

test("an epidemic raises the rate and puts three cubes on the bottom city", () => {
  let g = blank(["medic", "warden"]);
  g.at[1] = city("Faro");
  g.pdeck = [5, EPIDEMIC];
  g.ideck = [city("Murcia"), city("Porto"), city("Lugo")];
  g = run(g, { t: "pass" });
  assert.equal(g.rate, 1);
  assert.ok(cubesAt(g, city("Murcia"), 1) >= 3);
  assert.equal(g.pdeck.length, 0);
});

test("over the hand limit, that player discards (off turn too) before the infections", () => {
  let g = blank(["medic", "warden"]);
  g.at[1] = city("Faro");
  g.hands[0] = [1, 2, 3, 4, 5, 6];
  g = run(g, { t: "pass" });
  assert.equal(g.phase, "discard");
  assert.equal(game.turnOf(g), 0);
  assert.equal(g.turn, 0, "the turn waits for the discard");
  g = act(g, 0, { t: "discard", card: 1 }, 0);
  assert.equal(g.hands[0].length, HAND);
  assert.equal(g.turn, 1);
});

test("losing: the player deck running out, too many outbreaks, a colour's cubes running out", () => {
  let g = blank(["medic", "warden"]);
  g.pdeck = [3];
  g = run(g, { t: "pass" });
  assert.ok(g.done && !g.won);
  assert.deepEqual(game.result(g).winners, []);
  g = blank(["medic", "warden"], { outbreaks: MAX_OUTBREAKS - 1 });
  g.at = [city("Faro"), city("Faro")];
  set(g, city("Lugo"), 0, 3);
  g.ideck = [city("Murcia"), city("Lugo")];
  g = run(g, { t: "pass" });
  assert.ok(g.done && !g.won && /outbreaks/.test(tr(g.why)));
  g = blank(["medic", "warden"]);
  g.at = [city("Faro"), city("Faro")];
  g.supply[0] = 1;
  g.ideck = [city("Porto"), city("Lugo")];
  g = run(g, { t: "pass" });
  assert.ok(g.done && !g.won && /blue/.test(tr(g.why)));
});

test("a player leaving: their turn passes on, their cards go; the last one leaving ends it", () => {
  let g = blank(["medic", "warden", "virologist"]);
  g.hands[0] = [1, 2];
  g = game.removePlayer(g, 0);
  assert.equal(g.turn, 1);
  assert.deepEqual(g.hands[0], []);
  assert.ok(!game.result(g));
  g = game.removePlayer(game.removePlayer(g, 1), 2);
  assert.ok(g.done && !g.won);
});

test("the computer: every legal action packs to a move and back, and the search picks a legal one", () => {
  const g = newGame(players(3), { level: "normal" }, 31);
  g.hands[0].push(START);
  for (const a of legal(g)) assert.deepEqual(ai.action(ai.moveOf(a, g)), a);
  assert.ok(ai.coop);
  const r = search(ai, ai.encode(g), budget(1000));
  assert.ok(legal(g).some(a => JSON.stringify(a) === JSON.stringify(ai.action(r.move))));
  const pos = ai.play(ai.encode(g), ai.moves(ai.encode(g)).find(m => ai.action(m).t === "pass"));
  assert.equal(pos.phase, "draw");
  const kids = ai.chance(pos);
  assert.ok(Math.abs(kids.reduce((s, [p]) => s + p, 0) - 1) < 1e-9);
  for (const [, s] of kids) assert.equal(s.turn === 1 || s.phase === "discard" || s.done, true);
});

test("the engineer builds without a card, and flies from a station anywhere for one card, once a turn", () => {
  const faro = city("Faro"), porto = city("Porto");
  let g = blank(["engineer", "medic"]);
  g.hands[0] = [city("Lugo"), city("Murcia")];
  g.stations = [START, porto];
  g = run(g, { t: "fly", to: porto });
  assert.deepEqual([g.at[0], g.hands[0].length, g.actions], [porto, 1, 3]);
  assert.equal(act(g, 0, { t: "fly", to: faro }, 0), null, "once a turn");
  g.at[0] = faro;
  const b = run(g, { t: "build" });
  assert.ok(b.stations.includes(faro)); assert.equal(b.hands[0].length, 1);
  assert.equal(act({ ...g, flew: false }, 0, { t: "fly", to: porto }, 0), null, "only from a station");
  const other = blank(["warden", "medic"]); other.at[0] = faro;
  assert.equal(act(other, 0, { t: "build" }, 0), null, "anyone else needs the city's card");
});

test("the coordinator moves any pawn to a city where another one is", () => {
  const faro = city("Faro"), porto = city("Porto");
  const g = blank(["coordinator", "medic", "warden"]); g.at = [START, faro, porto];
  const s = run(g, { t: "dispatch", who: 1, to: porto });
  assert.deepEqual([s.at, s.actions, s.turn], [[START, porto, porto], 3, 0]);
  assert.deepEqual(run(g, { t: "dispatch", who: 0, to: faro }).at, [faro, faro, porto]);
  assert.equal(act(g, 0, { t: "dispatch", who: 1, to: city("Lugo") }, 0), null, "nobody there");
  assert.equal(act({ ...g, roles: [role("archivist"), ...g.roles.slice(1)] }, 0, { t: "dispatch", who: 1, to: porto }, 0), null, "nobody else can");
});

test("once cured, a disease goes wherever the medic does; eradicated, it never comes back", () => {
  const toledo = city("Toledo"), porto = city("Porto"), lugo = city("Lugo");
  const visit = (who, cured) => { const g = blank([who, "archivist"], { cured: [0, 0, 0, cured] }); set(g, toledo, 3, 3); set(g, porto, 3, 1); return run(g, { t: "drive", to: toledo }); };
  const s = visit("medic", 1);
  assert.deepEqual([cubesAt(s, toledo, 3), cubesAt(s, porto, 3), s.actions], [0, 1, 3]);
  assert.equal(cubesAt(visit("medic", 0), toledo, 3), 3, "not before the cure");
  assert.equal(cubesAt(visit("archivist", 1), toledo, 3), 3, "nor for anyone else");
  for (const [cured, k] of [[1, 1], [2, 0]]) {
    const g = blank(["archivist", "coordinator"], { cured: [cured, 0, 0, 0] }); g.ideck = [porto, lugo];
    const t = run(g, { t: "pass" });
    assert.deepEqual([cubesAt(t, porto, 0), cubesAt(t, lugo, 0)], [k, k]);
  }
});

test("an eighth card given to someone else: they discard, then the turn goes on; leaving does as well", () => {
  const g = blank(["warden", "medic"]);
  g.hands = [[START], CITIES.map((_, i) => i).filter(i => i !== START).slice(0, HAND)];
  const full = run(g, { t: "give", card: START, to: 1 });
  assert.deepEqual([full.phase, game.turnOf(full), full.turn], ["discard", 1, 0]);
  assert.equal(act(full, 0, { t: "pass" }, 0), null, "it waits");
  const s = act(full, 1, { t: "discard", card: START }, 0);
  assert.deepEqual([s.phase, game.turnOf(s), s.actions, s.hands[1].length], ["act", 0, 3, HAND]);
  const left = game.removePlayer(full, 1, 0);
  assert.deepEqual([left.phase, game.turnOf(left), left.actions, left.done], ["act", 0, 3, false]);
});
