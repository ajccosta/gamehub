// What every game owes the hub (src/games/index.js), checked on games its demo plays: one entry in CHECKS per
// promise, and every game in the catalogue is held to each of them. A new game is covered by being listed.
// The games are dealt out over all-games-1 to -4.test.mjs, so the parts run side by side.
import "./page-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { dice, seeded } from "./steady.mjs";
import { GAMES, PROTOTYPES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();

const START = 1.7e12, STEP = 250, STEPS = 600, AFTER = 120;
const copy = x => JSON.parse(JSON.stringify(x));
const freeze = x => { if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); for (const k in x) freeze(x[k]); } return x; };
const people = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#12345" + i % 10 }));
const seats = g => Array.from({ length: g }, (_, i) => i);
const defaults = game => Object.fromEntries(game.settings.map(s => [s.key, s.def]));
// How many seats a game really has: some fill the empty ones with computers.
const size = (g, n) => Math.max(n, Array.isArray(g.players) ? g.players.length : 0);
// Plain JSON: comes through a message to another device meaning the same.
function plain(x, what) {
  const walk = (v, path) => {
    if (typeof v === "number") return assert.ok(Number.isFinite(v), `${what}: ${path} is ${v}`);
    if (v === null || v === undefined || typeof v === "string" || typeof v === "boolean") return;
    assert.ok(typeof v === "object" && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype), `${what}: ${path} isn't plain`);
    for (const k in v) walk(v[k], `${path}.${k}`);
  };
  walk(x, "game");
}
// Moves that aren't one player's: they pass the time, hand a seat to the computer or go on to the next hand.
const HOUSE = new Set(["sync", "robot", "cpu", "next"]);
// Moves several players may make at once, though turnOf names one of them.
const TOGETHER = { agricouve: new Set(["feed", "cook", "release", "craft"]) };
const counts = game => [...new Set([game.minPlayers, Math.min(game.maxPlayers, game.minPlayers + 1), game.maxPlayers])];

// A game by its demo from a frozen state, so a rule that writes in the state it was given throws. Keeps every
// state with how it came about: {g, now, seat?, action?} (no action: a tick).
function play(game, n, seed, settings = defaults(game), from, gone) {
  return seeded(seed, () => {
    const rand = dice(seed), trace = [];
    let now = from ? from.now : START, g = freeze(from ? from.g : game.newGame(people(n), settings, now));
    trace.push({ g, now });
    for (let k = 0; k < (from ? AFTER : STEPS) && !game.result(g); k++) {
      now += STEP;
      const d = game.demo(g, rand), next = d && (d.seat !== gone || HOUSE.has(d.action.t)) && game.act(g, d.seat, d.action, now);
      if (next) trace.push({ g: g = freeze(next), now, ...d });
      const later = game.tick && !game.result(g) && game.tick(g, now);
      if (later) trace.push({ g: g = freeze(later), now });
    }
    return trace;
  });
}
const some = (list, k) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / k)) === 0 || i === list.length - 1);

const CHECKS = {
  "every player count and every setting starts a game"(game) {
    for (let n = game.minPlayers; n <= game.maxPlayers; n++) {
      const sets = [defaults(game), ...game.settings.flatMap(s => s.options(n).map(([v]) => ({ ...defaults(game), [s.key]: v })))];
      for (const st of sets) {
        const what = `${n} players, ${JSON.stringify(st)}`, g = seeded(1, () => game.newGame(freeze(people(n)), freeze(st), START));
        plain(g, what);
        assert.equal(game.result(g), null, what + ": over before it began");
        assert.ok(Number.isInteger(game.turnOf(g)) && game.turnOf(g) >= -1 && game.turnOf(g) < size(g, n), what);
      }
    }
  },
  "a setting's default is one of its options, and no option comes twice"(game) {
    for (const s of game.settings) for (let n = game.minPlayers; n <= game.maxPlayers; n++) {
      const ids = s.options(n).map(o => o[0]);
      assert.equal(new Set(ids).size, ids.length, s.key);
      // (With more players there may be less to choose from: no room for as many computers, say.)
      if (n === game.minPlayers) assert.ok(ids.includes(s.def), `${s.key}: ${s.def} not in ${ids} with ${n}`);
      if (s.first) for (const r of [0, .3, .999]) assert.ok(ids.includes(s.first(r)), `${s.key} starts with ${s.first(r)}`);
    }
  },
  "states are plain JSON, and moves and time never write in the one before"(game, traces) {
    for (const t of traces) for (const { g } of some(t, 40)) plain(g, "a state");
  },
  "the same moves at the same times give the same game"(game, traces) {
    for (const [i, t] of traces.entries()) assert.deepEqual(play(game, t.n, i + 1).at(-1), t.at(-1));
  },
  "a move that makes no sense is refused"(game, traces) {
    const odd = [{}, { t: "nope" }, { type: "nope" }, { t: null }, { type: "toString" }, { t: "constructor" }, { t: "__proto__" }];
    for (const t of traces) for (const { g, now } of some(t, 6)) for (const seat of seats(t.n)) for (const a of odd)
      assert.equal(game.act(g, seat, a, now) ?? null, null, `seat ${seat}: ${JSON.stringify(a)}`);
  },
  "a move with broken numbers is refused or harmless"(game, traces) {
    for (const t of traces) for (const [i, s] of t.entries()) if (s.action && i % Math.max(1, Math.floor(t.length / 25)) === 0)
      for (const [k, v] of Object.entries(s.action)) if (k !== "t" && k !== "type") for (const bad of [null, NaN, -1, .5, 1e9, "x", "toString", {}, []]) {
        if (JSON.stringify(bad) === JSON.stringify(v)) continue;
        const what = JSON.stringify({ ...s.action, [k]: Number.isNaN(bad) ? "NaN" : bad }), next = game.act(t[i - 1].g, s.seat, { ...s.action, [k]: bad }, s.now);
        if (next) { plain(next, what); game.turnOf(next); game.result(next); if (game.tick) game.tick(next, s.now + STEP); for (const j of seats(t.n)) game.score(next, j); }
      }
  },
  "a seat that isn't there can't move"(game, traces) {
    for (const t of traces) for (const [i, s] of t.entries()) if (s.action && !HOUSE.has(s.action.t) && i % 10 === 1) for (const seat of [-1, t.size, 99])
      assert.equal(game.act(t[i - 1].g, seat, s.action, s.now) ?? null, null, `seat ${seat}: ${JSON.stringify(s.action)}`);
  },
  "only the seat on turn makes a turn's move"(game, traces) {
    for (const t of traces) for (const [i, s] of t.entries()) if (s.action && game.turnOf(t[i - 1].g) === s.seat && i % 10 === 1 && !HOUSE.has(s.action.t) && !TOGETHER[game.id]?.has(s.action.type))
      for (const seat of seats(t.n)) if (seat !== s.seat && game.act(t[i - 1].g, seat, s.action, s.now)) assert.fail(`seat ${seat} did seat ${s.seat}'s ${JSON.stringify(s.action)}`);
  },
  "a finished game names real winners and takes no more moves"(game, traces) {
    for (const t of traces) {
      const { g, now } = t.at(-1), r = game.result(g);
      if (!r) continue;
      assert.ok(Array.isArray(r.winners) && r.winners.every(w => seats(t.size).includes(w)) && new Set(r.winners).size === r.winners.length, JSON.stringify(r));
      for (const s of t.filter(s => s.action).slice(-12)) for (const seat of seats(t.n)) assert.equal(game.act(g, seat, s.action, now + STEP) ?? null, null, "moved after the end: " + JSON.stringify(s.action));
      if (game.tick) { const later = game.tick(g, now + 60e3); assert.deepEqual(game.result(later || g), r, "the result changed"); }
      assert.equal(game.turnOf(g), -1, "somebody's turn after the end");
    }
  },
  "the texts and clocks are what the player strip expects"(game, traces) {
    for (const t of traces) for (const { g, now } of some(t, 25)) for (const seat of [-1, ...seats(t.n)]) {
      const ctx = { mine: seat < 0 ? [] : [seat], you: i => i === seat, seats: people(t.n).map(p => ({ ...p, ctrl: "demo" })), viewing: Math.max(0, seat), now: () => now };
      const said = [game.status(g, ctx)];
      if (seat >= 0) said.push(game.score(g, seat), ...(game.note ? [game.note(g, seat)] : []));
      for (const x of said) assert.ok(!/undefined|NaN|\[object|null/.test(x), `seat ${seat}: ${x}`);
      if (game.clock && seat >= 0) { const c = game.clock(g, seat, now); assert.ok(c === null || Number.isFinite(c), `clock ${c}`); }
    }
  },
  // The hub takes a player out of the game even after its end; the results may then say "(left)".
  "leaving once it's over leaves the winners as they were"(game, traces) {
    const won = g => { const { winners, title } = game.result(g); return { winners, title }; };
    for (const t of traces) {
      const { g, now } = t.at(-1);
      if (game.result(g)) for (const seat of seats(t.n)) assert.deepEqual(won(freeze(game.removePlayer(g, seat, now + STEP)) || g), won(g), `seat ${seat}`);
    }
  },
  "a player can leave at any time and the rest play on"(game, traces) {
    for (const t of traces) for (const { g, now } of some(t.filter(s => !game.result(s.g)), 3)) for (const seat of seats(t.n)) {
      const left = freeze(game.removePlayer(g, seat, now));
      assert.ok(left, "no state");
      plain(left, "after leaving");
      if (game.result(left)) continue;
      // Nobody moves for who left: the others, or the computer in the rules, keep the game going.
      const on = play(game, t.n, 5, undefined, { g: left, now }, seat), last = on.at(-1);
      assert.ok(game.result(last.g) || last.now > now + AFTER * STEP * .5, `seat ${seat} left and it's stuck since ${last.now - now} ms, turn ${game.turnOf(last.g)}`);
    }
  },
  "everybody can leave, one after the other"(game, traces) {
    for (const t of traces) for (const { g, now } of some(t, 4)) for (const order of [seats(t.n), seats(t.n).reverse()]) {
      let h = g;
      for (const seat of order) { h = freeze(game.removePlayer(h, seat, now)) || h; plain(h, "after leaving"); game.result(h); game.turnOf(h); }
    }
  },
  "what a device is sent is enough for the hub, and is no more than its own"(game, traces) {
    if (game.redact) for (const t of traces) for (const { g, now } of some(t, 15)) for (const mine of [[], ...seats(t.n).map(i => [i])]) {
      const share = freeze(game.redact(g, mine));
      plain(share, "a share");
      assert.equal(game.turnOf(share), game.turnOf(g));
      assert.deepEqual(game.result(share), game.result(g));
      for (const seat of seats(t.n)) game.score(share, seat);
      game.status(share, { mine, you: i => mine.includes(i), seats: people(t.n), viewing: mine[0] ?? 0, now: () => now });
      assert.deepEqual(game.redact(share, mine), share, "a share of a share");
    }
  },
  "the computer's moves are the rules' moves"(game, traces) {
    const { ai } = game;
    if (ai && ai.encode) for (const t of traces) for (const { g, now } of some(t, 12)) {
      const seat = game.turnOf(g);
      if (seat < 0 || game.result(g)) continue;
      const pos = ai.encode(g), moves = ai.moves(pos);
      assert.equal(ai.turn(pos), seat);
      assert.ok(moves.length, "nothing to do on its turn");
      assert.deepEqual(ai.hash(ai.encode(copy(g))), ai.hash(pos));
      for (const m of some(moves, 40)) assert.ok(game.act(g, seat, ai.action(m, pos), now), `refused ${JSON.stringify(ai.action(m, pos))}`);
      for (const i of seats(t.n)) { const v = ai.evaluate(pos, i); assert.ok(v >= -1 && v <= 1, `seat ${i} is worth ${v}`); }
    }
  },
};

const held = (t, n) => Object.assign(t, { n, size: size(t[0].g, n) });
export const PARTS = 4;
export const holdGames = part => [...GAMES, ...PROTOTYPES].filter((_, i) => i % PARTS === part - 1).forEach(game => {
  let traces;
  const played = () => traces ||= counts(game).map((n, i) => held(play(game, n, i + 1), n));
  for (const [name, check] of Object.entries(CHECKS)) test(`${game.id}: ${name}`, () => check(game, played()));
});
