// The games' sounds: what a change sounds like (src/hear.js), the helpers for moving games
// (src/games/noisy.js) and every game's own table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GAMES } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import * as noises from "../src/games/noises.js";
import { HUB, cues, ending, listener } from "../src/hear.js";
import { noisy, frames, atRim, jolt, turns, along } from "../src/games/noisy.js";
import { readSettings } from "../src/settings.js";
import { seenBy } from "../src/seen.js";

// Games without a table: what plays their sounds instead.
const OWN = {
  minhocas: "its home run", pool: "pool/play.js", realpool: "pool/real.js", parque: "parque/sounds.js",
  aldeia: "its own", darts: "darts/sounds.js", tabletennis: "tabletennis/sounds.js", portals: "portals/sounds.js", desenrasca: "its own", highway: "its own engine",
};
// Entries of a table that no `when`, `each` or `frame` sets off: the view names them.
const VIEW_PLAYS = ["minigolf", "buttonsoccer", "chainpop"];

// A stand-in for the kit that checks what it is asked to play. Returns how many notes there were.
function played(make, ...args) {
  let n = 0;
  const ok = o => {
    n++;
    assert.ok(o.len > 0 && o.len < 5 && (o.at || 0) >= 0 && (o.gain ?? .3) > 0 && (o.gain ?? .3) <= 1 && (o.attack || 0) <= o.len, JSON.stringify(o));
    for (const p of [o.f].flat(2)) assert.ok(p === undefined || p >= 0 && Number.isFinite(p), JSON.stringify(o));
  };
  make({ tone: ok, noise: ok }, ...args);
  return n;
}

test("every game has a sounds table or its own sounds", () => {
  for (const g of GAMES) assert.equal(!!g.sounds, !(g.id in OWN), g.id);
  for (const id in OWN) assert.ok(GAMES.some(g => g.id === id), id);
});

test("every entry can be made, and something sets it off", () => {
  for (const g of GAMES.filter(g => g.sounds)) for (const [id, e] of Object.entries(g.sounds)) {
    const name = `${g.id}.${id}`;
    if (VIEW_PLAYS.includes(g.id)) assert.ok(!e.when && !e.each && !e.frame, name);
    else assert.equal([e.when, e.each, e.frame].filter(f => typeof f === "function").length, 1, name);
    for (const v of [.05, 1]) assert.ok(played(e.make, v) > 0, name);
  }
  for (const e of Object.values(HUB)) assert.ok(played(e.make) > 0);
  for (const k of ["card", "shuffle", "wood", "stone", "dice", "coin", "hammer", "rustle", "scribble", "click", "pop", "buzz", "chime",
    "sad", "fanfare", "bell", "whistle", "swoosh", "slide", "splash", "thud", "boom"]) assert.ok(played(noises[k]) > 0, k);
});

test("cues: nothing for the first state or an unchanged one, the first ones of the table up to a limit", () => {
  const make = () => {}, on = v => ({ make, when: () => v });
  const table = { a: on(true), no: on(false), none: on(0), b: on([1, 2]), c: { ...on(3), after: () => 40 }, d: on(true), view: { make } };
  assert.deepEqual(cues(table, null, {}), []);
  const same = {};
  assert.deepEqual(cues(table, same, same), []);
  assert.deepEqual(cues(table, {}, {}).map(c => [c.id, c.args, c.after]), [["a", [], 0], ["b", [1, 2], 0], ["c", [3], 40]]);
});

// A listener whose sounds and timers are kept to look at.
function ears() {
  const heard = [], timers = new Map();
  let now = 0, n = 0;
  const l = listener({
    out: make => heard.push(make), clock: () => now, calm: () => false,
    wait: (fn, ms) => { timers.set(++n, { fn, at: now + ms }); return n; }, stop: t => timers.delete(t),
  });
  const pass = ms => {
    now += ms;
    for (const [k, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { timers.delete(k); t.fn(); }
  };
  return { ...l, pass, take: () => heard.splice(0) };
}
const beep = () => {}, late = () => {};
const toy = { id: "toy", sounds: { move: { make: beep, when: (a, b) => a.n !== b.n }, late: { make: late, when: (a, b) => b.late, after: 500 } } };
const at = (n, turn, more) => [{ n }, { mine: [0], turn, res: null, busy: false, ...more }];

test("listener: a move is heard once, and joining is silent", () => {
  const e = ears(), [g, how] = at(5, 1);
  e.hear(toy, g, how);
  assert.deepEqual(e.take(), []);
  e.hear(toy, { n: 6 }, how);
  assert.deepEqual(e.take(), [beep]);
  const again = { n: 6 };
  e.hear(toy, again, how); e.hear(toy, again, how);
  assert.deepEqual(e.take(), []);
  e.hear({ id: "mute" }, { n: 7 }, how);
  assert.deepEqual(e.take(), []);
});

test("listener: the turn calls only when it comes from elsewhere, after the view is done", () => {
  const e = ears();
  e.hear(toy, ...at(1, 1));
  e.hear(toy, ...at(2, 0, { busy: true }));
  e.pass(5000);
  assert.deepEqual(e.take(), [beep]);
  e.hear(toy, { n: 2 }, { mine: [0], turn: 0, res: null, busy: false }); e.pass(5000);
  assert.deepEqual(e.take(), [HUB.turn.make]);
  e.deaf();
  const both = { mine: [0, 1] };
  e.hear(toy, ...at(1, 1, both)); e.hear(toy, ...at(2, 0, both)); e.pass(5000);
  assert.deepEqual(e.take(), [beep]);
});

test("listener: the end is heard once, not on joining a finished game", () => {
  assert.equal(ending([1], [0]), "lose"); assert.equal(ending([1], [0, 1]), "win"); assert.equal(ending([1], []), "over");
  const e = ears(), res = { winners: [0] };
  e.hear(toy, ...at(1, 1));
  e.hear(toy, ...at(2, -1, { res })); e.pass(5000);
  e.hear(toy, ...at(2, -1, { res })); e.pass(5000);
  assert.deepEqual(e.take(), [beep, HUB.win.make]);
  e.deaf();
  e.hear(toy, ...at(2, -1, { res })); e.pass(5000);
  assert.deepEqual(e.take(), []);
  e.hear(toy, ...at(0, 1)); e.pass(5000);   // a rematch
  assert.deepEqual(e.take(), []);
});

test("listener: leaving drops what was still to come, and coming back replays nothing", () => {
  const e = ears(), old = { n: 1 }, how = { mine: [0], turn: 1, res: null, busy: false };
  e.hear(toy, old, how);
  e.hear(toy, { n: 1, late: true }, how); e.hear(toy, { n: 2 }, how);
  e.deaf(old); e.pass(5000);
  assert.deepEqual(e.take(), [beep]);
  e.hear(toy, old, how);             // the state from before, drawn again
  e.hear(toy, { n: 30 }, how);       // the host's news: all that was missed
  assert.deepEqual(e.take(), []);
  e.hear(toy, { n: 31 }, how);
  assert.deepEqual(e.take(), [beep]);
});

test("noisy: sounds wait a little before they repeat, and a quiet view makes none", () => {
  const heard = [];
  let now = 0;
  const s = noisy({ a: { make: "a" }, b: { make: "b", gap: 500 } }, { out: (m, ...x) => heard.push([m, ...x]), clock: () => now });
  s({}, "a", 1); s({}, "a", 2); s({}, "b"); now = 100; s({}, "a", 3); s({}, "b"); s({ quiet: true }, "a", 4); now = 600; s({}, "b");
  assert.deepEqual(heard, [["a", 1], ["b"], ["a", 3], ["b"]]);
});

test("frames: things by id once, silent on the first frame and after a stop", () => {
  const heard = [];
  let now = 0;
  const f = frames({ e: { make: "e", each: s => s.ids }, up: { make: "up", frame: (a, b) => b.n > a.n } },
    s => ({ t: s.t, n: s.n }), { out: m => heard.push(m), clock: () => now });
  const step = (t, n, ids = []) => { now = t; f.hear({}, { t, n, ids }); return heard.splice(0); };
  assert.deepEqual(step(1000, 5, ["old"]), []);
  assert.deepEqual(step(1100, 5, ["old", "new"]), ["e"]);
  assert.deepEqual(step(1200, 6, ["new"]), ["up"]);
  assert.deepEqual(step(9000, 9, ["missed"]), []);
  assert.deepEqual(step(9100, 9, ["missed"]), []);
  f.reset();
  assert.deepEqual(step(9200, 10, ["x"]), []);
});

test("knocks: at the rim, how hard, and where a replay turns", () => {
  assert.ok(atRim({ x: 5, y: 50 }, 100, 100, 4, 2) && !atRim({ x: 50, y: 50 }, 100, 100, 4, 2));
  assert.equal(jolt({ vx: 1, vy: 0 }, { vx: 1, vy: 0 }, 1), 0);
  assert.equal(jolt({ vx: 1, vy: 0 }, { vx: -1, vy: 0 }, 1), 1);
  const path = [0, 1, 2, 3, 4, 3, 2, 1, 0].map(x => [x, 0]), k = turns(path, p => p, 10, .2);
  assert.deepEqual(k, [{ at: 40, v: 1 }]);
  const run = along([{ at: 40 }, { at: 0 }, { at: 2000 }]), got = [];
  run(0, h => got.push(h.at)); run(50, h => got.push(h.at)); run(9000, h => got.push(h.at));
  assert.deepEqual(got, [0, 40]);
});

// The computer players play each turn-based game, and its table hears every move: as the whole table
// sees it, as the first player does and as somebody watching.
const TURNS = GAMES.filter(g => g.sounds && g.demo && Object.values(g.sounds).some(e => e.when));
// Settings that bring out the sounds the usual ones leave out.
const WITH = { avelar: { lady: true } };
const RARE = { hive: ["passed"] };   // what even many games may not come to, tested by itself below
const ROUNDS = 30;   // at most; they stop once everything was heard
function random(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }

for (const g of TURNS) test(`${g.id}: its moves are heard`, () => {
  const heard = new Set();
  let moves = 0, silent = 0;
  const missing = () => Object.keys(g.sounds).filter(k => !heard.has(k) && !(RARE[g.id] || []).includes(k));
  for (let round = 0; round < ROUNDS && (!round || missing().length); round++) {
    const rnd = random(round + 7), count = Math.min(g.maxPlayers, Math.max(g.minPlayers, 3));
    const players = Array.from({ length: count }, (_, i) => ({ id: "p" + i, name: "P" + i }));
    let now = 1e6 + round * 7919, s = g.newGame(players, { ...readSettings(g.settings), ...WITH[g.id] }, now);
    const views = [x => x, x => seenBy(g, x, [0]), x => seenBy(g, x, [])];
    let was = views.map(v => structuredClone(v(s)));
    for (let i = 0; i < 1500 && !g.result(s); i++) {
      now += 1000;
      const d = g.demo(s, rnd), seat = d && (d.seat ?? g.turnOf(s));
      const next = d && g.act(s, seat, d.action, now) || g.tick && g.tick(s, now);
      if (!next) continue;
      s = next;
      views.forEach((v, k) => {
        const is = structuredClone(v(s)), list = cues(g.sounds, was[k], is);
        for (const c of list) { heard.add(c.id); assert.ok(c.after >= 0 && c.after < 9000, c.id + c.after); assert.ok(played(c.make, ...c.args) > 0, c.id); }
        assert.deepEqual(cues(g.sounds, is, structuredClone(is)), [], "an unchanged state is silent");
        if (!k) { moves++; if (!list.length) silent++; }
        was[k] = is;
      });
    }
  }
  if (process.env.SOUNDS) console.log(g.id, { moves, silent, missing: missing() });
  assert.deepEqual(missing(), [], "entries nothing sets off");
});

test("hive: a player who can't move is heard passing, seat 0 too", () => {
  const { sounds } = GAMES.find(g => g.id === "hive"), last = { type: "move", seat: 1, bug: "ant" };
  assert.deepEqual(cues(sounds, { seq: 1 }, { seq: 2, last: { ...last, passed: 0 } }).map(c => c.id), ["move", "passed"]);
  assert.deepEqual(cues(sounds, { seq: 1 }, { seq: 2, last }).map(c => c.id), ["move"]);
});
