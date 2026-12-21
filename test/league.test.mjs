import { test } from "node:test";
import assert from "node:assert/strict";
import { eloChanges, recordGame, leaderboard, newPlayer, upgradePlayer, gamesIn, ratingSeries, ALL, ELO_START, FORMATS, newTournament, joinTournament, leaveTournament, startTournament,
  reportMatch, setMatchRoom, matchOf, standings, champion, setGames, gamesOf, mixed, roundGame } from "../src/league.js";

const entrants = n => {
  let t = newTournament({ code: "T1", name: "Cup", game: "ur", format: "knockout", owner: { id: "p0", name: "P0" }, at: 1 });
  for (let i = 1; i < n; i++) t = joinTournament(t, { id: "p" + i, name: "P" + i });
  return t;
};
// Plays every open match, the player listed first winning (or a draw where `draw` says so).
function playOut(t, draw = () => false) {
  for (let guard = 0; t.phase === "play" && guard < 200; guard++) {
    const m = t.matches.find(x => !x.winner);
    t = reportMatch(t, m.id, draw(m) ? "draw" : m.players[0]) || t;
  }
  return t;
}

test("Elo: the winner gains what the loser drops, more for an upset; a draw between equals moves nobody", () => {
  assert.deepEqual(eloChanges([1200, 1200], [0]), [16, -16]);
  const [up] = eloChanges([1000, 1400], [0]);
  assert.ok(up > 16);
  assert.deepEqual(eloChanges([1200, 1200], []), [0, 0]);
  assert.equal(eloChanges([1200, 1200, 1200], [0]).reduce((a, b) => a + b), 0);
});

test("recording games rates players per game and overall, and keeps their games", () => {
  const players = { a: newPlayer("A", 1), b: newPlayer("B", 1), c: newPlayer("C", 1) };
  recordGame(players, { game: "ur", at: 5, ids: ["a", "b"], winners: [0] });
  recordGame(players, { game: "ur", at: 6, ids: ["a", "b"], winners: [0], t: "TABCD" });
  recordGame(players, { game: "hive", at: 7, ids: ["a", "b"], winners: [] });
  recordGame(players, { game: "hive", at: 8, ids: ["b", "c"], winners: [0] });
  const { a, b } = players;
  assert.deepEqual([a.ratings.ur.n, a.ratings.ur.w, a.ratings.ur.l, a.ratings.hive.d], [2, 2, 0, 1]);
  assert.ok(a.ratings.ur.r > ELO_START && b.ratings.ur.r < ELO_START);
  // Every game counts toward the overall rating too, rated by the overall ones.
  assert.deepEqual([b.ratings[ALL].n, b.ratings[ALL].w, b.ratings[ALL].l, b.ratings[ALL].d], [4, 1, 2, 1]);
  assert.equal(b.ratings.ur.best, ELO_START);
  assert.equal(a.ratings[ALL].best, Math.max(...ratingSeries(a, ALL)));
  assert.deepEqual(b.history[2], { game: "ur", at: 6, result: "loss", vs: [{ id: "a", name: "A" }], t: "TABCD",
    ratings: { ur: [b.ratings.ur.r, b.ratings.ur.r - b.history[3].ratings.ur[0]], [ALL]: [b.history[2].ratings[ALL][0], b.history[2].ratings[ALL][1]] } });
  assert.equal(b.history[1].result, "draw");
  assert.deepEqual(gamesIn(b, "hive").map(g => g.at), [8, 7]);
  assert.equal(gamesIn(b, ALL).length, 4);
  assert.deepEqual(ratingSeries(b, "ur"), [b.history[3].ratings.ur[0], b.ratings.ur.r]);
  assert.deepEqual(leaderboard(players, "ur").map(r => r.id), ["a", "b"]);
  assert.deepEqual(leaderboard(players, ALL).map(r => r.id).sort(), ["a", "b", "c"]);
  assert.deepEqual(leaderboard(players, "pool"), []);
});

test("a player from an older file keeps their games", () => {
  const p = upgradePlayer({ name: "Old", ratings: { ur: { r: 1250, n: 3 } }, recent: [{ game: "ur", at: 9, won: true, vs: ["Bo"] }, { game: "ur", at: 4, won: false, vs: ["Bo"] }] });
  assert.equal(p.recent, undefined);
  assert.equal(p.since, 4);
  assert.deepEqual(p.history[0], { game: "ur", at: 9, result: "win", vs: [{ name: "Bo" }], ratings: {} });
  const players = { o: p, n: newPlayer("New", 10) };
  recordGame(players, { game: "ur", at: 11, ids: ["o", "n"], winners: [0] });
  assert.deepEqual([p.ratings.ur.n, p.ratings.ur.w, p.ratings.ur.best], [4, 1, p.ratings.ur.r]);
  assert.deepEqual(ratingSeries(p, "ur"), [p.ratings.ur.r]);
});

test("joining, leaving and starting", () => {
  let t = entrants(1);
  assert.equal(startTournament(t, 1), null);            // one player can't start
  t = joinTournament(t, { id: "x", name: "X" });
  assert.equal(joinTournament(t, { id: "x", name: "X" }), null);
  assert.equal(leaveTournament(t, "p0"), null);          // the owner cancels instead
  assert.equal(leaveTournament(t, "x").players.length, 1);
  t = startTournament(t, 7);
  assert.equal(t.phase, "play");
  assert.equal(joinTournament(t, { id: "y", name: "Y" }), null);
});

test("knockout: byes to the top seeds, winners meet, one champion, draws are replayed", () => {
  let t = startTournament(entrants(5), 3);
  const r1 = t.matches.filter(m => m.round === 1);
  assert.equal(r1.length, 4);
  assert.equal(r1.filter(m => !m.players[1]).length, 3);  // 5 players in a bracket of 8
  const open = t.matches.find(m => !m.winner);
  assert.deepEqual(matchOf(t, open.players[0]), open);
  t = setMatchRoom(t, open.id, open.players[0], "ABCDE");
  assert.equal(setMatchRoom(t, open.id, open.players[1], "ZZZZZ"), null);  // only the first player hosts
  const again = reportMatch(t, open.id, "draw");
  assert.equal(again.matches.find(m => m.id === open.id).winner, null);
  t = playOut(t);
  assert.equal(t.phase, "done");
  assert.equal(t.round, 3);
  assert.ok(t.players.some(p => p.id === champion(t)));
  assert.equal(standings(t)[0].id, champion(t));
});

test("round robin: everyone meets everyone once", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    let t = startTournament({ ...entrants(n), format: "roundrobin" }, n);
    t = playOut(t, m => m.round === 2);
    assert.equal(t.phase, "done");
    const games = t.matches.filter(m => m.players[1]).map(m => [...m.players].sort().join());
    assert.equal(games.length, n * (n - 1) / 2);
    assert.equal(new Set(games).size, games.length);
    const total = standings(t).reduce((s, r) => s + r.points, 0);
    assert.equal(total, games.length + t.matches.filter(m => !m.players[1]).length);
  }
});

test("Swiss: log2 rounds, no rematches while avoidable, one bye each", () => {
  let t = startTournament({ ...entrants(7), format: "swiss" }, 11);
  t = playOut(t);
  assert.equal(t.phase, "done");
  assert.equal(t.round, 3);
  const games = t.matches.filter(m => m.players[1]).map(m => [...m.players].sort().join());
  assert.equal(new Set(games).size, games.length);
  const byes = t.matches.filter(m => !m.players[1]).map(m => m.players[0]);
  assert.equal(new Set(byes).size, byes.length);
  assert.ok(champion(t));
});

test("every format pairs each player at most once per round", () => {
  for (const format of Object.keys(FORMATS)) for (const n of [2, 3, 8, 9]) {
    const t = playOut(startTournament({ ...entrants(n), format }, n));
    for (let r = 1; r <= t.round; r++) {
      const ids = t.matches.filter(m => m.round === r).flatMap(m => m.players).filter(Boolean);
      assert.equal(new Set(ids).size, ids.length, `${format} ${n} round ${r}`);
    }
  }
});

test("mixed games: on points only, the owner picks them, each round one of them, every one played", () => {
  const make = (format, games) => newTournament({ code: "T2", name: "Mix", game: "ur", games, format, owner: { id: "p0", name: "P0" }, at: 1 });
  assert.equal(make("knockout", ["ur", "hive"]), null);
  assert.equal(mixed(make("swiss", ["ur"])), false);          // one game is an ordinary tournament
  let t = make("swiss", ["ur", "hive", "ur", "pool", "chess"]);
  assert.deepEqual(gamesOf(t), ["ur", "hive", "pool", "chess"]);
  assert.equal(setGames(t, "p1", ["ur", "hive"]), null);      // only the owner
  assert.equal(setGames(t, "p0", ["ur"]), null);              // two at least
  t = setGames(t, "p0", ["ur", "hive", "pool"]);
  assert.equal(t.game, "ur");
  for (let i = 1; i < 6; i++) t = joinTournament(t, { id: "p" + i, name: "P" + i });
  t = startTournament(t, 5);
  assert.equal(setGames(t, "p0", ["ur", "hive"]), null);      // fixed once it starts
  t = playOut(t, m => m.round === 1);
  assert.equal(t.phase, "done");
  assert.ok(t.round >= 3);
  for (let r = 1; r <= t.round; r++) assert.equal(new Set(t.matches.filter(m => m.round === r).map(m => m.game)).size, 1);
  const order = Array.from({ length: t.round }, (_, i) => t.matches.find(m => m.round === i + 1).game);
  assert.deepEqual([...order.slice(0, 3)].sort(), ["hive", "pool", "ur"]);   // each once before any again
  for (let r = 1; r < 30; r++) assert.notEqual(roundGame(t, r), roundGame(t, r + 1));
  assert.ok(champion(t));
  assert.equal(standings(t).reduce((s, r) => s + r.points, 0), t.matches.length);
});
