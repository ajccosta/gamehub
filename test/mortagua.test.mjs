import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/mortagua/index.js";
import { MAPS } from "../src/games/mortagua/maps.js";
import { ITEMS } from "../src/games/mortagua/art.js";
import { DT, FLOW_MS, DIRS, WEAPONS, WEAPON_KEYS, RANKS, START, UPGRADES, gun, LEVELS, gridOf, advance, stepTo, dirOf, lacks, LATE, EARLY } from "../src/games/mortagua/rules.js";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const input = (at, id, d, f = false, w = null) => ({ t: "in", at, id, d, f, w });

test("every arena is a closed rectangle with gaps to come in by and room for four", () => {
  for (const m of MAPS) {
    const w = m.rows[0].length;
    m.rows.forEach((r, y) => assert.equal(r.length, w, `${m.id} row ${y}`));
    assert.match(m.rows.join(""), /^[#.SP]+$/);
    const g = gridOf(m.id);
    assert.ok(g.spawns.length >= 2 && g.starts.length >= 1, m.id);
    for (const [y, r] of m.rows.entries()) for (const [x, c] of [...r].entries())
      if (x === 0 || y === 0 || x === w - 1 || y === m.rows.length - 1) assert.ok("#S".includes(c), `${m.id} edge ${x},${y}`);
  }
});

test("every weapon and pickup has a picture", () => {
  for (const k of [...WEAPON_KEYS, "health", "ammo"]) assert.ok(ITEMS[k], k);
});

test("a new game: everyone up with a pistol and crates, the first wave on its way", () => {
  const g = game.newGame(players(3), { map: 1 }, 12345);
  assert.equal(g.map, "town");
  assert.equal(g.mode, "coop");
  assert.equal(g.t % FLOW_MS, 0);
  assert.deepEqual(g.robot, [false, false, false]);
  for (const p of g.p) { assert.ok(p.alive); assert.equal(p.w, "pistol"); assert.deepEqual(Object.keys(p.ammo).sort(), ["crate", "pistol"]); }
  assert.equal(game.turnOf(g), -1);
  assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
  // The lobby stores every setting as a number.
  for (const d of game.settings) for (const [v] of d.options(2)) assert.equal(typeof v, "number", d.key);
  const one = game.newGame(players(1), { mode: 1 }, 0);
  assert.equal(one.players.length, 2);
  assert.deepEqual(one.robot, [false, true]);
});

test("a control change waits in the queue and moves the player from its time", () => {
  const g = game.newGame(players(1), {}, 0), x0 = g.p[0].x;
  const g2 = game.act(g, 0, input(g.t + 200, 1, 0), g.t + 100);
  assert.equal(g2.t, g.t, "acting doesn't run the arena on");
  assert.equal(g2.inputs.length, 1);
  assert.equal(game.act(g2, 0, input(g.t + 220, 1, 4), g.t + 100), null, "ids count up");
  const s = advance(g2, g.t + 1200);
  assert.ok(s.p[0].x > x0 + 50, "ran east");
  assert.equal(s.p[0].dir, 0);
  assert.equal(advance(g2, g.t + 200).p[0].x, x0, "not before its time");
  assert.equal(s.inputs.length, 0);
});

test("a change that comes too late or too early counts from the nearest time still open", () => {
  const g = advance(game.newGame(players(2), {}, 0), 10000), at = a => a.inputs.at(-1).at;
  const late = game.act(g, 0, input(g.t - 3000, 1, 0), g.t + 200);
  assert.equal(at(late), g.t, "not before the state");
  assert.equal(at(game.act(g, 0, input(g.t, 1, 0), g.t + 3000)), g.t + 3000 - LATE, "not longer ago than LATE");
  assert.equal(at(game.act(g, 0, input(g.t + 9000, 1, 0), g.t)), g.t + EARLY, "not further ahead than EARLY");
  const next = game.act(game.act(g, 0, input(g.t + 400, 1, 0), g.t + 400), 0, input(g.t + 100, 2, -1), g.t + 420);
  assert.deepEqual(next.inputs.map(a => [a.id, a.at]), [[1, g.t + 400], [2, g.t + 400]], "in the order they were made");
});

test("a change sent again, or heard from another device first, counts once", () => {
  const g = game.newGame(players(2), {}, 0), a = input(200, 5, 0);
  const has = game.act(g, 0, a, 250), folded = advance(has, 1200);
  assert.ok(lacks(g, { ...a, s: 0 }));
  for (const s of [has, folded]) {
    assert.ok(!lacks(s, { ...a, s: 0 }));
    assert.equal(game.act(s, 0, a, 1300), null);
    assert.deepEqual(advance(s, 2000, [{ ...a, s: 0 }]), advance(s, 2000));
  }
  assert.ok(game.act(folded, 1, a, 1300), "each seat counts its own");
  // Heard directly, the arena is already what it will be once the host has the change.
  assert.deepEqual(advance(g, 2000, [{ ...a, s: 0 }]).p, advance(has, 2000).p);
});

test("over a bad connection nobody alive jumps about on either screen, and no control is refused", () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("../tools/netplay.mjs", import.meta.url)),
    "--game", "mortagua", "--net", "bad", "--seconds", "20", "--seeds", "1"], { encoding: "utf8" });
  assert.match(out, /refused 0\.0/);
  const snaps = [...out.matchAll(/self\s+([\d.]+) .*?other\s+([\d.]+) /g)];
  assert.equal(snaps.length, 2, out);
  for (const [, self, other] of snaps) assert.ok(+self <= 6 && +other <= 6, out);   // over a hundred a minute before
});

test("the same state runs on the same on every device", () => {
  let g = game.newGame(players(2), {}, 777);
  g.robot = [true, true];
  const a = advance(g, g.t + 30000), b = stepTo(advance(g, g.t + 11000), g.t + 30000);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test("tick folds in every couple of seconds, behind the clock", () => {
  const g = game.newGame(players(1), {}, 0);
  assert.equal(game.tick(g, g.t + 1500), null);
  const f = game.tick(g, g.t + 5100);
  assert.ok(f && f.t > g.t && f.t <= g.t + 4100 && f.t % FLOW_MS === 0);
});

test("a held trigger keeps the facing while running back", () => {
  const g = game.newGame(players(1), {}, 0);
  let s = game.act(g, 0, input(g.t, 1, 0, true), g.t);
  s = game.act(s, 0, input(g.t + 100, 2, 4, true), g.t);
  const r = advance(s, g.t + 600);
  assert.equal(r.p[0].dir, 0);
  assert.ok(r.p[0].x < g.p[0].x);
});

test("the pistol kills a zombie in front, scores, and a run of kills earns the uzi", () => {
  const g = game.newGame(players(1), {}, 0), p = g.p[0];
  g.wave.nextAt = 1e12;
  for (let k = 0; k < 6; k++) g.foes.push({ k: "zombie", id: k + 1, x: p.x + 60 + k * 2, y: p.y, hp: 1, cool: 0 });
  const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 2500);
  assert.equal(s.foes.length, 0);
  assert.equal(s.p[0].kills, 6);
  assert.ok(s.p[0].score > 60, "the multiplier counts");
  assert.ok("uzi" in s.p[0].ammo);
});

test("zombies find their way round walls to the players and hurt them", () => {
  const g = game.newGame(players(1), { map: 2 }, 0), grid = gridOf("maze");
  g.wave.nextAt = 1e12;
  g.p[0].inv = 0;
  const at = grid.spawns[0];
  g.foes.push({ k: "zombie", id: 1, x: at.x, y: at.y, hp: 1000, cool: 0 });
  const s = advance(g, g.t + 40000);
  assert.ok(s.p[0].deaths > 0 || s.p[0].hp < 100, "it got there");
});

test("crates block the way and barrels burst", () => {
  const g = game.newGame(players(1), {}, 0);
  g.wave.nextAt = 1e12;
  let s = advance(game.act(g, 0, input(g.t, 1, -1, true, "crate"), g.t), g.t + 100);
  assert.equal(s.props.length, 1);
  assert.equal(s.p[0].ammo.crate, WEAPONS.crate.ammo - 1);
  const b = game.newGame(players(1), {}, 0), p = b.p[0];
  b.wave.nextAt = 1e12;
  b.props.push({ k: "barrel", tx: Math.floor(p.x / 16) + 4, ty: Math.floor(p.y / 16), hp: 1, o: 0 });
  b.foes.push({ k: "zombie", id: 1, x: b.props[0].tx * 16 + 8, y: p.y + 14, hp: 50, cool: 0 });
  s = advance(game.act(b, 0, input(b.t, 1, -1, true), b.t), b.t + 300);
  assert.equal(s.props.length, 0);
  assert.equal(s.foes.length, 0, "the blast got the zombie behind");
  assert.ok(s.fx.some(e => e.k === "boom"));
});

test("together, the fallen come back; the game ends when all are down at once", () => {
  const g = game.newGame(players(2), {}, 0);
  g.wave.nextAt = 1e12;
  g.p[0].hp = 0; g.p[0].alive = false; g.p[0].backAt = g.t + 1000;
  const s = advance(g, g.t + 1500);
  assert.ok(s.p[0].alive && !s.done);
  g.p[1].hp = 0; g.p[1].alive = false; g.p[1].backAt = g.t + 1000;
  const e = advance(g, g.t + 100);
  assert.ok(e.done);
  assert.deepEqual(game.result(e).winners, []);
  assert.match(game.result(e).title, /wave/);
});

test("against each other, bullets hit players and the knockout target wins", () => {
  const g = game.newGame(players(2), { mode: 1, frags: 5 }, 0);
  assert.equal(g.frags, 5);
  g.wave.nextAt = 1e12;
  g.p[1].frags = 4; g.p[0].inv = 0; g.p[0].hp = 10;
  Object.assign(g.p[1], { x: g.p[0].x + 40, y: g.p[0].y, dir: 4, inv: 0 });
  const s = advance(game.act(g, 1, input(g.t, 1, -1, true), g.t), g.t + 500);
  assert.ok(s.done);
  assert.deepEqual(game.result(s).winners, [1]);
});

test("a player who leaves hands over to the computer, who plays on", () => {
  const g = game.newGame(players(2), {}, 0);
  const s = game.removePlayer(g, 1, g.t + 3000);
  assert.ok(s.robot[1] && s.players[1].out);
  assert.equal(game.act(s, 1, input(s.t + 20, 1, 0), s.t), null);
  assert.deepEqual(game.ai.levels.map(l => l.id), LEVELS.map(l => l.id));
});

test("eight ways without trigonometry", () => {
  DIRS.forEach(([x, y], i) => assert.equal(dirOf(x, y), i));
  assert.equal(DT * 10, FLOW_MS);
});

// A quiet arena with one player, no waves coming, and `foes` placed relative to the player.
function quiet(n = 1, settings = {}, now = 0) {
  const g = game.newGame(players(n), settings, now);
  g.wave.nextAt = 1e12;
  g.p.forEach(p => { p.inv = 0; });
  return g;
}
const zombie = (g, id, dx, dy = 0, hp = 1) => g.foes.push({ k: "zombie", id, x: g.p[0].x + dx, y: g.p[0].y + dy, hp, cool: 0 });

test("friendly fire: together, a bullet hurts the friend in the way but earns nothing", () => {
  const g = quiet(2);
  Object.assign(g.p[1], { x: g.p[0].x + 30, y: g.p[0].y });
  const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 100);
  assert.ok(s.p[1].hp < 100);
  assert.equal(s.p[0].frags, 0);
  assert.equal(s.p[0].score, 0);
});

test("a hit stuns: a shot zombie stops, and a burnt player stands still for a moment", () => {
  const g = quiet();
  zombie(g, 1, 100, 0, 1000);
  const x = g.foes[0].x;
  const shot = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + DT);
  assert.ok(shot.foes[0].hp < 1000 && shot.foes[0].x === x, "stunned at once");
  const walked = advance(g, g.t + 200);
  assert.ok(walked.foes[0].x < x, "unshot, it walks");
  const h = quiet(), p = h.p[0];
  h.shots.push({ k: "fire", x: p.x + 12, y: p.y - 6, vx: -0.16, vy: 0, o: -1, life: 2000 });
  let s = advance(game.act(h, 0, input(h.t, 1, 0), h.t), h.t + 100);
  assert.ok(s.p[0].hp < 100, "burnt");
  const at = s.p[0].x;
  s = advance(game.act(h, 0, input(h.t, 1, 0), h.t), s.p[0].stunUntil - DT);
  assert.equal(s.p[0].x, at, "stands still while stunned");
  s = advance(game.act(h, 0, input(h.t, 1, 0), h.t), s.p[0].stunUntil + 200);
  assert.ok(s.p[0].x > at, "then runs on");
});

test("a devil stops to throw a burst of three fireballs", () => {
  const g = quiet();
  g.p[0].inv = 1e12;
  g.foes.push({ k: "devil", id: 1, x: g.p[0].x + 170, y: g.p[0].y, hp: 200, cool: 0 });
  const first = advance(g, g.t + 2 * DT).foes[0].x;
  const s = advance(g, g.t + 680);
  assert.equal(s.shots.filter(b => b.k === "fire").length, 3);
  assert.equal(s.foes[0].x, first, "it stood still while throwing");
  assert.ok(advance(g, g.t + 1200).foes[0].x < first, "then walks on");
});

test("a killer whose earned guns are dry gets ammo back from the dead", () => {
  let drops = 0, kills = 0;
  for (let now = 0; now < 8; now++) {
    const g = quiet(1, {}, now * 7919);
    g.p[0].ammo.uzi = 0;
    for (let k = 0; k < 6; k++) zombie(g, k + 1, 60 + k * 2);
    const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 2500);
    kills += s.p[0].kills;
    drops += s.drops.length + s.fx.filter(e => e.k === "pick").length;
    assert.ok(s.drops.every(d => d.k === "ammo"));
  }
  assert.equal(kills, 48);
  assert.ok(drops >= 10, `${drops} drops from ${kills} kills`);
});

test("grenades fly over the dead, mines wait for them, charge packs go off by themselves", () => {
  const g = quiet();
  g.p[0].ammo.grenade = 1;
  zombie(g, 1, 20, 0, 1000);
  let s = advance(game.act(g, 0, input(g.t, 1, -1, true, "grenade"), g.t), g.t + 400);
  assert.equal(s.shots.length, 1, "still flying past the zombie");
  s = advance(game.act(g, 0, input(g.t, 1, -1, true, "grenade"), g.t), g.t + 900);
  assert.ok(s.fx.some(e => e.k === "boom") && s.shots.length === 0);
  const m = quiet(), p = m.p[0];
  m.p[0].ammo.mine = 1;
  s = advance(game.act(m, 0, input(m.t, 1, -1, true, "mine"), m.t), m.t + 100);
  assert.equal(s.props.length, 1);
  const q = s.props[0];
  s.foes.push({ k: "zombie", id: 1, x: q.tx * 16 + 8 + 40, y: q.ty * 16 + 8, hp: 100, cool: 0 });
  Object.assign(s.p[0], { x: p.x - 60 });
  s = stepTo(s, s.t + 3000);
  assert.equal(s.props.length, 0, "stepped on");
  assert.ok(s.foes.length === 0 || s.foes[0].hp < 100);
  const c = quiet();
  c.p[0].ammo.charge = 1;
  s = advance(game.act(c, 0, input(c.t, 1, -1, true, "charge"), c.t), c.t + 100);
  assert.equal(s.props.length, 1);
  s = stepTo(s, s.t + WEAPONS.charge.fuse);
  assert.equal(s.props.length, 0);
  assert.ok(s.p[0].hp < 100, "too close: it hurt its owner");
});

test("the railgun goes through everyone in its way", () => {
  const g = quiet();
  g.p[0].ammo.railgun = 1;
  zombie(g, 1, 40, 0, 100); zombie(g, 2, 80, 0, 100);
  const s = advance(game.act(g, 0, input(g.t, 1, -1, true, "railgun"), g.t), g.t + DT);
  assert.equal(s.foes.length, 0);
  assert.equal(s.p[0].ammo.railgun, 0);
});

test("the ranks alternate upgrades and new weapons, each weapon earned once and upgraded once it is in hand", () => {
  RANKS.forEach((r, n) => {
    assert.ok(n % 2 ? r.weapon : r.up, `rank ${n + 1}`);
    if (r.up) {
      assert.ok(START.includes(r.up) || RANKS.slice(0, n).some(e => e.weapon === r.up), r.up);
      for (const k in r) if (k !== "up") assert.ok(typeof WEAPONS[r.up][k] === "number" && UPGRADES[k], `${r.up}.${k}`);
    }
  });
  for (const k of WEAPON_KEYS) assert.equal(RANKS.filter(r => r.weapon === k).length + START.includes(k), 1, k);
  assert.equal(gun({ rank: 1 }, "pistol").every, WEAPONS.pistol.every * 0.7);
  assert.equal(gun({ rank: 0 }, "pistol").every, WEAPONS.pistol.every);
});

test("a long run climbs the ranks, and the rank stays through a fall", () => {
  const g = quiet();
  for (let k = 0; k < 9; k++) zombie(g, k + 1, 60 + k * 2);
  const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 4000);
  assert.equal(s.p[0].kills, 9);
  assert.equal(s.p[0].rank, 5);
  assert.ok("uzi" in s.p[0].ammo && "shotgun" in s.p[0].ammo && !("barrel" in s.p[0].ammo));
  Object.assign(s.p[0], { alive: false, hp: 0, backAt: s.t + 100 });
  assert.equal(stepTo(s, s.t + 200).p[0].rank, 5);
});

test("first aid heals up to full health and is left lying by whoever has it", () => {
  const box = (p = {}) => {
    const g = quiet(1); Object.assign(g.p[0], p);
    g.drops = [{ k: "health", x: g.p[0].x, y: g.p[0].y, until: 1e12 }];
    return advance(g, g.t + DT);
  };
  const hurt = box({ hp: 90 });
  assert.equal(hurt.p[0].hp, 100); assert.equal(hurt.drops.length, 0);
  const well = box();
  assert.equal(well.p[0].hp, 100); assert.equal(well.drops.length, 1);
});

test("against each other, a mine waits for someone else, and blowing yourself up is no knockout", () => {
  const g = quiet(2, { mode: 1 }), [a, b] = g.p;
  Object.assign(b, { x: a.x + 200 });
  const tx = Math.floor(a.x / 16), ty = Math.floor(a.y / 16);
  g.props = [{ k: "mine", tx, ty, hp: 1, o: 0 }];
  a.hp = b.hp = 1;
  const own = advance(g, g.t + 5 * DT);
  assert.equal(own.props.length, 1, "not under the one who laid it"); assert.ok(own.p[0].alive);
  const other = structuredClone(g); other.props[0].o = 1;
  const s = advance(other, g.t + 5 * DT);
  assert.equal(s.props.length, 0); assert.equal(s.p[0].alive, false);
  assert.deepEqual([s.p[1].frags, s.p[0].frags, s.p[0].deaths], [1, 0, 1]);
  // Their own mine, set off by somebody else, takes them with it.
  const both = structuredClone(g); Object.assign(both.p[1], { x: a.x, y: a.y, inv: 1e12 });
  const boom = advance(both, g.t + 5 * DT);
  assert.equal(boom.p[0].alive, false);
  assert.deepEqual([boom.p[0].frags, boom.p[0].score, boom.p[0].deaths], [0, 0, 1]);
});

test("the multiplier of a run of kills stops at ten", () => {
  const gain = combo => {
    const g = quiet(1); g.props = [];
    Object.assign(g.p[0], { combo, comboAt: g.t, rank: RANKS.length });
    zombie(g, 1, 20);
    const s = advance(game.act(g, 0, input(g.t, 1, -1, true), g.t), g.t + 200);
    assert.equal(s.foes.length, 0);
    return s.p[0].score;
  };
  const one = gain(0);
  assert.ok(one > 0);
  assert.deepEqual([gain(1), gain(8), gain(9), gain(10), gain(30)], [2, 9, 10, 10, 10].map(n => n * one));
});
