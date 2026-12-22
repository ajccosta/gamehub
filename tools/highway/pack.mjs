// Packs what the game exports (see README.md) into the small files the lobby's race setup loads:
//   node pack.mjs <folder with pool/, cars.jsonl and models.jsonl>
// It writes src/games/highway/catalogue.js (the cars and the tracks' names), tracks/ and cars/.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { MAPS, TYPES, SIZES, HILLS, CARS } from "./pool.mjs";

const from = process.argv[2];
const out = new URL("../../src/games/highway/", import.meta.url);
const lines = f => readFileSync(`${from}/${f}`, "utf8").trim().split("\n").map(l => JSON.parse(l));
const r2 = v => Math.round(v * 100) / 100;

// ---- tracks

const STEP = 5, UNIT = .25; // a point every 5 m, to the nearest 25 cm
const CELL = 19.5, PADDING = 2;

// The line as one character a coordinate: how far from the point before, in UNITs. The rounding is
// against where the reader has got to, so it never adds up.
function packLine(points) {
  let x = 0, z = 0, s = "";
  const [x0, z0] = points[0].map(v => Math.round(v / UNIT));
  [x, z] = [x0, z0];
  for (const p of points.slice(1)) {
    const dx = Math.round(p[0] / UNIT) - x, dz = Math.round(p[1] / UNIT) - z;
    if (Math.max(Math.abs(dx), Math.abs(dz)) > 40) throw new Error(`a gap in the line: ${dx}, ${dz}`);
    s += String.fromCharCode(80 + dx, 80 + dz);
    x += dx; z += dz;
  }
  return [x0, z0, s];
}

// The square the map shows, as the game frames it: [left, bottom, side].
function viewOf(points) {
  const cells = i => points.map(p => Math.round(p[i] / CELL));
  const ends = c => [(Math.min(...c) - PADDING - .5) * CELL, (Math.max(...c) + PADDING + .5) * CELL];
  const [x0, x1] = ends(cells(0)), [z0, z1] = ends(cells(1)), side = Math.max(x1 - x0, z1 - z0) * 1.04;
  return [(x0 + x1 - side) / 2, (z0 + z1 - side) / 2, side].map(r2);
}

// "2 chicanes, esse" as {chicane: 2, esse: 1}; what a climb climbs is worked out from its land, and a
// mixed track's list of styles is left out.
function featuresOf(note) {
  const f = {};
  for (const part of note.split(", ").filter(p => p && !p.includes(">") && !p.startsWith("climbs"))) {
    const [, n, what] = /^(\d+ )?(.*?)s?$/.exec(part);
    if (/^figure/.test(what)) f.figure8 = 1; else f[what === "esse" ? "esses" : what] = Number(n || 1);
  }
  return f;
}

function packTrack(t) {
  const all = [];
  for (let i = 0; i < t.line.length; i += 2) all.push([t.line[i], t.line[i + 1]]);
  // An open road starts behind the start line and stops at its end.
  const open = t.gap !== undefined, order = open ? [...all.keys()].slice(t.gap + 1).concat([...all.keys()].slice(0, t.gap + 1)) : [...all.keys()];
  const kept = order.filter((_, i) => i % STEP === 0 || (open && i === order.length - 1));
  const o = { biome: t.biome, length: Math.round(t.length), corners: t.corners, features: featuresOf(t.note), view: viewOf(all),
    line: packLine(kept.map(i => all[i])), origin: [t.originX, t.originZ] };
  if (t.climbHeight) o.slope = [t.climbFrom, t.climbSpan, t.climbHeight, ...t.climbDirection];
  if (t.chicanes?.length) o.chicanes = t.chicanes.map(r2);
  // Bridges: runs of the kept points that are off the ground.
  if (t.lift) {
    const up = kept.map(i => t.lift[i] >= 1), runs = [];
    up.forEach((on, i) => { if (on && !up[i - 1]) runs.push([i, i]); if (on) runs.at(-1)[1] = i; });
    if (runs.length) o.bridges = runs;
  }
  if (open) {
    const [a, b] = [all[t.finish - 1], all[t.finish]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    o.finish = [...b, (b[0] - a[0]) / d, (b[1] - a[1]) / d].map(r2);
  }
  // A climb's own land: heights on a grid over the view, two characters each, from its lowest point up.
  if (t.ground) {
    const low = Math.min(...t.ground), unit = Math.max((Math.max(...t.ground) - low) / 8099, 1e-6);
    o.climb = Math.round(t.climb);
    o.ground = [r2(low), Number(unit.toPrecision(6)), t.ground.map(h => { const v = Math.round((h - low) / unit); return String.fromCharCode(35 + Math.floor(v / 90), 35 + v % 90); }).join("")];
  }
  return o;
}

for (const d of ["tracks/", "cars/"]) { rmSync(new URL(d, out), { recursive: true, force: true }); mkdirSync(new URL(d, out)); }
const seeds = {};
for (const type of TYPES) for (const size of SIZES) for (const hills of type === "climb" ? HILLS : [60]) {
  const list = MAPS.map(([word]) => {
    const [t] = lines(`pool/${type}-${size}-${hills}-${word}.json`);
    seeds[word] = t.seed;
    return packTrack(t);
  });
  writeFileSync(new URL(`tracks/${type}-${size}${type === "climb" ? `-${hills}` : ""}.json`, out), `[\n${list.map(t => JSON.stringify(t)).join(",\n")}\n]\n`);
}

// ---- cars

const SHINE = { Glass: .9, Paint: .7, Hub: .8, Rim: .7, Chrome: 1, Headlight: .5, Taillight: .5, Livery: .6, Stripe: .6 };
const b64 = a => Buffer.from(a.buffer).toString("base64");

function packModel(parts) {
  const groups = new Map(), at = [], normal = [], seen = new Map();
  for (const g of parts.flatMap(p => p.groups)) {
    const m = groups.get(g.material) || { material: g.material, colour: g.colour.map(r2), glow: g.glow ? 1 : 0, shine: SHINE[g.material] || .1, index: [] };
    groups.set(g.material, m);
    for (let i = 0; i < g.at.length; i += 3) {
      const p = g.at.slice(i, i + 3).map(v => Math.round(v * 5000)), n = g.normal.slice(i, i + 3).map(v => Math.round(v * 127)), key = [...p, ...n].join();
      if (!seen.has(key)) { seen.set(key, at.length / 3); at.push(...p); normal.push(...n); }
      m.index.push(seen.get(key));
    }
  }
  const list = [...groups.values()];
  return { groups: list.map(({ index, ...g }) => ({ ...g, count: index.length })), at: b64(Int16Array.from(at)), normal: b64(Int8Array.from(normal)),
    index: b64(Uint16Array.from(list.flatMap(g => g.index))) };
}

const specs = new Map(lines("cars.jsonl").map(c => [c.id, c])), models = new Map(lines("models.jsonl").map(c => [c.id, c.parts]));
const cars = CARS.map(id => {
  const { parts, ...spec } = specs.get(id);
  writeFileSync(new URL(`cars/${id}.json`, out), JSON.stringify(packModel(models.get(id) || parts)) + "\n");
  return spec;
});
if (specs.size !== CARS.length) console.warn(`the game has ${specs.size} cars, the lobby ${CARS.length}: ${[...specs.keys()]}`);

// The texts for a player go through msg(), so the translation check (tools/i18n.mjs) finds them.
const rows = (list, texts = []) => list.map(x => `  {${Object.entries(x).map(([k, v]) => `"${k}":${texts.includes(k) ? `msg(${JSON.stringify(v)})` : JSON.stringify(v)}`)}},`).join("\n");
writeFileSync(new URL("catalogue.js", out), `// Made by tools/highway from the game's own code; change it there, not here.
import { scope } from "../../i18n.js";

const { msg } = scope("highway");

// ratings: speed, acceleration, handling, grip, brakes, off-road, 0 to 1 as in the game's garage.
export const CARS = [
${rows(cars, ["name", "blurb"])}
];

// The tracks to pick from: a name, and the game's seed for it (what typing the name there gives).
export const MAPS = [
${rows(MAPS.map(([word, name]) => ({ name, seed: seeds[word] })))}
];
`);
