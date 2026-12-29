import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, turnOf, removePlayer, payOptions, longest, handSize, CITIES, ROUTES, TICKETS, CARDS, POINTS, HAND, LONGEST } from "../src/games/ribatejo/rules.js";
import { ai, chooseTickets } from "../src/games/ribatejo/ai.js";
import { demo } from "../src/games/ribatejo/demo.js";
import { search } from "../src/ai/search.js";
import game from "../src/games/ribatejo/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const empty = () => Object.fromEntries(CARDS.map(c => [c, 0]));
// Everyone keeps their starting tickets, so play begins.
const started = (n, seed = 1) => {
  let g = newGame(players(n), {}, seed);
  for (let s = 0; s < n; s++) g = act(g, s, { t: "keep", ids: g.players[s].offer.slice(0, 2) });
  return g;
};
const route = (a, b) => ROUTES.findIndex(R => CITIES[R.a].id === a && CITIES[R.b].id === b || CITIES[R.a].id === b && CITIES[R.b].id === a);

test("the map is joined up, and every ticket's cities exist", () => {
  const up = CITIES.map((_, i) => i), find = x => up[x] === x ? x : (up[x] = find(up[x]));
  for (const R of ROUTES) { up[find(R.a)] = find(R.b); assert.ok(R.len >= 1 && R.len <= 6); }
  assert.ok(CITIES.every((_, i) => find(i) === find(0)), "one network");
  for (const t of TICKETS) assert.ok(CITIES[t.a] && CITIES[t.b] && t.value > 0);
  for (const R of ROUTES) if (R.twin >= 0) assert.equal(ROUTES[R.twin].twin, ROUTES.indexOf(R));
});

test("a new game: cards dealt, tickets offered to everyone at once, five cards face up", () => {
  const g = newGame(players(3), { trains: 30 }, 42);
  assert.deepEqual(g, newGame(players(3), { trains: 30 }, 42), "the same clock gives the same game");
  assert.ok(g.players.every(p => handSize(p) === HAND && p.offer.length === 3 && p.trains === 30));
  assert.equal(g.faceup.filter(Boolean).length, 5);
  assert.equal(g.phase, "setup");
  assert.equal(act(g, 1, { t: "keep", ids: g.players[1].offer.slice(0, 1) }), null, "keep at least two to start");
  let h = act(g, 2, { t: "keep", ids: g.players[2].offer.slice(0, 2) });
  assert.ok(h, "any seat chooses in setup, not only the first");
  assert.equal(act(h, 0, { t: "draw", i: -1 }), null, "no drawing before everyone has chosen");
  h = act(act(h, 0, { t: "keep", ids: g.players[0].offer }), 1, { t: "keep", ids: g.players[1].offer.slice(1) });
  assert.equal(h.phase, "play");
  assert.equal(turnOf(h), 0);
  assert.equal(h.players[0].tickets.length, 3);
});

test("drawing: two cards a turn, a face-up locomotive is the whole turn and never the second card", () => {
  let g = started(2);
  g.faceup = ["loco", "red", "blue", "green", "white"];
  g.deck.push("black");   // what refills the row
  const one = act(g, 0, { t: "draw", i: 1 });
  assert.equal(one.turn, 0);
  assert.equal(one.players[0].shown.red, 1, "a face-up card is seen by everyone");
  assert.equal(act(one, 0, { t: "draw", i: 0 }), null, "no face-up locomotive as the second card");
  assert.equal(act(one, 0, { t: "draw", i: -1 }).turn, 1);
  const loco = act(g, 0, { t: "draw", i: 0 });
  assert.equal(loco.turn, 1);
  assert.equal(loco.players[0].hand.loco, g.players[0].hand.loco + 1);
  assert.equal(act(g, 1, { t: "draw", i: -1 }), null, "not your turn");
});

test("claiming: pay in the route's colour, locomotives fill in, grey takes any one colour", () => {
  let g = started(2);
  const r = ROUTES.findIndex(R => R.color !== "grey" && R.len === 3 && R.twin < 0), R = ROUTES[r];
  g.players[0].hand = { ...empty(), [R.color]: 2, loco: 1 };
  assert.deepEqual(payOptions(g, 0, r), [R.color]);
  assert.equal(act(g, 0, { t: "claim", r, color: R.color === "red" ? "blue" : "red" }), null, "wrong colour");
  const h = act(g, 0, { t: "claim", r, color: R.color });
  assert.equal(h.routes[r], 0);
  assert.equal(h.players[0].points, POINTS[3]);
  assert.equal(h.players[0].trains, g.players[0].trains - 3);
  assert.equal(handSize(h.players[0]), 0);
  assert.equal(h.discard.length, g.discard.length + 3);
  assert.equal(act(h, 1, { t: "claim", r, color: R.color }), null, "taken");
  const grey = ROUTES.findIndex(R => R.color === "grey" && R.len === 2 && R.twin < 0);
  g.players[0].hand = { ...empty(), white: 1, black: 1 };
  assert.deepEqual(payOptions(g, 0, grey), [], "two colours don't make a grey route");
  g.players[0].hand = { ...empty(), white: 2 };
  assert.deepEqual(payOptions(g, 0, grey), ["white"]);
});

test("double routes: never both halves, and with two or three players only one", () => {
  const r = ROUTES.findIndex(R => R.twin >= 0), t = ROUTES[r].twin, len = ROUTES[r].len;
  for (const n of [2, 4]) {
    let g = started(n);
    for (const p of g.players) p.hand = { ...empty(), loco: 8 };
    g = act(g, 0, { t: "claim", r, color: "loco" });
    assert.equal(g.routes[r], 0);
    assert.equal(payOptions(g, 1, t).length > 0, n > 3, `${n} players`);
    assert.equal(len > 0, true);
  }
});

test("tickets: draw three, keep at least one, the rest go under the pile", () => {
  let g = started(2);
  const before = g.tdeck.length;
  g = act(g, 0, { t: "tickets" });
  const offer = g.players[0].offer;
  assert.equal(offer.length, 3);
  assert.equal(g.turn, 0);
  assert.equal(act(g, 0, { t: "draw", i: -1 }), null, "choose first");
  assert.equal(act(g, 0, { t: "keep", ids: [] }), null);
  g = act(g, 0, { t: "keep", ids: [offer[2]] });
  assert.equal(g.turn, 1);
  assert.equal(g.tdeck.length, before - 1);
  assert.deepEqual(g.tdeck.slice(-2), offer.slice(0, 2));
});

test("the end: a last turn each once someone is down to two carriages, then tickets and the longest line", () => {
  let g = started(2);
  const lis = CITIES.findIndex(c => c.id === "lisboa"), set = CITIES.findIndex(c => c.id === "setubal");
  const r = route("lisboa", "setubal");
  assert.ok(r >= 0);
  g.players[0].tickets = [TICKETS.length];   // a made-up ticket along that route
  TICKETS.push({ a: lis, b: set, value: 5 });
  try {
    g.players[0].trains = 2 + ROUTES[r].len;
    g.players[0].hand = { ...empty(), loco: ROUTES[r].len };
    g.players[1].tickets = [0];
    g = act(g, 0, { t: "claim", r, color: "loco" });
    assert.equal(g.final, 0);
    assert.ok(!g.done);
    g = act(g, 1, { t: "draw", i: -1 });
    g = act(g, 1, { t: "draw", i: -1 });
    assert.ok(!g.done, "player 0 still gets a last turn");
    g = act(g, 0, { t: "draw", i: -1 });
    g = act(g, 0, { t: "draw", i: -1 });
    assert.ok(g.done);
    assert.equal(longest(g, 0), ROUTES[r].len);
    assert.deepEqual(g.end[0].tickets, [{ t: TICKETS.length - 1, ok: true }]);
    assert.equal(g.end[0].total, POINTS[ROUTES[r].len] + 5 + LONGEST);
    assert.equal(g.end[1].total, -TICKETS[0].value);
    assert.deepEqual(g.winners, [0]);
    assert.deepEqual(game.result(g).winners, [0]);
  } finally { TICKETS.pop(); }
});

test("a player leaving: their cards are discarded, play goes on, and alone the last one wins", () => {
  let g = started(3);
  const cards = handSize(g.players[0]);
  g = removePlayer(g, 0);
  assert.equal(g.turn, 1);
  assert.equal(g.discard.length, cards);
  g = removePlayer(g, 2);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [1]);
  // In setup, someone leaving with an offer still lets the rest begin.
  let s = newGame(players(2), {}, 3);
  s = act(s, 0, { t: "keep", ids: s.players[0].offer.slice(0, 2) });
  s = removePlayer(newGame(players(3), {}, 3), 1);
  assert.equal(turnOf(s), 0);
});

test("a computer keeps tickets it can make and picks them while others choose", () => {
  const g = newGame(players(3), {}, 9);
  const keep = ai.respond(g, 2);
  assert.equal(keep.t, "keep");
  assert.ok(keep.ids.length >= 2 && keep.ids.every(t => g.players[2].offer.includes(t)));
  assert.ok(act(g, 2, keep));
  assert.equal(ai.respond(g, 0), null, "the seat on turn plays through the search");
  assert.deepEqual(chooseTickets(g, 2), keep.ids);
});

test("every move the search offers is one the rules take, and moves round-trip", () => {
  let seed = 5;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 6; round++) {
    let g = newGame(players(2 + round % 4), {}, round + 1);
    for (let step = 0; step < 400 && !g.done; step++) {
      const s = turnOf(g), p = ai.encode(g, s), ms = ai.moves(p);
      assert.ok(ms.length, `moves in ${g.phase}`);
      const m = rand() < .5 ? ms[Math.floor(rand() * ms.length)] : ms[0], a = ai.action(m, p);
      assert.equal(ai.moveOf(a, p), m);
      const n = act(g, s, a, 0);
      assert.ok(n, `rules refused ${JSON.stringify(a)}`);
      g = n;
    }
  }
});

test("searching plays legal games and beats random play", { timeout: 120000 }, () => {
  let won = 0;
  const games = 4;
  for (let k = 0; k < games; k++) {
    let seed = k + 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let g = newGame(players(2), { trains: 20 }, k * 101 + 1);
    const me = k % 2;
    for (let step = 0; step < 3000 && !g.done; step++) {
      const s = turnOf(g), p = ai.encode(g, s);
      const list = ai.moves(p);
      const m = s === me ? search(ai, p, { nodes: 400, maxDepth: 3 }).move : list[Math.floor(rand() * list.length)];
      const n = act(g, s, ai.action(m, p), 0);
      assert.ok(n, `seat ${s} refused ${ai.describe(m, p)}`);
      g = n;
    }
    assert.ok(g.done);
    if (g.winners.includes(me)) won++;
  }
  assert.ok(won >= games - 1, `won ${won} of ${games}`);
});

test("the computer lays the route its ticket needs once it holds the cards", () => {
  let g = newGame(players(2), {}, 3);
  for (const s of [0, 1]) g = act(g, s, { t: "keep", ids: g.players[s].offer.slice(0, 2) }, 0);
  const s = turnOf(g), P = g.players[s];
  // One ticket, one route short of done: give the cards for the missing route.
  const r = ROUTES.findIndex(R => R.color !== "grey" && R.len >= 2);
  const t = TICKETS.length;
  TICKETS.push({ a: ROUTES[r].a, b: ROUTES[r].b, value: 12 });
  try {
    P.tickets = [t];
    for (const c in P.hand) P.hand[c] = 0;
    P.hand[ROUTES[r].color] = ROUTES[r].len;
    const p = ai.encode(g, s), a = ai.action(search(ai, p, { nodes: 400, maxDepth: 3 }).move, p);
    assert.deepEqual(a, { t: "claim", r, color: ROUTES[r].color });
  } finally { TICKETS.pop(); }
});

test("the last round: somebody leaving before their last turn doesn't give another player two", () => {
  const last = () => { const g = started(3); return Object.assign(g, { turn: 1, final: 0, lastTurns: 3 }); };
  const turns = g => { const seen = []; while (!g.done) { seen.push(g.turn); g.drew = 1; g = act(g, g.turn, { t: "draw", i: -1 }); } return seen; };
  assert.deepEqual(turns(last()), [1, 2, 0]);
  assert.deepEqual(turns(removePlayer(last(), 2)), [1, 0]);
  assert.deepEqual(turns(removePlayer(Object.assign(last(), { turn: 2, lastTurns: 2 }), 1)), [2, 0], "theirs was already played");
});

test("double routes: with four players, whoever has one half can't have the other however many cards they hold", () => {
  const r = ROUTES.findIndex(R => R.twin >= 0), t = ROUTES[r].twin;
  let g = started(4);
  g.players[0].hand = { ...empty(), loco: 12 };
  g = act(g, 0, { t: "claim", r, color: "loco" });
  g.turn = 0;
  assert.ok(g.players[0].hand.loco >= ROUTES[t].len);
  assert.deepEqual(payOptions(g, 0, t), []);
  assert.equal(act(g, 0, { t: "claim", r: t, color: "loco" }), null);
});

test("the winner: level on points, the most tickets made, then the longest line, else shared", () => {
  // Two routes of two lengths apart from each other: `end` gives seat s the routes, tickets and points of its row.
  const len = n => ROUTES.map((R, i) => i).filter(i => ROUTES[i].len === n), [a, b] = len(2), [long] = len(3), first = TICKETS.length;
  TICKETS.push(...[[a, 10], [b, 5], [b, 5], [b, 10]].map(([r, value]) => ({ a: ROUTES[r].a, b: ROUTES[r].b, value })));
  const end = rows => {
    const g = Object.assign(started(rows.length), { final: 0, lastTurns: 1, drew: 1 });
    rows.forEach(([r, tickets, points, out = false], s) => { g.routes[r] = s; Object.assign(g.players[s], { tickets: tickets.map(k => first + k), points, out }); });
    return act(g, 0, { t: "draw", i: -1 });
  };
  const totals = g => g.end.map(e => e.total);
  try {
    let g = end([[a, [0], 7], [b, [1, 2], 7]]);
    assert.deepEqual([totals(g), g.winners], [[27, 27], [1]], "two tickets beat one");
    g = end([[a, [], 17], [long, [], 7]]);
    assert.deepEqual([totals(g), g.winners], [[17, 17], [1]], "the longer line");
    g = end([[a, [0], 7], [b, [3], 7]]);
    assert.deepEqual([totals(g), g.winners], [[27, 27], [0, 1]], "level on everything");
    // Whoever left has the longest line and the most points, and neither counts.
    g = end([[a, [], 7], [b, [], 6], [long, [], 90, true]]);
    assert.deepEqual([g.end.map(e => e.bonus), g.winners], [[10, 10, 0], [0]]);
  } finally { TICKETS.length = first; }
});

test("leaving while choosing tickets: they go back under the pile and the turn passes on", () => {
  const g = started(3), offered = act(g, 0, { t: "tickets" }), offer = offered.players[0].offer;
  const h = removePlayer(offered, 0);
  assert.equal(h.players[0].offer, null);
  assert.equal(h.tdeck.length, g.tdeck.length);
  assert.deepEqual(h.tdeck.slice(-3), offer);
  assert.equal(h.turn, 1);
  assert.ok(act(h, 1, { t: "draw", i: -1 }));
});
