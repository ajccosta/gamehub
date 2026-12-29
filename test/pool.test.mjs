import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, canPlace, tableOf, snookerValue, clock, tick, tray, showMs, removePlayer, mustCall, sideOf } from "../src/games/pool/rules.js";
import { ai, shots } from "../src/games/pool/ai.js";
import { dealTeams, emptyTeam } from "../src/teams.js";
import { search } from "../src/ai/search.js";
import pool from "../src/games/pool/index.js";
import { scope } from "../src/i18n.js";
import { readSettings } from "../src/settings.js";

const { tr } = scope("pool");

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game of `variant` after the break, seat 0 to shoot, with these balls ([id, x, y]).
function at(variant, balls, extra = {}) {
  const g = newGame(players(2), { variant }, 1);
  Object.assign(g, { turn: 0, shots: 1, inHand: null, balls: balls.map(([id, x, y]) => ({ id, x, y })) }, extra);
  return g;
}
const shot = (dx, dy, power = .45, spin = 0) => ({ t: "shot", dx, dy, power, spin });
const ids = g => g.balls.map(b => b.id).sort((a, b) => a - b);

test("every variant racks its balls apart, the white in hand behind the line", () => {
  for (const [variant, n] of [["eight", 16], ["nine", 10], ["snooker", 22]]) {
    const g = newGame(players(2), { variant }, 42), t = tableOf(g), R = t.R;
    assert.equal(g.balls.length, n);
    assert.ok(g.inHand);
    for (const a of g.balls) for (const b of g.balls) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * R, `${a.id} and ${b.id} overlap`);
    assert.ok(canPlace(g, g.balls[0].x, g.balls[0].y));
  }
  const nine = newGame(players(2), { variant: "nine" }, 3), apex = nine.balls.slice(1).reduce((a, b) => a.x < b.x ? a : b);
  assert.equal(apex.id, 1);
  const eight = newGame(players(2), { variant: "eight" }, 3).balls.slice(1).sort((a, b) => Math.round(a.x) - Math.round(b.x) || a.y - b.y);
  assert.equal(eight[4].id, 8, "the 8 in the middle of the rack");
});

test("no two racks break alike, nor the top half of one like its bottom half", () => {
  const broken = now => { const g = newGame(players(2), { variant: "eight" }, now), cue = g.balls[0]; return act(g, g.turn, { ...shot(1, 0, 1), at: { x: cue.x, y: cue.y } }, 0); };
  const at = s => s.balls.filter(b => b.id).map(b => b.x.toFixed(1) + "," + b.y.toFixed(1)).sort().join(" ");
  const a = broken(7), W = tableOf(a).W;
  assert.notEqual(at(a), at(broken(8)));
  assert.notEqual(at(a), at({ balls: a.balls.map(b => ({ ...b, y: W - b.y })) }));
});

test("a shot plays out the same every time", () => {
  const g = newGame(players(2), { variant: "eight" }, 7), cue = g.balls[0];
  const a = { ...shot(1, 0.013, 1), at: { x: cue.x, y: cue.y } };
  assert.deepEqual(act(g, g.turn, a, 0), act(g, g.turn, a, 0));
});

test("a straight pot keeps the turn; a miss passes it", () => {
  const t = tableOf(at("nine", [])), g = at("nine", [[0, t.L - 80, t.W - 80], [1, t.L - 30, t.W - 30], [9, 60, 30]]);
  const s = act(g, 0, shot(1, 1), 0);
  assert.deepEqual(ids(s), [0, 9]);
  assert.equal(s.turn, 0);
  assert.equal(s.inHand, null);
  assert.match(tr(s.last.text), /Potted the 1/);
  const miss = act(g, 0, shot(1, 0.9, .3), 0);
  assert.equal(miss.turn, 1);
});

test("the white in a pocket is a foul: ball in hand for the other player", () => {
  const t = tableOf(at("eight", [])), g = at("eight", [[0, t.L - 40, t.W - 40], [3, 60, 60]]);
  const s = act(g, 0, shot(1, 1, .4), 0);
  assert.equal(s.turn, 1);
  assert.equal(s.inHand, "table");
  assert.ok(!s.balls.some(b => b.id === 0));
  assert.match(tr(s.last.text), /Foul/);
  assert.equal(act(s, 1, shot(1, 0), 0), null, "the white has to be put down first");
  assert.equal(act(s, 1, { ...shot(1, 0), at: { x: 60, y: 60 } }, 0), null, "not on another ball");
  assert.ok(act(s, 1, { ...shot(1, 0), at: { x: 30, y: 60 } }, 0));
  assert.equal(act(s, 0, { ...shot(1, 0), at: { x: 30, y: 60 } }, 0), null, "not out of turn");
});

test("8-ball: the 8 before your group is a loss, after it a win", () => {
  const t = tableOf(at("eight", [])), balls = [[0, t.L - 80, t.W - 80], [8, t.L - 30, t.W - 30], [10, 40, 40]];
  const early = act(at("eight", [...balls, [2, 40, 90]], { groups: ["solids", "stripes"] }), 0, shot(1, 1), 0);
  assert.ok(early.done);
  assert.equal(early.winner, 1);
  const cleared = act(at("eight", balls, { groups: ["solids", "stripes"] }), 0, shot(1, 1), 0);
  assert.ok(cleared.done);
  assert.equal(cleared.winner, 0);
  assert.equal(pool.result(cleared).winners[0], 0);
});

test("8-ball: the first ball potted after the break picks the groups", () => {
  const t = tableOf(at("eight", [])), g = at("eight", [[0, t.L - 80, t.W - 80], [12, t.L - 30, t.W - 30], [2, 40, 40], [8, 100, 60]]);
  const s = act(g, 0, shot(1, 1), 0);
  assert.deepEqual(s.groups, ["stripes", "solids"]);
  assert.equal(s.turn, 0);
});

test("9-ball: hitting another ball before the lowest is a foul, and a fouled 9 comes back", () => {
  const t = tableOf(at("nine", [])), g = at("nine", [[0, t.L - 80, t.W - 80], [9, t.L - 30, t.W - 30], [1, 40, 40]]);
  const s = act(g, 0, shot(1, 1), 0);
  assert.ok(!s.done);
  assert.equal(s.turn, 1);
  assert.equal(s.inHand, "table");
  assert.ok(s.balls.some(b => b.id === 9), "the 9 is spotted again");
});

test("snooker: a red then a colour score, the colour goes back on its spot", () => {
  const t = tableOf(at("snooker", [])), red = [[0, t.L - 80, t.W - 80], [1, t.L - 30, t.W - 30], [2, 60, 40], [21, t.L - 32.4, t.W / 2]];
  let s = act(at("snooker", red), 0, shot(1, 1), 0);
  assert.equal(s.scores[0], 1);
  assert.equal(s.on, "colour");
  assert.equal(s.turn, 0);
  // Now the black, straight into the other corner.
  s.balls = [{ id: 0, x: t.L - 80, y: 80 }, { id: 21, x: t.L - 30, y: 30 }, { id: 2, x: 60, y: 40 }];
  const b = act(s, 0, shot(1, -1), 0);
  assert.equal(b.scores[0], 1 + snookerValue(21));
  assert.equal(b.on, "red");
  assert.ok(b.balls.some(x => x.id === 21 && Math.abs(x.x - (t.L - 32.4)) < 1e-9), "black back on its spot");
});

test("snooker: hitting a colour when on a red gives away its value, at least 4", () => {
  const t = tableOf(at("snooker", [])), g = at("snooker", [[0, t.L - 80, t.W - 80], [21, t.L - 50, t.W - 50], [2, 60, 40]]);
  const s = act(g, 0, shot(1, 1, .3), 0);
  assert.equal(s.scores[1], 7);
  assert.equal(s.turn, 1);
  const y = act(at("snooker", [[0, t.L - 80, t.W - 80], [16, t.L - 50, t.W - 50], [2, 60, 40]]), 0, shot(1, 1, .3), 0);
  assert.equal(y.scores[1], 4);
});

test("snooker: ball in hand goes in the D only", () => {
  const g = newGame(players(2), { variant: "snooker" }, 5), t = tableOf(g);
  assert.ok(canPlace(g, 70, t.W / 2 + 20));
  assert.ok(!canPlace(g, 120, t.W / 2), "past the baulk line");
  assert.ok(!canPlace(g, 70, t.W / 2 + 40), "outside the D");
});

test("conceding or leaving hands the frame over; bad actions are refused", () => {
  const g = newGame(players(2), { variant: "eight" }, 9);
  const c = act(g, 1 - g.turn, { t: "concede" }, 0);
  assert.ok(c.done);
  assert.equal(c.winner, g.turn);
  assert.equal(pool.removePlayer(g, 0).winner, 1);
  for (const bad of [shot(0, 0), shot(1, 0, 0), shot(1, 0, 1.5), shot(1, 0, .5, 2), { t: "nope" }]) assert.equal(act(g, g.turn, bad, 0), null);
});

test("the computer pots the easy ball rather than play safe", () => {
  const t = tableOf(at("nine", [])), g = at("nine", [[0, t.L - 80, t.W - 80], [1, t.L - 30, t.W - 30], [9, 60, 30], [5, 120, 90]]);
  const pos = ai.encode(g), r = search(ai, pos, budget(1000)), a = ai.action(r.move, pos);
  const s = act(g, 0, a, 0);
  assert.ok(!s.balls.some(b => b.id === 1), "the 1 went in");
  assert.equal(s.turn, 0);
  assert.ok(shots(g).length <= 40, "a short list of shots");
});

test("side spin is part of the shot, and refused past the edge of the ball", () => {
  const t = tableOf(at("nine", [])), g = at("nine", [[0, 60, 60], [1, t.L - 40, 30], [9, 200, 100]]);
  const plain = act(g, 0, shot(0, 1, .5), 0), side = act(g, 0, { ...shot(0, 1, .5), side: 1 }, 0);
  assert.equal(plain.last.shot.side, 0);
  assert.notEqual(plain.balls[0].x, side.balls[0].x);
  for (const bad of [1.1, NaN, "1", null]) assert.equal(act(g, 0, { ...shot(0, 1, .5), side: bad }, 0), null);
});

test("the shot clock starts once the last shot has been seen, and running out is a foul", () => {
  const g = newGame(players(2), { variant: "eight", clock: 15 }, 1000), turn = g.turn;
  assert.equal(clock(g, turn, g.until - 4000), 4000);
  assert.equal(clock(g, turn, 0), 15000, "never more than the limit");
  assert.equal(clock(g, 1 - turn, 5000), null);
  assert.equal(tick(g, g.until), null, "a moment's grace for a shot on its way");
  // On the break: the other player breaks instead, from behind the line.
  const late = tick(g, g.until + 1000);
  assert.equal(late.turn, 1 - turn);
  assert.equal(late.inHand, "kitchen");
  assert.equal(late.shots, 0);
  assert.equal(late.last.shot, undefined);
  assert.ok(late.last.n > g.n);
  assert.match(tr(late.last.text), /out of time/);
  assert.equal(late.until, g.until + 1000 + 15000);
  // Later on: ball in hand anywhere.
  const mid = act(at("nine", [[0, 60, 60], [1, 200, 30], [9, 200, 100]], { limit: 15000 }), 0, shot(0, 1, .5), 5000);
  assert.ok(mid.until > 5000 + 15000 && mid.until < 5000 + 15000 + 20000);
  assert.equal(tick({ ...mid, inHand: null }, mid.until + 1000).inHand, "table");
  assert.ok(showMs(1000) > 1000);
});

test("snooker's clock gives 4 away; no clock never runs out", () => {
  const g = at("snooker", [[0, 60, 60], [1, 200, 30], [21, 300, 88]], { limit: 30000, until: 0 }), s = tick(g, 9999);
  assert.equal(s.scores[1], 4);
  assert.equal(s.turn, 1);
  assert.equal(s.inHand, null, "the white stays where it lies");
  const off = newGame(players(2), { variant: "eight", clock: 0 }, 1);
  assert.equal(clock(off, off.turn, 1e9), null);
  assert.equal(tick(off, 1e9), null);
});

test("a break that barely touches the rack is a foul", () => {
  for (const variant of ["eight", "nine"]) {
    const g = newGame(players(2), { variant }, 3), w = g.balls[0], s = act(g, g.turn, { ...shot(1, 0, .45), at: { x: w.x, y: w.y } }, 0);
    assert.match(tr(s.last.text), /too soft/);
    assert.equal(s.turn, 1 - g.turn);
    assert.equal(s.inHand, "table");
  }
});

test("the balls by each name: a group with what's gone, what was potted, how many reds", () => {
  const t = tableOf(at("eight", []));
  const e = at("eight", [[0, 60, 60], [8, 100, 60], [2, 40, 40], [10, 50, 90]], { groups: ["solids", "stripes"] });
  assert.deepEqual(tray(e, 0).filter(b => !b.done).map(b => b.id), [2, 8]);
  assert.equal(tray(e, 1).length, 8);
  assert.deepEqual(tray(at("eight", []), 0), [], "nothing while the table is open");
  const n = act(at("nine", [[0, t.L - 80, t.W - 80], [1, t.L - 30, t.W - 30], [9, 60, 30]]), 0, shot(1, 1), 0);
  assert.deepEqual(tray(n, 0).map(b => b.id), [1]);
  assert.deepEqual(tray(at("snooker", [], { pots: [[3, 21, 5, 21, 4], []] }), 0).map(b => [b.id, b.n]), [[1, 3], [21, 2]]);
});

test("every game and clock can be picked in the lobby, whose dropdowns hold text", () => {
  for (const d of pool.settings) for (const [v] of d.options(2)) assert.equal(readSettings(pool.settings, { [d.key]: String(v) })[d.key], v);
  assert.equal(readSettings(pool.settings, { variant: "nope" }).variant, "eight");
});

test("a computer's shots are legal, the same for the same table, and steadier at each level", () => {
  const { ai } = pool, ids = ai.levels.map(l => l.id);
  for (const variant of ["eight", "nine", "snooker"]) for (const id of ids) {
    const g = newGame(players(2), { variant }, 11), a = ai.decide(g, g.turn, id);
    assert.ok(act(g, g.turn, a, 0), `${id} can break in ${variant}`);
    assert.deepEqual(ai.decide(g, g.turn, id), a);
    assert.equal(ai.decide(g, 1 - g.turn, id), null);
  }
  // A plain pot from forty places: the steadier the hand, the more go in.
  const t = tableOf(at("nine", [])), made = ids.map(id => {
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const g = at("nine", [[0, 125 + i * .5, 50 + i * .3], [1, t.L - 70, t.W - 45], [9, 30, 100]]);
      n += act(g, 0, ai.decide(g, 0, id), 0).last.potted.some(p => (p.id ?? p) === 1);
    }
    return n;
  });
  assert.ok(made[0] < made[1] && made[1] < made[2] && made[2] <= made[3], made.join(" "));
  assert.ok(made[3] >= 34, `strongest pots ${made[3]} of 40`);
});

// ---- Teams ---

// A team game after the break: players of `sides`, `turn` to shoot, with these balls.
function teams(variant, sides, turn, balls, extra = {}) {
  const g = newGame(sides.map((team, i) => ({ name: "P" + i, color: "#000", team })), { variant, ...extra.settings }, 1), { settings, ...rest } = extra;
  const up = [0, 1].map(k => sides[turn] === k ? turn : sides.indexOf(k));
  return Object.assign(g, { turn, up, shots: 1, inHand: null, balls: balls.map(([id, x, y]) => ({ id, x, y })) }, rest);
}
const MISS = [[0, 60, 60], [1, 100, 90], [9, 200, 100]];
const miss = (g, now = 0) => act(g, g.turn, { ...shot(-1, 0, .05), ...(g.inHand && { at: { x: 60, y: 60 } }) }, now);

test("teams are picked, or dealt to keep them even", () => {
  assert.deepEqual(dealTeams([{}, {}, {}, {}, {}], 2), [0, 1, 0, 1, 0]);
  assert.deepEqual(dealTeams([{ team: 1 }, {}, {}, { team: 1 }], 2), [1, 0, 0, 1]);
  assert.deepEqual(dealTeams([{ team: 7 }, { team: "0" }, { team: 0 }], 2), [1, 0, 0]);
  assert.ok(emptyTeam([0, 0], 2) && !emptyTeam([0, 1, 0], 2));
  assert.deepEqual(newGame(players(3).map(p => ({ ...p, team: 1 })), { variant: "eight" }, 1).sides, [0, 1, 0], "a team can't be empty");
});

test("two players play exactly as before teams, whatever teams the lobby last had", () => {
  const plain = newGame(players(2), { variant: "eight" }, 9);
  assert.deepEqual(newGame(players(2).map(p => ({ ...p, team: 0 })), { variant: "eight", aim: "full", call: "off" }, 9), plain);
  for (const key of ["sides", "up", "aim", "call"]) assert.ok(!(key in plain), key);
});

test("each visit goes to the next player of the side, one against two", () => {
  let g = teams("nine", [0, 1, 1], 0, MISS);
  const order = [];
  for (let k = 0; k < 8; k++) { order.push(g.turn); g = miss(g); }
  assert.deepEqual(order, [0, 1, 0, 2, 0, 1, 0, 2]);
});

test("two against three, seated any way", () => {
  let g = teams("nine", [1, 1, 0, 1, 0], 2, MISS);
  const order = [];
  for (let k = 0; k < 12; k++) { order.push(g.turn); g = miss(g); }
  assert.deepEqual(order, [2, 0, 4, 1, 2, 3, 4, 0, 2, 1, 4, 3]);
});

test("a pot keeps the same player at the table, and the group is the team's", () => {
  const t = tableOf(at("eight", [])), g = teams("eight", [0, 1, 0, 1], 2, [[0, t.L - 80, t.W - 80], [3, t.L - 30, t.W - 30], [8, 60, 30], [10, 40, 90]]);
  const s = act(g, 2, shot(1, 1), 0);
  assert.equal(s.turn, 2);
  assert.deepEqual(s.groups, ["solids", "stripes"]);
  assert.match(tr(s.last.text), /Team 1 has solids/);
  assert.equal(act(s, 0, shot(1, 0), 0), null, "a team-mate can't shoot for you");
  assert.equal(pool.score(s, 0), pool.score(s, 2));
});

test("a team wins and loses together", () => {
  const t = tableOf(at("nine", [])), g = teams("nine", [0, 1, 1], 1, [[0, t.L - 80, t.W - 80], [9, t.L - 30, t.W - 30]]);
  const r = pool.result(act(g, 1, shot(1, 1), 0));
  assert.deepEqual(r.winners, [1, 2]);
  assert.match(r.title, /Team 2 won/);
  assert.match(r.lines[0], /P1, P2/);
  assert.deepEqual(pool.result(act(g, 2, { t: "concede" }, 0)).winners, [0]);
});

test("snooker's points, and a foul's, are the team's", () => {
  const g = teams("snooker", [0, 1, 1], 0, [[0, 60, 60], [1, 200, 20], [21, 300, 100]]);
  const s = miss(g);
  assert.ok(pool.score(s, 1) !== pool.score(s, 0));
  assert.equal(pool.score(s, 1), pool.score(s, 2));
  assert.match(tr(s.last.text), /to Team 2/);
});

test("someone leaving: their team plays on, and loses only when nobody is left", () => {
  const g = teams("nine", [0, 1, 1], 1, MISS, { limit: 30000 });
  const s = removePlayer(g, 1, 5000);
  assert.ok(!s.done);
  assert.equal(s.turn, 2);
  assert.equal(s.until, 35000, "with a full clock");
  let n = miss(s);
  assert.equal(n.turn, 0);
  n = miss(n);
  assert.equal(n.turn, 2, "the one who left is skipped");
  assert.equal(act(n, 1, { t: "concede" }, 0), null);
  const waiting = removePlayer({ ...g, turn: 0, up: [0, 1] }, 1, 0);
  assert.equal(waiting.turn, 0);
  assert.equal(miss(waiting).turn, 2);
  const over = removePlayer(s, 2, 0);
  assert.ok(over.done);
  assert.deepEqual(pool.result(over).winners, [0]);
});

test("the computer counts on its team-mates", () => {
  const p = ai.encode(teams("nine", [0, 1, 1], 1, MISS)), same = ai.encode(teams("nine", [0, 1, 1], 2, MISS));
  assert.equal(ai.side(p, 1), ai.side(p, 2));
  assert.notEqual(ai.side(p, 0), ai.side(p, 1));
  assert.equal(ai.evaluate(p, 2), ai.evaluate(p, 1));
  assert.notDeepEqual(ai.hash(p), ai.hash(same));
  const won = { ...p, g: { ...p.g, done: true, winner: 1 } };
  assert.deepEqual([0, 1, 2].map(i => ai.result(won, i)), [-1, 1, 1]);
});

test("the search takes a team-mate's move for the team's best, not its worst", () => {
  // Seat 0 picks a door, then its partner, seat 2, picks a prize behind it.
  const doors = [[.1, .9], [.4, .5]];
  const game = { moves: p => [0, 1], play: (p, m) => [...p, m], turn: p => p.length === 2 ? -1 : p.length * 2, hash: p => [p.length * 4 + (p[0] || 0) * 2 + (p[1] || 0), 1],
    result: (p, me) => p.length < 2 ? null : (doors[p[0]][p[1]] * 2 - 1) * (me % 2 ? -1 : 1), evaluate: () => 0, eval: () => 0 };
  const pick = ai => search(ai, [], { ...budget(Infinity), maxDepth: 4 }).move;
  assert.equal(pick(game), 1);
  assert.equal(pick({ ...game, side: (p, i) => i % 2 }), 0);
});

// ---- Options ---

const EIGHT = extra => { const t = tableOf(at("eight", [])); return at("eight", [[0, t.L - 80, t.W - 80], [8, t.L - 30, t.W - 30], [10, 40, 40]], { groups: ["solids", "stripes"], ...extra }); };

test("calling the 8: the right pocket wins, another one loses", () => {
  const g = EIGHT({ call: "eight" });
  assert.ok(mustCall(g));
  assert.equal(act(g, 0, shot(1, 1), 0), null, "a pocket has to be called");
  for (const call of [-1, 6, 1.5, "3"]) assert.equal(act(g, 0, { ...shot(1, 1), call }, 0), null);
  assert.equal(act(g, 0, { ...shot(1, 1), call: 3 }, 0).winner, 0);
  const wrong = act(g, 0, { ...shot(1, 1), call: 0 }, 0);
  assert.equal(wrong.winner, 1);
  assert.match(tr(wrong.last.text), /wrong pocket/);
  assert.ok(!mustCall({ ...g, turn: 1 }), "not while there are others to pot");
  assert.ok(!mustCall(EIGHT({})));
});

test("calling every shot: a ball in another pocket stays down but ends the turn", () => {
  const t = tableOf(at("eight", [])), g = at("eight", [[0, t.L - 80, t.W - 80], [3, t.L - 30, t.W - 30], [8, 40, 40], [10, 40, 90]], { call: "all" });
  const good = act(g, 0, { ...shot(1, 1), call: 3 }, 0), bad = act(g, 0, { ...shot(1, 1), call: 4 }, 0);
  assert.equal(good.turn, 0); assert.equal(good.groups[0], "solids");
  assert.equal(bad.turn, 1); assert.equal(bad.groups[0], null);
  assert.ok(!bad.balls.some(b => b.id === 3));
  assert.match(tr(bad.last.text), /Not in the pocket called/);
  assert.equal(bad.last.call, 4);
  assert.ok(!mustCall({ ...g, shots: 0 }), "the break needs none");
  for (const a of shots(g)) assert.ok(act(g, 0, a, 0), "the computer calls one with every shot");
  assert.equal(shots(g)[0].call, 3);
});

test("the options are in the lobby, off by default, and only 8-ball calls pockets", () => {
  const st = readSettings(pool.settings, {});
  assert.equal(st.aim, "full"); assert.equal(st.call, "off");
  assert.equal(newGame(players(2), { variant: "eight", aim: "off" }, 1).aim, "off");
  assert.ok(!("call" in newGame(players(2), { variant: "nine", call: "all" }, 1)));
  assert.ok(pool.settings.find(s => s.key === "call").hidden({ variant: "nine" }));
});

test("snooker: a foul on the last black that levels the score puts it back on its spot", () => {
  const t = tableOf(at("snooker", [])), spot = [t.L - 32.4, t.W / 2];
  // Only the black left, 7 behind for the other side: a miss gives away 7.
  const g = at("snooker", [[0, 60, 20], [21, 200, 60]], { on: 21, scores: [20, 13] }), s = act(g, 0, shot(-1, 0, .1), 0);
  assert.deepEqual(s.scores, [20, 20]);
  assert.ok(!s.done);
  const black = s.balls.find(b => b.id === 21);
  assert.ok(Math.hypot(black.x - spot[0], black.y - spot[1]) < 1e-9, "on its spot");
  assert.equal(s.turn, 1);
  assert.equal(s.inHand, "D");
});

test("snooker: the last black ends the frame, unless potting it levels the score", () => {
  const t = tableOf(at("snooker", [])), black = [[0, t.L - 80, t.W - 80], [21, t.L - 30, t.W - 30]];
  const s = act(at("snooker", black, { on: 21, scores: [0, 7] }), 0, shot(1, 1), 0);
  assert.deepEqual(s.scores, [7, 7]);
  assert.ok(!s.done);
  assert.deepEqual(ids(s), [21], "the black back up, the white in hand");
  assert.equal(s.inHand, "D");
  const won = act(at("snooker", black, { on: 21, scores: [1, 0] }), 0, shot(1, 1), 0);
  assert.ok(won.done); assert.equal(won.winner, 0);
  const foul = act(at("snooker", [[0, 60, 20], [21, 200, 60]], { on: 21, scores: [20, 0] }), 0, shot(-1, 0, .1), 0);
  assert.deepEqual(foul.scores, [20, 7]);
  assert.ok(foul.done); assert.equal(foul.winner, 0, "seven for the foul isn't enough");
});

test("snooker: with the reds gone, the colour after the last one comes back, then they go in order for good", () => {
  const t = tableOf(at("snooker", [])), pot = id => [[0, t.L - 80, t.W - 80], [id, t.L - 30, t.W - 30]];
  const rest = [[16, 40, 30], [17, 40, 60], [18, 40, 90], [19, 100, 30], [20, 100, 90], [21, 60, 110]], but = id => rest.filter(b => b[0] !== id);
  const free = act(at("snooker", [...pot(21), ...but(21)], { on: "colour" }), 0, shot(1, 1), 0);
  assert.ok(ids(free).includes(21), "back on its spot");
  assert.deepEqual([free.scores[0], free.on, free.turn], [7, 16, 0]);
  const yellow = act(at("snooker", [...pot(16), ...but(16)], { on: 16 }), 0, shot(1, 1), 0);
  assert.deepEqual(ids(yellow), [0, 17, 18, 19, 20, 21]);
  assert.deepEqual([yellow.scores[0], yellow.on, yellow.turn], [2, 17, 0]);
});

test("a shot that sends no ball to a cushion is a foul, though it hits the right one", () => {
  const g = at("nine", [[0, 100, 60], [1, 108, 60], [9, 60, 30]]);
  const s = act(g, 0, shot(1, 0, .15), 0);
  assert.notEqual(s.balls.find(b => b.id === 1).x, 108, "it was hit");
  assert.match(tr(s.last.text), /cushion/);
  assert.deepEqual([s.turn, s.inHand], [1, "table"]);
});

test("9-ball: the 9 knocked in by the lowest ball wins", () => {
  const t = tableOf(at("nine", [])), g = at("nine", [[0, t.L - 80, t.W - 80], [1, t.L - 55, t.W - 55], [9, t.L - 30, t.W - 30], [2, 40, 40]]);
  const s = act(g, 0, shot(1, 1), 0);
  assert.ok(!s.balls.some(b => b.id === 9));
  assert.ok(s.done); assert.equal(s.winner, 0);
});
