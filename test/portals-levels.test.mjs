// Every chamber of Portals: that it can be solved by all of its players, and not by fewer.
import test from "node:test";
import assert from "node:assert/strict";
import { SETS, CHAMBERS } from "../src/games/portals/chambers.js";
import { track, SETTLE } from "../src/games/portals/solutions.js";
import { DT, PHW, PHH, CHW, CHH, PORTAL_HALF, spawnBody, enterChamber, stepTo } from "../src/games/portals/physics.js";
import { search, fewer, G, cell } from "./portals-prover.mjs";
import { onFoot } from "./portals-reach.mjs";

// Chambers with too many positions to look through with everyone in them, which only checks the search itself.
const BIG = new Set(["3-window", "3-finale", "4-mirror", "4-weight", "4-lifeguard", "4-towers", "4-count", "4-both", "4-finale"]);
const teams = CHAMBERS.filter(ch => ch.players > 1);
const seats = n => Array.from({ length: n }, (_, i) => i);

test("portals: the sets are for one to four players and big enough, and every chamber has its own id", () => {
  assert.deepEqual(SETS.map((set, i) => set.every(ch => ch.players === i + 1 && ch.way.length === i + 1)), [true, true, true, true]);
  assert.ok(SETS[0].length >= 20 && SETS.slice(1).every(set => set.length >= 12));
  assert.equal(new Set(CHAMBERS.map(ch => ch.id)).size, CHAMBERS.length);
});

test("portals: chambers are put together properly", () => {
  const inside = (x, y, hw, hh, r) => x + hw - .1 > r.x && x - hw + .1 < r.x + r.w && y + hh - .1 > r.y && y - hh + .1 < r.y + r.h;
  for (const ch of CHAMBERS) {
    const rects = [...ch.solids, ...ch.gates];
    const stands = (x, y, half) => ch.solids.some(r => Math.abs(r.y - y) < .1 && r.x <= x - half && r.x + r.w >= x + half);
    for (const s of seats(ch.players)) { const b = spawnBody(ch, s); assert.ok(!rects.some(r => inside(b.x, b.y, PHW, PHH, r)), `${ch.id}: player ${s} starts inside something`); }
    for (const c of ch.cubes) assert.ok(!rects.some(r => inside(c.x, c.y, CHW, CHH, r)), `${ch.id}: a cube starts inside something`);
    for (const b of ch.buttons) assert.ok(stands(b.x, b.y, 8), `${ch.id}: button ${b.id} floats`);
    assert.ok(stands(ch.exit.x, ch.exit.y, 10), `${ch.id}: the exit floats`);
    for (const p of ch.panels) {
      assert.ok(Math.hypot(p.x2 - p.x1, p.y2 - p.y1) >= PORTAL_HALF * 2, `${ch.id}: a panel is too short`);
      const backed = r => p.nx ? (p.nx > 0 ? r.x + r.w : r.x) === p.x1 && r.y <= p.y1 && r.y + r.h >= p.y2 : (p.ny < 0 ? r.y : r.y + r.h) === p.y1 && r.x <= p.x1 && r.x + r.w >= p.x2;
      assert.ok(ch.solids.some(backed), `${ch.id}: a panel isn't on a wall`);
    }
    const ids = [...ch.buttons, ...ch.receivers].map(b => b.id), used = new Set([...ch.exit.req, ...ch.gates.flatMap(g => g.by.flat())]);
    assert.deepEqual([...ids].sort(), [...used].sort(), `${ch.id}: what there is to turn on and what it is for`);
  }
});

for (const [i, ch] of CHAMBERS.entries()) test(`portals: ${ch.id} can be solved by ${ch.players}`, () => assert.ok(track(i).solved));

for (const ch of SETS[0]) test(`portals: ${ch.id} needs portals`, () => {
  // The search lets a thrown cube slip past the field here, so this one goes by a flood of where feet and cubes can get.
  if (ch.id === "1-field") { const foot = onFoot(ch, 1); return assert.ok(!foot.exit || foot.missing.length); }
  assert.equal(search({ ...ch, panels: [] }, [0]).won, false);
});

// The search looks through everything fewer players can do, with bodies a little smaller and jumps a little
// higher than in play, so "no" is a proof as far as its model of the rules goes; the next test checks the model.
for (const ch of teams) test(`portals: ${ch.id} can't be solved by fewer than ${ch.players}`, () => {
  const f = fewer(ch, { limit: 1e6 });
  assert.equal(f.won, false, f.gaveUp ? "too much to look through" : `by ${f.ranks}`);
  if (!BIG.has(ch.id)) assert.equal(search(ch, seats(ch.players), { limit: 6e4 }).won, true, "the search can't find the way out for everyone either");
});

// Real play with one player short: a stretch of the recorded way, then anything at all.
for (const ch of teams) test(`portals: ${ch.id}, played with one missing, stays where the search says`, () => {
  const i = CHAMBERS.indexOf(ch), who = seats(ch.players - 1), { been } = search(ch, who), way = track(i).inputs;
  const near = ({ x, y }) => [-1, 0, 1].some(a => [-1, 0, 1].some(b => been[cell(Math.round(x / G) + a, Math.round(y / G) + b)]));
  for (let game = 0; game < 6; game++) {
    let seed = game * 7919 + i * 31 + 1, id = 0;
    const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const g = { players: who.map(() => ({})), chambers: [i], chamber: 0, cleared: [], t: 0, k: 0, inputs: [], ids: who.map(() => 0), fx: [], shots: 0, transits: 0, done: false };
    enterChamber(g);
    stepTo(g, SETTLE * DT);
    const parts = who.map(() => Math.floor(rnd() * ch.players)), script = rnd() * 400;
    const press = (s, a) => g.inputs.push({ ...a, s, id: ++id, at: g.t + DT });
    for (let k = 0; k < 2000; k++) {
      for (const s of who) {
        if (k < script) { for (const { k: at, ...a } of way) if (at === k && a.s === parts[s]) press(s, a); continue; }
        const r = rnd();
        if (r < .03) press(s, { do: "move", m: Math.floor(rnd() * 3) - 1 });
        else if (r < .06) press(s, { do: "jump" });
        else if (r < .07) press(s, { do: "grab" });
        else if (r < .09 && ch.panels.length) {
          const p = ch.panels[Math.floor(rnd() * ch.panels.length)], f = rnd();
          press(s, { do: "portal", slot: rnd() < .5 ? 0 : 1, x: p.x1 + (p.x2 - p.x1) * f, y: p.y1 + (p.y2 - p.y1) * f });
        }
      }
      stepTo(g, g.t + DT);
      assert.ok(!g.done, "solved it");
      for (const b of g.bodies) assert.ok(near(b), `game ${game}, step ${k}: at ${b.x}, ${b.y}, which the search calls out of reach`);
    }
  }
});
