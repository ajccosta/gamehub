import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/penacova/index.js";
import { W, NET, NET_H, KEYS, CHARACTERS, STATS, LEVELS, DT, fly, racketAt, SWINGS, stepTo, advance, newGame, bounds } from "../src/games/penacova/rules.js";
import { COURTS, courtOf } from "../src/games/penacova/courts.js";
import { LOOKS, SCENES } from "../src/games/penacova/art.js";
import { SOUNDS } from "../src/games/penacova/sounds.js";
import { frames } from "../src/games/noisy.js";

const two = () => [{ name: "Ana", color: "#00f" }, { name: "Rui", color: "#f00" }];
const copy = g => JSON.parse(JSON.stringify(g));
const START = 100000;
// Two people past the choosing, both Nel (or as given), on the court given.
function begun(settings = {}, c = [0, 0], players = two()) {
  let g = newGame(players, settings, START);
  g.robot.forEach((r, i) => { if (!r) { g = game.act(g, i, { t: "pick", c: c[i] }, START) || g; g = game.act(g, i, { t: "ready" }, START) || g; } });
  return g;
}
// The match run on until `f` holds.
function until(g, f, ms = 60000) {
  const s = copy(g), end = s.t + ms;
  while (!f(s)) { assert.ok(s.t < end, "never happened"); stepTo(s, s.t + DT); }
  return s;
}
const flight = (b, court = COURTS[0], wind = 0) => {
  const s = { by: 0, hits: 0, at: 0, ...b };
  let ms = 0, top = s.y;
  while (s.y > 0 && ms < 9000) { fly(s, court, wind); ms += 5; top = Math.max(top, s.y); }
  return { x: s.x, ms, top, v: Math.hypot(s.vx, s.vy) };
};

test("every table entry has its other half", () => {
  assert.deepEqual(CHARACTERS.map(c => c.id).sort(), Object.keys(LOOKS).sort());
  assert.deepEqual(COURTS.map(c => c.id).sort(), Object.keys(SCENES).sort());
  for (const c of CHARACTERS) for (const k of Object.keys(STATS)) assert.ok(c[k] > .7 && c[k] < 1.4, c.id + " " + k);
  assert.equal(LEVELS.filter(l => l.def).length, 1);
  for (const s of Object.values(SOUNDS)) assert.equal(typeof s.make, "function");
});

test("the shuttle brakes hard and comes down steeply, whatever it was hit with", () => {
  const slow = flight({ x: 60, y: 100, vx: 700, vy: 500 }), fast = flight({ x: 60, y: 100, vx: 1400, vy: 1000 });
  assert.ok(fast.x < slow.x * 1.9, "twice the speed is not twice the way");
  const drop = flight({ x: 60, y: 900, vx: 0, vy: 0 });
  const later = flight({ x: 60, y: 1500, vx: 0, vy: 0 });
  assert.ok(Math.abs(drop.v - later.v) < 12, "it falls no faster from higher up");
});

test("wind carries the shuttle on the hill, and a hall wall gives it back", () => {
  const b = { x: 100, y: 200, vx: 200, vy: 300 };
  assert.ok(flight(b, courtOf("hill"), 100).x > flight(b, courtOf("hill"), 0).x + 10);
  assert.ok(flight(b, courtOf("hill"), -100).x < flight(b, courtOf("hill"), 0).x - 10);
  const hard = { x: 500, y: 200, vx: 900, vy: 100 };
  assert.ok(flight(hard, courtOf("hall")).x < flight(hard, courtOf("river")).x, "the hall's wall is livelier");
  assert.ok(flight(hard, courtOf("river")).x <= W);
});

test("the racket goes from behind over the head to the front", () => {
  const a = racketAt("over", 0), z = racketAt("over", SWINGS.over.keys.at(-1)[0]);
  assert.ok(a.x < z.x && a.uy > 0, "early sends it up");
  assert.ok(z.uy < 0, "last of all sends it down");
});

test("everybody chooses, then the match starts; nobody chooses for long", () => {
  let g = newGame(two(), {}, START);
  assert.equal(g.phase, "pick");
  g = game.act(g, 0, { t: "pick", c: 3 }, START + 100);
  assert.equal(g.c[0], 3);
  g = game.act(g, 0, { t: "ready" }, START + 200);
  assert.equal(game.act(g, 0, { t: "pick", c: 1 }, START + 300), null);
  assert.equal(g.phase, "pick");
  const waited = game.tick(g, START + 60000);
  assert.notEqual(waited.phase, "pick");
  g = game.act(g, 1, { t: "ready" }, START + 400);
  assert.equal(g.phase, "ready");
});

test("a serve goes over the net and nobody answering it loses the point", () => {
  let s = until(begun(), g => g.phase === "serve");
  const server = s.server;
  s = advance(s, s.t + 400, [{ s: server, id: 1, at: s.t + 20, k: KEYS.swing }]);
  s = until(s, g => g.phase === "rally");
  s = until(s, g => g.phase === "point");
  assert.equal(s.score[server], 1);
  assert.ok(server ? s.b.x < NET : s.b.x > NET);
});

test("players stay on their own side, and no jump goes on by itself", () => {
  let s = until(begun(), g => g.phase === "serve");
  s.phase = "rally"; Object.assign(s.b, { x: 290, y: 9000, vx: 0, vy: 0 });   // far from anyone for a while
  s = advance(s, s.t + 3000, [{ s: 0, id: 1, at: s.t, k: KEYS.right | KEYS.jump }, { s: 1, id: 1, at: s.t, k: KEYS.left }]);
  assert.equal(s.p[0].x, bounds(0)[1]);
  assert.equal(s.p[1].x, bounds(1)[0]);
  assert.equal(s.p[0].y, 0);
});

test("a stronger, faster or springier character is", () => {
  const ix = id => CHARACTERS.findIndex(c => c.id === id);
  const run = c => { let s = until(begun({}, [c, 0]), g => g.phase === "serve"); const x = s.p[0].x; return x - advance(s, s.t + 300, [{ s: 0, id: 1, at: s.t, k: KEYS.left }]).p[0].x; };
  assert.ok(run(ix("chispa")) > run(ix("lurdes")));
  const jump = c => { let s = until(begun({}, [c, 0]), g => g.phase === "serve"); return advance(s, s.t + 300, [{ s: 0, id: 1, at: s.t, k: KEYS.jump }]).p[0].y; };
  assert.ok(jump(ix("zita")) > jump(ix("rolo")));
});

test("the same changes give the same match, in whatever steps it is run", () => {
  const g = begun({ court: 2 }, [2, 5], [two()[0], { name: "Bot", ai: { level: "sharp" } }]);
  const keys = Array.from({ length: 60 }, (_, i) => ({ s: 0, id: i + 1, at: g.t + 2400 + i * 260, k: [KEYS.swing, 0, KEYS.left, KEYS.right | KEYS.swing, KEYS.jump, 0][i % 6] }));
  const once = advance(g, g.t + 20000, keys);
  let s = advance(g, g.t + 20, keys);
  for (let t = g.t + 20; t <= g.t + 20000; t += 60) stepTo(s, t);
  stepTo(s, g.t + 20000);
  assert.deepEqual(s, once);
});

test("the host takes each control change once, and junk not at all", () => {
  const g = until(begun(), x => x.phase === "serve"), now = g.t + 200;
  const a = { t: "in", at: g.t + 100, id: 5, k: KEYS.left };
  const h = game.act(g, 0, a, now);
  assert.ok(h);
  assert.equal(h.last[0], 5);
  assert.equal(game.act(h, 0, a, now), null);
  for (const bad of [null, {}, { t: "in" }, { t: "in", at: "x", id: 6, k: 1 }, { t: "in", at: g.t, id: 6, k: 99 }, { t: "in", at: g.t, id: 6.5, k: 1 }, { t: "pick", c: 1 }])
    assert.equal(game.act(h, 0, bad, now), null, JSON.stringify(bad));
  JSON.stringify(h);
});

test("first to the points wins; a cup goes on to the next round only when won", () => {
  const g = begun({ mode: 1, points: 5 }, [1, 0], [two()[0]]);
  assert.ok(g.cup);
  const win = copy(g), lose = copy(g);
  const nearly = (g, seat) => { const s = until(g, x => x.phase === "serve"); s.score[seat] = 4; s.score[1 - seat] = 0; s.b.x = seat ? 100 : 480; s.b.y = 60; s.b.vx = 0; s.b.vy = -100; s.b.by = seat; s.b.hits = 2; s.phase = "rally"; s.p[1 - seat].x = bounds(1 - seat)[seat ? 1 : 0]; s.robot[1 - seat] = false; return s; };
  let s = until(nearly(win, 0), x => x.phase === "next" || x.done);
  assert.equal(s.done, false);
  s = until(s, x => x.phase === "serve");
  assert.equal(s.cup.round, 1);
  assert.deepEqual(s.score, [0, 0]);
  assert.notEqual(s.cup.foes[0], s.cup.foes[1]);
  s = until(nearly(lose, 1), x => x.done);
  const r = game.result(s);
  assert.ok(r.title && !r.winners.length, "the computer is no winner");
});

test("a better computer player wins more", () => {
  const wins = (a, b) => {
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const s = newGame([a, b].map(level => ({ name: level, ai: { level } })), { court: i % 3 }, START + i * 7717);
      s.c = [0, 0];
      const e = until(s, x => x.done, 1200000);
      n += e.winners[0] === 1;
    }
    return n;
  };
  assert.ok(wins("easy", "steady") >= 6);
  assert.ok(wins("steady", "sharp") >= 5);
  assert.ok(wins("sharp", "champion") >= 5);
});

test("whoever leaves loses to the one who stays", () => {
  const g = until(begun(), x => x.phase === "serve");
  const s = game.removePlayer(copy(g), 0, g.t + 40) || g;
  assert.ok(s.done || s.robot[0]);
  if (s.done) assert.deepEqual(s.winners, [1]);
});

test("the net is as high as it is drawn", () => {
  let s = until(begun(), g => g.phase === "serve");
  s.phase = "rally"; Object.assign(s.b, { x: NET - 60, y: NET_H - 30, vx: 500, vy: 0, by: 0, hits: 1 });
  s.p[0].x = 30;
  s = until(s, g => g.phase === "point");
  assert.equal(s.score[1], 1, "into the net is the other's point");
});

test("a match is heard: every hit once, also when a late move shifts its mark", () => {
  const players = two().map(p => ({ ...p, ai: { level: "champion" } }));
  const names = new Map(Object.entries(SOUNDS).map(([k, e]) => [e.make, k])), heard = {};
  let hits = 0;
  for (const c of COURTS.keys()) {
    const s = copy(newGame(players, { court: c }, START + c * 7919));
    const ears = frames(SOUNDS, undefined, { clock: () => s.t, out: make => { const k = names.get(make); heard[k] = (heard[k] || 0) + 1; } });
    let was = 0;
    while (!s.done) {
      stepTo(s, s.t + DT);
      if (s.b) { if (s.b.hits !== was && s.b.hits) hits++; was = s.b.hits; }
      const late = copy(s);
      if (s.t % 60 === 0) for (const e of late.fx) if (e.at + DT <= s.t) e.at += DT;
      ears.hear({}, late);
    }
  }
  assert.equal(heard.hit + (heard.smash || 0), hits);
  for (const k of ["swing", "point", "net", "wall"]) assert.ok(heard[k] > 0, k);
  assert.ok(heard.point <= COURTS.length * 13);
});

test("a cup is for one person, against ever better computers up to the best", () => {
  const levels = level => {
    let g = begun({ mode: 1 }, [0, 0], [two()[0], { name: "C", ai: { level } }]);
    return [0, 1, 2].map(round => {
      if (round) { Object.assign(g, { phase: "next", until: g.t }); g = until(g, x => x.cup.round === round); }
      return LEVELS[g.level[1]].id;
    });
  };
  assert.deepEqual(levels("easy"), ["easy", "steady", "sharp"]);
  assert.deepEqual(levels("sharp"), ["sharp", "champion", "champion"]);
  assert.equal(begun({ mode: 1 }).cup, null, "two people play one match");
});

test("winning the final wins the cup", () => {
  const g = begun({ mode: 1, points: 5 }, [0, 0], [two()[0]]);
  g.cup.round = 2;
  Object.assign(g, { phase: "point", score: [5, 3], until: g.t });
  const s = until(g, x => x.done || x.phase !== "point");
  assert.ok(s.done);
  const r = game.result(s);
  assert.deepEqual(r.winners, [0]); assert.equal(r.title, "The cup is yours!");
});

test("whoever wins the point serves the next one", () => {
  for (const seat of [0, 1]) {
    const g = until(begun(), x => x.phase === "serve");
    g.server = 1 - seat; g.phase = "rally"; g.until = g.t + 1e9;
    Object.assign(g.b, { x: seat ? 100 : W - 100, y: 40, vx: 0, vy: -100, by: seat, hits: 2 });
    const s = until(g, x => x.phase === "serve");
    assert.equal(s.score[seat], 1);
    assert.equal(s.server, seat);
  }
});

test("a server who does nothing serves in the end anyway", () => {
  const g = until(begun(), x => x.phase === "serve"), s = until(g, x => x.phase === "rally", 13000);
  assert.ok(s.t >= g.until, "not before the time for it is up");
  assert.deepEqual([s.b.by, s.b.hits], [g.server, 1]);
});
