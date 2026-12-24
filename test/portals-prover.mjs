// Can this many players finish a Portals chamber at all? A search through everything they could do
// together, on a simplified chamber that always errs on the side of "they can": bodies are thinner,
// jumps higher and longer, shots squeeze past corners, and a button on a timer never lets go. So when
// the search ends without finding a way out, there is none in the game either. (When it does find
// one, that proves nothing: the recorded solutions do that.)
//
// Where a player can be is cut up into nodes: stretches of floor, buttons, the way out, doorways,
// fields, and just out of a portal. A state is everyone's node, open portals and cube, where the loose
// cubes lie, and which switches have been thrown. Buttons, doors and lasers follow from that.
import { W, H } from "../src/games/portals/chambers.js";
import {
  GRAVITY, JUMP_V, RUN_V, PROPEL_V, MAX_SPEED, COYOTE_MS, PHW, PHH, CHW, CHH, GRAB_REACH, BUTTON_HALF, PAD_HALF, PORTAL_HALF,
  GATE_KINDS, gateOn, buttonKind, walls, raycast, spawnBody,
} from "../src/games/portals/physics.js";

export const G = 2, NX = W / G + 1, NY = H / G + 1, CELLS = NX * NY;
export const cell = (i, j) => j * NX + i;
export const SLACK = 3, LIFT = 6;     // how much smaller bodies are, and how much higher they get, than in play
const X = c => (c % NX) * G, Y = c => Math.floor(c / NX) * G, row = c => Math.floor(c / NX);

export const freeCells = (rects, hw, hh) => {
  const free = new Uint8Array(CELLS).fill(1), sw = hw - SLACK, sh = hh - SLACK;
  for (const r of rects) {
    for (let j = Math.max(0, Math.ceil((r.y - sh) / G)); j < NY && j * G < r.y + r.h + sh; j++) {
      for (let i = Math.max(0, Math.ceil((r.x - sw) / G)); i < NX && i * G < r.x + r.w + sw; i++) {
        if (i * G > r.x - sw && j * G > r.y - sh) free[cell(i, j)] = 0;
      }
    }
  }
  return free;
};

/** All cells a body gets to that leaves row j0 from `from` at launch speed v and moves at most vmax. */
export function flight(free, from, j0, v, vmax, extra, into, stop) {
  const dt = G / vmax, rows = Math.ceil(MAX_SPEED * dt / G) + 1;
  let now = new Uint8Array(CELLS), next = new Uint8Array(CELLS), some = true;
  for (const c of from) { now[c] = 1; into[c] = 1; }
  const upDown = (on, out) => {
    out.set(on);
    for (let i = 0; i < NX; i++) for (let d = NX; d >= -NX; d -= 2 * NX) {
      let left = 0;
      for (let n = 0, c = d > 0 ? i : i + CELLS - NX; n < NY; n++, c += d) {
        left = on[c] ? rows + 1 : free[c] ? left - 1 : 0;
        if (left > 0) out[c] = 1;
      }
    }
  };
  for (let time = 0; some; time += dt) {
    // Anyone may leave late (coyote time), so the arc is the best of every start up to `extra` ms.
    const up = Math.max(0, time - extra);
    const rise = time <= v / GRAVITY + extra ? v * v / 2 / GRAVITY : v * up - GRAVITY * up * up / 2;
    const top = Math.max(0, Math.ceil((j0 * G - rise - LIFT) / G));
    if (top >= NY) break;
    // Up or down first, then along, then up or down again: any order a real path could take.
    upDown(now, next);
    now.set(next);
    for (let c = 1; c < CELLS - 1; c++) if (next[c]) { if (free[c - 1]) now[c - 1] = 1; if (free[c + 1]) now[c + 1] = 1; }
    upDown(now, next);
    [now, next] = [next, now];
    some = false;
    now.fill(0, 0, top * NX);
    for (let c = top * NX; c < CELLS; c++) if (now[c]) {
      into[c] = 1;
      if (stop && stop[c]) now[c] = 0; else some = true;
    }
  }
}

// Does the straight line between two points miss all the steel (given a pixel thinner)?
function sees(rects, fields, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  for (const r of rects) {
    let lo = 0, hi = 0.999;
    if (Math.abs(dx) < 1e-9) { if (x0 <= r.x + 1 || x0 >= r.x + r.w - 1) continue; } else {
      const a = (r.x + 1 - x0) / dx, b = (r.x + r.w - 1 - x0) / dx;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    if (Math.abs(dy) < 1e-9) { if (y0 <= r.y + 1 || y0 >= r.y + r.h - 1) continue; } else {
      const a = (r.y + 1 - y0) / dy, b = (r.y + r.h - 1 - y0) / dy;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    if (lo < hi) return false;
  }
  for (const f of fields) {
    if ((x0 - f.x) * (x1 - f.x) >= 0) continue;
    const y = y0 + dy * (f.x - x0) / dx;
    if (y > f.y1 + (f.top ? -3 : 1) && y < f.y2 + (f.bottom ? 3 : -1)) return false;
  }
  return true;
}

// The joints between pieces that touch, so that making them thinner opens no cracks to shoot through.
const joints = rects => rects.flatMap((a, i) => rects.slice(i + 1).flatMap(b => {
  const x1 = Math.max(a.x, b.x), x2 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.max(a.y, b.y), y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 < x1 || y2 < y1 || (x2 - x1 < 3 && y2 - y1 < 3)) return [];
  return [x2 - x1 < y2 - y1 ? { x: x1 - 2, y: y1 - 1, w: x2 - x1 + 4, h: y2 - y1 + 2 } : { x: x1 - 1, y: y1 - 2, w: x2 - x1 + 2, h: y2 - y1 + 4 }];
}));

const length = p => Math.hypot(p.x2 - p.x1, p.y2 - p.y1);

/** What a chamber looks like to the search: its nodes, and what each leads to for every state of its gates. */
function model(ch) {
  const P = ch.panels.length, gates = ch.gates;
  const gel = kind => ch.gels.filter(l => l.kind === kind);
  const floorP = ch.panels.some(p => p.ny < 0), ceilP = ch.panels.some(p => p.ny > 0);
  const fast = floorP || ch.pads.length > 0 || gel("speed").length > 0 || (ceilP && gel("bounce").length > 0);
  const outV = fast ? MAX_SPEED : ceilP ? 0.2 : JUMP_V, outX = fast ? MAX_SPEED : ceilP ? 0.2 : RUN_V;

  // ---- the chamber with some gates there and others not, as bits
  const worlds = new Map();
  const world = bits => {
    let w = worlds.get(bits);
    if (w) return w;
    const there = gates.filter((d, i) => bits >> i & 1 || !d.by.length), blocks = there.filter(d => GATE_KINDS[d.kind].blocks);
    const opaque = [...ch.solids, ...blocks], bars = there.filter(d => !blocks.includes(d));
    const rects = walls({ ...ch, solids: opaque, bars });
    w = { bits, opaque, rects, ch: { ...ch, solids: opaque, bars }, hops: new Map(), vis: [], grabs: new Map(), lit: new Map() };
    const goo = ch.goo.map(r => ({ x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h }));
    for (const [who, hw, hh] of [["man", PHW, PHH], ["box", CHW, CHH]]) {
      const solid = freeCells(rects, hw, hh), wet = freeCells(goo, hw, hh);
      w[who] = { solid, free: solid, wet };
    }
    worlds.set(bits, w);
    return w;
  };
  const allDoors = gates.reduce((n, d, i) => GATE_KINDS[d.kind].blocks ? n | 1 << i : n, 0);
  const allGates = (1 << gates.length) - 1;
  const shutters = gates.reduce((n, d, i) => GATE_KINDS[d.kind].there(false) ? n | 1 << i : n, 0);

  // Where a field ends in steel there is no way round its end.
  const inSteel = (x, y) => ch.solids.some(r => x > r.x && x < r.x + r.w && y >= r.y && y <= r.y + r.h);
  const fields = ch.fizzlers.map(f => ({ ...f, top: inSteel(f.x, f.y1 - 1), bottom: inSteel(f.x, f.y2 + 1) }));

  // Two fields side by side that nobody fits between are one thick one.
  const curtains = [];
  for (const f of [...ch.fizzlers].sort((a, b) => a.x - b.x)) {
    const q = curtains.find(q => q.y1 === f.y1 && q.y2 === f.y2 && f.x - q.x - q.half <= PHW * 2);
    if (q) Object.assign(q, { half: (f.x - q.x + q.half) / 2, x: (f.x + q.x - q.half) / 2 }); else curtains.push({ ...f, half: 0 });
  }

  // ---- what is special about each cell, for a player's body and for a cube's
  const marks = (who, hw, hh) => {
    const at = new Int32Array(CELLS).fill(-1), names = [];
    const mark = (name, test) => {
      const k = names.push(name) - 1;
      for (let c = 0; c < CELLS; c++) if (test(X(c), Y(c))) {
        if (at[c] >= 0 && world(0)[who].solid[c]) throw new Error(`${ch.id}: ${JSON.stringify(names[at[c]])} and ${JSON.stringify(name)} are too close at ${X(c)},${Y(c)}`);
        if (at[c] < 0) at[c] = k;
      }
    };
    curtains.forEach((f, i) => mark({ kind: "field", i }, (x, y) => Math.abs(x - f.x) <= f.half + hw - SLACK + 1 && y + hh - SLACK > f.y1 && y - hh + SLACK < f.y2));
    gates.forEach((d, i) => { const only = freeCells([d], hw, hh); mark({ kind: "gate", i }, (x, y) => !only[cell(x / G, y / G)]); });
    ch.buttons.forEach((b, i) => {
      if (who === "man" || buttonKind(b).cubes) mark({ kind: "button", i }, (x, y) => Math.abs(x - b.x) <= BUTTON_HALF + 2 && Math.abs(y + hh - b.y) <= 4 + SLACK);
    });
    if (who === "man") mark({ kind: "exit" }, (x, y) => x >= ch.exit.x - 14 - SLACK && x <= ch.exit.x + 20 + SLACK && Math.abs(y + hh - ch.exit.y) <= 16 + SLACK);
    return { at, names };
  };

  // ---- nodes
  const kinds = {};
  for (const [who, hw, hh] of [["man", PHW, PHH], ["box", CHW, CHH]]) {
    const { at, names } = marks(who, hw, hh), nodes = [];
    const add = n => { nodes.push(n); return nodes.length - 1; };
    const stand = new Uint8Array(CELLS);
    for (const bits of [shutters, allGates, 0]) {
      const { solid } = world(bits)[who];
      for (let c = 0; c < CELLS; c++) if (solid[c] && (c + NX >= CELLS || !solid[c + NX])) stand[c] = 1;
    }
    const on = (list, c, dy) => list.some(l => X(c) >= l.x1 - 8 && X(c) <= l.x2 + 8 && Math.abs(Y(c) + hh - l.y) <= dy);
    const sig = c => `${at[c]},${on(gel("bounce"), c, 8)},${on(gel("speed"), c, 8)},${ch.pads.findIndex(p => Math.abs(p.x - X(c)) <= PAD_HALF + 2 && Math.abs(Y(c) + hh - p.y) <= 6)}`;
    const ofCell = new Int32Array(CELLS).fill(-1), byMark = names.map(() => []);
    for (let c = 0; c < CELLS; c++) if (stand[c]) {
      const s = sig(c), before = c % NX ? ofCell[c - 1] : -1;
      if (before >= 0 && nodes[before].sig === s) { ofCell[c] = before; nodes[before].cells.push(c); continue; }
      const [mark, bounce, speed, pad] = s.split(",");
      ofCell[c] = add({ sig: s, cells: [c], mark: +mark, bounce: bounce === "true", speed: speed === "true", pad: +pad, kind: "floor", rows: [row(c)] });
    }
    // Whoever touches a field has no portals until they are clear of it, on one side or the other.
    const isField = n => who === "man" && n.mark >= 0 && names[n.mark].kind === "field";
    const sides = n => { n.side = -1; return add({ ...n, side: 1 }); };
    for (const n of [...nodes]) if (isField(n)) sides(n);
    // Everything standing on one button, or at the way out, is one node; so is touching it in the air.
    nodes.forEach((n, k) => { if (n.mark >= 0) byMark[n.mark].push(k); });
    // Whoever leaves a button lets go of it first, and what it held open shuts, before they get anywhere.
    const off = names.map((name, m) => {
      const cells = byMark[m].flatMap(n => nodes[n].cells);
      return who === "man" && name.kind === "button" && cells.length ? add({ kind: "off", cells, mark: -1, rows: [Math.min(...cells.map(row))] }) : -1;
    });
    // In the air in a doorway or a field: one node for each height it may have been jumped at from.
    const outRow = p => Math.floor((p.nx ? Math.min(p.y1, p.y2) + PORTAL_HALF : p.ny > 0 ? p.y1 + hh : p.y1 - hh) / G);
    const levels = [...new Set([...nodes.map(n => n.rows[0]), ...ch.panels.map(outRow)])];
    const flips = name => name.kind === "gate" && (gates.length > 1 || !GATE_KINDS[gates[name.i].kind].there(false));
    // Whoever only jumped into it goes no higher than a jump; out of a portal, off a pad or gel, they may be fast.
    const air = names.map((name, m) => name.kind !== "field" && !flips(name) ? [] : levels.flatMap(j => [false, true].flatMap(quick => [false, true].map(low => {
      const v = !quick ? JUMP_V : fast ? MAX_SPEED : outV, top = j - Math.ceil((v * v / 2 / GRAVITY + LIFT) / G);
      const cells = [];
      // Or they fell into it, from higher up.
      for (let c = low ? (j + 1) * NX : Math.max(0, top) * NX; c < (low ? CELLS : (j + 1) * NX); c++) if (at[c] === m) cells.push(c);
      if (!cells.length) return [];
      const k = add({ kind: "air", cells, mark: m, rows: [low ? row(cells[0]) : j], quick,
        // Below the ledge they jumped from, and too late to jump: they can only be on their way down.
        falling: who === "man" && low && !quick && row(cells[0]) > j + 2 });
      return isField(nodes[k]) ? [{ j, k, quick, low }, { j, k: sides(nodes[k]), quick, low }] : [{ j, k, quick, low }];
    }))).flat());
    const out = ch.panels.map((p, i) => {
      const cells = [], lo = Math.min(p.y1, p.y2), hi = Math.max(p.y1, p.y2), x0 = Math.min(p.x1, p.x2), x1 = Math.max(p.x1, p.x2);
      for (let c = 0; c < CELLS; c++) {
        const x = X(c), y = Y(c), d = (x - p.x1) * p.nx + (y - p.y1) * p.ny;
        const n = p.nx ? hw : hh;
        if (d < 0 || d > n + 5) continue;
        if (p.nx ? y >= lo + PORTAL_HALF - 3 && y <= hi - PORTAL_HALF + 3 : x >= x0 + PORTAL_HALF - 3 && x <= x1 - PORTAL_HALF + 3) cells.push(c);
      }
      return add({ kind: "out", panel: i, cells, mark: -1, rows: [outRow(p)] });
    });
    const touch = ch.panels.map(p => {
      const t = new Uint8Array(CELLS), nh = p.nx ? hw : hh;
      for (let c = 0; c < CELLS; c++) {
        const d = (X(c) - p.x1) * p.nx + (Y(c) - p.y1) * p.ny, along = p.nx ? [Y(c), p.y1, p.y2] : [X(c), p.x1, p.x2];
        if (d >= -nh - 4 && d <= nh + 2.5 && along[0] >= Math.min(along[1], along[2]) - 3 && along[0] <= Math.max(along[1], along[2]) + 3) t[c] = 1;
      }
      return t;
    });
    kinds[who] = { levels, hw, hh, at, names, nodes, ofCell, byMark, off, air, out, touch, stand, add };
  }
  const man = kinds.man, box = kinds.box;

  // ---- where a body starting out from a node can get to in one go
  const settle = (w, who, cells) => {
    // Something may have just shut on them: they are pushed out to one side of it.
    const { solid } = w[who], bare = world(0)[who].solid, out = new Set();
    for (const c of cells) {
      if (solid[c]) { out.add(c); continue; }
      if (!bare[c]) continue;
      for (const [d, most] of [[1, 8], [-1, 8], [NX, 8], [-NX, 8]]) {
        for (let n = 1, e = c + d; n <= most && e >= 0 && e < CELLS; n++, e += d) if (solid[e]) { out.add(e); break; }
      }
    }
    return [...out];
  };
  const launchOf = (n, who) => {
    const list = [];
    const run = who === "box" ? [JUMP_V + 0.03, RUN_V + 0.05] : [JUMP_V, fast ? MAX_SPEED * 0.8 : RUN_V];
    if (n.falling) return [[0, run[1]]];
    if (n.kind === "out") list.push([Math.max(outV, run[0]), Math.max(outX, run[1])]);
    else list.push(run);
    if (n.quick) list.push(fast ? [MAX_SPEED, MAX_SPEED] : [Math.max(outV, run[0]), Math.max(outX, run[1])]);
    if (n.bounce) list.push([MAX_SPEED, run[1]]);
    if (n.speed) list.push([JUMP_V, PROPEL_V]);
    if (n.pad >= 0) { const p = ch.pads[n.pad]; list.push([Math.abs(p.vy), Math.max(Math.abs(p.vx), RUN_V)]); }
    return list;
  };
  const fieldStop = {};
  for (const who of ["man", "box"]) {
    const k = kinds[who];
    fieldStop[who] = Uint8Array.from(k.at, m => m >= 0 && k.names[m].kind === "field" ? 1 : 0);
  }
  const read = (w, who, seen) => {
    const k = kinds[who], nodes = new Set();
    let touch = 0, vis = 0, wet = false;
    const { wet: dry, solid } = w[who];
    for (let c = 0; c < CELLS; c++) if (seen[c]) {
      if (!dry[c]) { wet = true; continue; }
      if (k.at[c] >= 0) {
        const m = k.at[c];
        for (const n of k.byMark[m]) if (Math.abs(k.nodes[n].rows[0] - row(c)) < 14) nodes.add(n);
      }
      if (c + NX >= CELLS || !solid[c + NX]) { if (k.ofCell[c] >= 0) nodes.add(k.ofCell[c]); }
      for (let p = 0; p < P; p++) if (k.touch[p][c]) touch |= 1 << p;
    }
    if (who === "man") for (let p = 0; p < P; p++) { const v = seePanel(w, p); for (let c = 0; c < CELLS; c++) if (seen[c] && v[c] && !fieldStop.man[c]) { vis |= 1 << p; break; } }
    return { nodes, touch, vis, wet, seen };
  };
  // From which cells can a portal be put on this panel?
  const seePanel = (w, p) => {
    if (w.vis[p]) return w.vis[p];
    const key = w.bits & allDoors, base = world(key);
    if (base !== w) return w.vis[p] = seePanel(base, p);
    const v = new Uint8Array(CELLS), q = ch.panels[p], len = length(q), ux = (q.x2 - q.x1) / len, uy = (q.y2 - q.y1) / len;
    if (len < PORTAL_HALF * 2 - 0.5) return w.vis[p] = v;
    const spots = [];
    for (let d = 1; d < len; d += 3) spots.push([q.x1 + ux * d + q.nx * 0.5, q.y1 + uy * d + q.ny * 0.5]);
    const near = [...w.opaque, ...joints(w.opaque)];
    let last = 0;
    for (let c = 0; c < CELLS; c++) {
      if (!w.man.solid[c] && !world(0).man.solid[c]) continue;
      const x = X(c);
      for (const y of [Y(c) - 2, Y(c) - 5]) {
        if (v[c] || (x - q.x1) * q.nx + (y - q.y1) * q.ny <= 0.5) continue;
        for (let n = 0; n < spots.length; n++) {
          const s = (last + n) % spots.length;
          if (sees(near, fields, x, y, spots[s][0], spots[s][1])) { v[c] = 1; last = s; break; }
        }
      }
    }
    return w.vis[p] = v;
  };

  const fly = (w, who, k, more = 0) => {
    const kind = kinds[who], n = kind.nodes[k], seen = new Uint8Array(CELLS);
    let from = settle(w, who, n.cells);
    if (more) {
      // Let go of by a player standing here: out in front of them, or anywhere on the way.
      const wide = new Set();
      for (const c of from) for (const e of [-1, 1]) for (let d = 0; d <= 7; d++) { const s = c + d * e; if (row(s) !== row(c) || !w[who].solid[s]) break; wide.add(s); }
      from = [...wide];
    }
    const mine = n.mark >= 0 && kind.names[n.mark].kind === "field" ? n.mark : -1;
    const stop = mine < 0 ? fieldStop[who] : Uint8Array.from(fieldStop[who], (v, c) => v && kind.at[c] !== mine ? 1 : 0);
    let free = w[who].solid;
    if (n.side) {
      const line = curtains[kind.names[mine].i].x, over = c => kind.at[c] === mine && (X(c) - line) * n.side < -1;
      free = Uint8Array.from(free, (v, c) => v && !over(c) ? 1 : 0);
      from = [...new Set(from.map(c => {
        if (!over(c)) return c;
        let e = c;
        while (over(e)) e += n.side;
        for (let up = 0; up < 16 && e >= 0 && !free[e]; up++) e -= NX;
        return e;
      }))].filter(c => c >= 0 && free[c]);
    }
    if (n.falling) { const top = Math.min(n.rows[0], ...from.map(row)); free = Uint8Array.from(free, (v, c) => v && row(c) >= top ? 1 : 0); }
    // Goo ends a flight too.
    const end = Uint8Array.from(stop, (v, c) => v || !w[who].wet[c] ? 1 : 0);
    for (const [v, vx] of launchOf(n, who)) flight(free, from, n.rows[0], v, vx, COYOTE_MS + 32, seen, end);
    const r = read(w, who, seen);
    // The nearest height it may count as leaving from: the same one or above.
    const level = Math.max(...kind.levels.filter(j => j <= n.rows[0]));
    kind.names.forEach((name, m) => {
      if (m === mine) return;
      const quick = (n.quick || n.kind === "out" || n.bounce || n.pad >= 0);
      for (const low of [false, true]) {
        const a = kind.air[m].filter(q => q.j === level && q.quick === !!quick && q.low === low);
        if (a.length && seen.some((s, c) => s && kind.at[c] === m && row(c) > level === low)) a.forEach(q => r.nodes.add(q.k));
      }
    });
    r.nodes.delete(k);
    return r;
  };
  return { raw: new Map(), ch, P, gates, world, allDoors, shutters, allGates, man, box, fly, fast, seePanel, settle, fieldStop, read, kinds };
}

const models = new WeakMap();
/** Search for a way out for players starting at these places in the row. `plan` says how, if there is one. */
export function search(ch, ranks, { limit = 2e7, trace = false } = {}) {
  if (!models.has(ch)) models.set(ch, model(ch));
  const M = models.get(ch), { P, gates, man, box } = M, k = ranks.length, C = ch.cubes.length;
  const latches = ch.buttons.map((b, i) => ["switch", "timer"].includes(b.kind) ? i : -1).filter(i => i >= 0);

  // Merge stretches of floor that lead to each other whatever the gates do: doors only add ways, so it
  // is enough to look with all of them shut, and with the bridges there and not.
  const closed = [M.world(M.shutters), M.world(M.allGates)];
  const hopRaw = M.raw;
  const raw = (w, n) => { const key = w.bits * 4096 + n; let h = hopRaw.get(key); if (!h) hopRaw.set(key, h = M.fly(w, "man", n)); return h; };
  const parent = man.nodes.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const plain = n => man.nodes[n].kind === "floor" && (man.nodes[n].mark < 0 || man.names[man.nodes[n].mark].kind === "gate");
  // All stretches of one button or of the way out count as one place.
  for (const list of man.byMark) if (list.length && ["button", "exit"].includes(man.names[man.nodes[list[0]].mark].kind)) for (const n of list) parent[find(n)] = find(list[0]);
  for (let a = 0; a < man.nodes.length; a++) if (plain(a)) for (let b = a + 1; b < man.nodes.length; b++) {
    if (plain(b) && find(a) !== find(b) && closed.every(w => raw(w, a).nodes.has(b) && raw(w, b).nodes.has(a))) parent[find(b)] = find(a);
  }
  man.off.forEach((n, m) => {
    if (n < 0) return;
    const b = man.nodes.findIndex((_, i) => plain(i) && closed.every(w => raw(w, n).nodes.has(i) && man.byMark[m].some(q => raw(w, i).nodes.has(q))));
    if (b >= 0) parent[find(n)] = find(b);
  });
  const roots = [...new Set(man.nodes.map((_, i) => find(i)))], id = new Map(roots.map((r, i) => [r, i]));
  const members = roots.map(r => man.nodes.map((_, i) => i).filter(i => find(i) === r));
  const nodeId = n => id.get(find(n)), N = roots.length;
  const markOf = roots.map((_, i) => { const m = members[i].map(n => man.nodes[n].mark).find(q => q >= 0 && man.names[q].kind !== "gate"); return m === undefined ? null : man.names[m]; });
  const name = i => { const n = man.nodes[roots[i]], m = markOf[i]; return n.kind === "out" ? `out of ${n.panel}` : (m ? `${m.kind}${m.i ?? ""}` : n.kind) + `@${n.cells[0] % NX * G}-${n.cells.at(-1) % NX * G},${n.rows[0] * G + 6}`; };

  // Where a player falls to from the start of the row.
  const startCells = r => { const b = spawnBody(ch, r); return cell(Math.round(b.x / G), Math.round(b.y / G)); };
  const landing = (who, w, c) => {
    const kind = M.kinds[who]; let e = c;
    while (e >= 0 && !w[who].solid[e]) e -= NX;
    while (e + NX < CELLS && w[who].solid[e + NX]) { e += NX; if (!w[who].wet[e]) return -1; }
    return kind.ofCell[e];
  };
  const hops = new Map();
  const hop = (w, i) => {
    const key = w.bits * 256 + i;
    let h = hops.get(key);
    if (h) return h;
    const mark = markOf[i];
    if (mark?.kind === "button") {
      const m = man.names.indexOf(mark), seen = Uint8Array.from(man.at, (v, c) => v === m && w.man.solid[c] ? 1 : 0), a = M.read(w, "man", seen);
      hops.set(key, h = { touch: a.touch, vis: a.vis, wet: a.wet, seen, to: [nodeId(man.off[m])] });
      return h;
    }
    const all = members[i].map(n => raw(w, n)), to = new Set();
    h = { touch: 0, vis: 0, wet: false, seen: new Uint8Array(CELLS) };
    for (const a of all) { a.nodes.forEach(n => to.add(nodeId(n))); h.touch |= a.touch; h.vis |= a.vis; h.wet ||= a.wet; a.seen.forEach((v, c) => { if (v) h.seen[c] = 1; }); }
    to.delete(i);
    h.to = [...to];
    hops.set(key, h);
    return h;
  };

  // ---- cubes: loose ones lie at a node of their own
  const boxFly = new Map();
  const thrown = (w, i) => {      // let go of by a player at node i: which nodes can it end up at?
    const key = `t${w.bits},${i}`;
    let h = boxFly.get(key);
    if (h) return h;
    const seen = new Uint8Array(CELLS), from = new Map(), src = hop(w, i).seen;
    for (let c = 0; c < CELLS; c++) if (src[c] && (c + NX >= CELLS || !w.man.solid[c + NX])) {
      for (const e of [-1, 1]) for (let d = 0; d <= 7; d++) { const s = c + d * e - NX; if (s < 0 || !w.box.solid[s]) break; if (!from.has(row(s))) from.set(row(s), new Set()); from.get(row(s)).add(s); }
    }
    for (const n of members[i]) for (const c of M.settle(w, "man", man.nodes[n].cells)) if (w.box.solid[c]) { if (!from.has(row(c))) from.set(row(c), new Set()); from.get(row(c)).add(c); }
    const air = []; for (let c = 0; c < CELLS; c++) if (src[c] && w.box.solid[c]) air.push(c);
    for (const [j, cells] of from) flight(w.box.solid, [...cells], j, JUMP_V + 0.03, RUN_V + 0.05, COYOTE_MS + 32, seen, M.fieldStop.box);
    for (const c of air) seen[c] = 1;
    boxFly.set(key, h = boxRead(w, seen));
    return h;
  };
  const boxRead = (w, seen) => {
    const r = M.read(w, "box", seen);
    r.gone = r.wet || seen.some((s, c) => s && M.fieldStop.box[c]);
    r.to = [...r.nodes].filter(n => box.nodes[n].kind === "floor");
    r.air = box.air.flatMap((list, m) => box.names[m].kind === "gate" && list.length && seen.some((s, c) => s && box.at[c] === m) ? list.map(a => a.k) : []);
    return r;
  };
  const drops = (w, n) => {       // left to itself at its node
    const key = `d${w.bits},${n}`;
    let h = boxFly.get(key);
    if (h) return h;
    const node = box.nodes[n];
    if (node.kind !== "floor" || node.pad >= 0 || node.bounce) return boxFly.set(key, h = boxRead(w, M.fly(w, "box", n).seen)), h;
    const seen = new Uint8Array(CELLS);
    for (const c of M.settle(w, "box", node.cells)) for (let e = c; e < CELLS; e += NX) { seen[e] = 1; if (e + NX >= CELLS || !w.box.solid[e + NX]) break; }
    h = boxRead(w, seen);
    // Lying still it only goes down through a hole in the floor.
    h.touch &= ch.panels.reduce((m, p, i) => p.ny < 0 ? m | 1 << i : m, 0);
    boxFly.set(key, h);
    return h;
  };
  const grabs = new Map();
  const canGrab = (w, i, n) => {
    const key = (w.bits * 256 + i) * 4096 + n;
    let r = grabs.get(key);
    if (r !== undefined) return r;
    const h = hop(w, i), cells = M.settle(w, "box", box.nodes[n].cells);
    r = false;
    search: for (let q = 0; q < cells.length; q += 2) {
      const x = X(cells[q]), y = Y(cells[q]), jr = Math.ceil((GRAB_REACH + 4) / G);
      for (let j = Math.max(0, row(cells[q]) - jr); j <= Math.min(NY - 1, row(cells[q]) + jr); j++) {
        for (let a = Math.max(0, cells[q] % NX - jr); a <= Math.min(NX - 1, cells[q] % NX + jr); a++) {
          const c = cell(a, j);
          if (h.seen[c] && Math.hypot(X(c) - x, Y(c) - y) <= GRAB_REACH + 4 && sees(w.rects, ch.fizzlers, X(c), Y(c) - 3, x, y - 3)) { r = true; break search; }
        }
      }
    }
    grabs.set(key, r);
    return r;
  };

  // ---- lasers: what is lit with these pairs of panels linked
  const rays = new Map();
  const ray = (w, key, spots, dx, dy) => {
    const full = `${w.bits & M.allDoors},${key}`;
    let r = rays.get(full);
    if (r) return r;
    r = { lit: 0, hits: 0 };
    for (const [x, y] of spots) {
      const hit = raycast(w.ch, x, y, x + dx * 600, y + dy * 600, { ignoreFizzlers: true });
      if (!hit) continue;
      ch.receivers.forEach((q, i) => {
        const along = Math.max(0, Math.min(hit.t, (q.x - x) * dx + (q.y - y) * dy));
        if (Math.hypot(x + dx * along - q.x, y + dy * along - q.y) <= 11) r.lit |= 1 << i;
      });
      ch.panels.forEach((p, i) => {
        if (p.nx * dx + p.ny * dy > -0.1) return;
        if (Math.abs((hit.x - p.x1) * p.nx + (hit.y - p.y1) * p.ny) > 2.5) return;
        const at = p.nx ? hit.y : hit.x, lo = p.nx ? Math.min(p.y1, p.y2) : Math.min(p.x1, p.x2), hi = p.nx ? Math.max(p.y1, p.y2) : Math.max(p.x1, p.x2);
        if (at > lo - 3 && at < hi + 3) r.hits |= 1 << i;
      });
    }
    rays.set(full, r);
    return r;
  };
  const lights = (w, links) => {
    if (!ch.lasers.length) return 0;
    let lit = 0, hits = 0, more = 0;
    ch.lasers.forEach((l, i) => { const r = ray(w, `e${i}`, [[l.x + l.dx * 1.5, l.y + l.dy * 1.5]], l.dx, l.dy); lit |= r.lit; more |= r.hits; });
    while (more & ~hits) {
      hits |= more;
      for (const [a, b] of links) for (const [p, q] of [[a, b], [b, a]]) if (hits >> p & 1) {
        const o = ch.panels[q], len = length(o), ux = (o.x2 - o.x1) / len, uy = (o.y2 - o.y1) / len, spots = [];
        for (let d = PORTAL_HALF; d <= len - PORTAL_HALF + 0.01; d += 1) spots.push([o.x1 + ux * d + o.nx * 1.5, o.y1 + uy * d + o.ny * 1.5]);
        const r = ray(w, `p${q}`, spots, o.nx, o.ny);
        lit |= r.lit;
        more |= r.hits;
      }
    }
    return lit;
  };

  // ---- states: [player codes..., cube places..., latched]
  const PN = (P + 1) * (P + 1), HN = C + 1, PC = N * PN * HN, BN = box.nodes.length + k;
  const enc = (node, a, b, hold) => { if (a < b) { const t = a; a = b; b = t; } return ((node * (P + 1) + (a + 1)) * (P + 1) + (b + 1)) * HN + hold + 1; };
  const dec = v => { const hold = v % HN - 1; v = Math.floor(v / HN); const b = v % (P + 1) - 1; v = Math.floor(v / (P + 1)); return [Math.floor(v / (P + 1)), v % (P + 1) - 1, b, hold]; };
  const same = !ch.spawns;
  const pack = (ps, cs, latch) => {
    const list = ps.map(p => enc(p[0], p[1], p[2], p[3]));
    if (same && !C) list.sort((x, y) => x - y);
    let key = 0;
    for (const v of list) key = key * PC + v;
    for (const c of cs) key = key * (BN + 1) + c;
    return key * 2 ** latches.length + latch;
  };
  const size = PC ** k * (BN + 1) ** C * 2 ** latches.length;
  if (size > 2 ** 53) throw new Error(`${ch.id}: too many states to number (${size})`);
  const unpack = key => {
    const L = 2 ** latches.length, latch = key % L; key = Math.floor(key / L);
    const cs = [], ps = [];
    for (let i = 0; i < C; i++) { cs.unshift(key % (BN + 1)); key = Math.floor(key / (BN + 1)); }
    for (let i = 0; i < k; i++) { ps.unshift(dec(key % PC)); key = Math.floor(key / PC); }
    return { ps, cs, latch };
  };
  const HELD = BN;
  const reqLit = ch.exit.req.map(r => ch.receivers.findIndex(q => q.id === r));

  /** Which buttons and sensors are on, and what that makes of the gates. */
  const settleOn = (ps, cs, latch, links) => {
    let down = 0;
    for (const p of ps) { const m = markOf[p[0]]; if (m && m.kind === "button") down |= 1 << m.i; }
    for (const c of cs) if (c < box.nodes.length) { const m = box.nodes[c].mark; if (m >= 0 && box.names[m].kind === "button") down |= 1 << box.names[m].i; }
    latches.forEach((b, i) => { if (down >> b & 1) latch |= 1 << i; if (latch >> i & 1) down |= 1 << b; });
    let bits = 0, lit = 0;
    for (let tries = 0; ; tries++) {
      const has = i => { const b = ch.buttons.findIndex(q => q.id === i); return b >= 0 ? !!(down >> b & 1) : !!(lit >> ch.receivers.findIndex(q => q.id === i) & 1); };
      const next = gates.reduce((n, d, i) => GATE_KINDS[d.kind].there(gateOn(d, has)) ? n | 1 << i : n, 0);
      const w = M.world(next), l = lights(w, links);
      if (l === lit && tries && next === bits) return { w, latch, open: ch.exit.req.every(has) };
      bits = next; lit = l;
      if (tries > 6) throw new Error(`${ch.id}: the gates never settle`);
    }
  };
  const memo = new Map();
  const situation = (ps, cs, latch) => {
    const links = ps.filter(p => p[1] >= 0 && p[2] >= 0).map(p => [p[1], p[2]]);
    const key = ps.map(p => p[0]).join() + "|" + (ch.lasers.length ? links.map(l => l.join("-")).sort().join() : "") + "|" + cs.join() + "|" + latch;
    let s = memo.get(key);
    if (!s) { if (memo.size > 5e5) memo.clear(); memo.set(key, s = settleOn(ps, cs, latch, links)); }
    return { ...s, links };
  };

  const seen = new Set(), queue = [], from = trace ? new Map() : null;
  let head = 0;
  const push = (ps, cs, latch, back, what) => {
    const s = situation(ps, cs, latch), key = pack(ps, cs, s.latch);
    if (seen.has(key)) return;
    seen.add(key);
    queue.push(key);
    if (trace) from.set(key, [back, what]);
  };
  const w0 = situation([], ch.cubes.map(c => landing("box", M.world(gates.reduce((n, d, i) => GATE_KINDS[d.kind].there(gateOn(d, () => false)) ? n | 1 << i : n, 0)), cell(Math.round(c.x / G), Math.round(c.y / G)))), 0).w;
  const home = ranks.map(r => { const n = landing("man", w0, startCells(r)); if (n < 0) throw new Error(`${ch.id}: nowhere to stand at the start`); return nodeId(n); });
  const cubeHome = ch.cubes.map(c => landing("box", w0, cell(Math.round(c.x / G), Math.round(c.y / G))));
  push(home.map(h => [h, -1, -1, -1]), cubeHome, 0, null, "start");

  const result = (won, key) => {
    const plan = [];
    if (trace && key !== undefined) for (let q = key; q !== null; q = from.get(q)[0]) plan.unshift(from.get(q)[1]);
    // Everywhere any of them got to, with the fall at the very start.
    const been = new Uint8Array(CELLS);
    for (const h of hops.values()) h.seen.forEach((v, c) => { if (v) been[c] = 1; });
    for (const r of ranks) for (let c = startCells(r); c < CELLS && w0.man.solid[c]; c += NX) been[c] = 1;
    return { won, states: seen.size, plan, been, nodes: roots.map((_, i) => name(i)), M };
  };
  while (head < queue.length) {
    const key = queue[head++];
    if (head > 1e6) { queue.splice(0, head); head = 0; }
    if (seen.size > limit) return { ...result(null), gaveUp: true };
    const { ps, cs, latch } = unpack(key), { w, links, open } = situation(ps, cs, latch);
    if (open && ps.every(p => markOf[p[0]]?.kind === "exit")) return result(true, key);

    // Open portals never hurt: whoever has one to spare and something to shoot at does that first.
    let spare = false;
    for (let i = 0; i < k && !spare; i++) {
      const [node, a, b, hold] = ps[i];
      if (b >= 0) continue;
      const vis = hop(w, node).vis;
      for (let p = 0; p < P; p++) if (vis >> p & 1 && (a !== p || length(ch.panels[p]) >= PORTAL_HALF * 4 - 1)) {
        spare = true;
        push(ps.map((q, j) => j === i ? (a < 0 ? [node, p, -1, hold] : [node, Math.max(a, p), Math.min(a, p), hold]) : q), cs, latch, key, trace && `${i} shoots ${p} from ${name(node)}`);
      }
    }
    if (spare) continue;

    for (let i = 0; i < k; i++) {
      const [node, a, b, hold] = ps[i], h = hop(w, node);
      const go = (to, what) => {
        const m = markOf[to], field = m?.kind === "field";
        const p = field ? [to, -1, -1, -1] : [to, a, b, hold];
        push(ps.map((q, j) => j === i ? p : q), field && hold >= 0 ? cs.map((c, j) => j === hold ? cubeHome[j] : c) : cs, latch, key, what);
      };
      for (const to of h.to) go(to, trace && `${i} goes to ${name(to)}`);
      for (const [p, q] of links) for (const [x, y] of [[p, q], [q, p]]) if (h.touch >> x & 1) go(nodeId(man.out[y]), trace && `${i} takes ${x} to ${y}`);
      if (h.wet) push(ps.map((q, j) => j === i ? [home[i], a, b, -1] : q), hold >= 0 ? cs.map((c, j) => j === hold ? cubeHome[j] : c) : cs, latch, key, trace && `${i} falls in`);
      if (b >= 0) for (let p = 0; p < P; p++) if (h.vis >> p & 1) for (const keep of a === b ? [a] : [a, b]) {
        if (p === keep && length(ch.panels[p]) < PORTAL_HALF * 4 - 1) continue;
        push(ps.map((q, j) => j === i ? [node, Math.max(keep, p), Math.min(keep, p), hold] : q), cs, latch, key, trace && `${i} shoots ${p}, keeps ${keep} at ${name(node)}`);
      }
      if (hold >= 0) {
        const t = thrown(w, node), let_ = (n, what) => push(ps.map((q, j) => j === i ? [node, a, b, -1] : q), cs.map((c, j) => j === hold ? n : c), latch, key, what);
        for (const n of [...t.to, ...t.air]) let_(n, trace && `${i} leaves cube at ${X(box.nodes[n].cells[0])}-${X(box.nodes[n].cells.at(-1))},${box.nodes[n].rows[0] * G}`);
        for (const [p, q] of links) for (const [x, y] of [[p, q], [q, p]]) if (t.touch >> x & 1) let_(box.out[y], trace && `${i} throws the cube through ${x} to ${y}`);
        if (t.gone) let_(cubeHome[hold], trace && `${i} loses the cube`);
      } else for (let c = 0; c < C; c++) if (cs[c] !== HELD && canGrab(w, node, cs[c])) {
        push(ps.map((q, j) => j === i ? [node, a, b, c] : q), cs.map((q, j) => j === c ? HELD : q), latch, key, trace && `${i} grabs the cube from ${name(node)}`);
      }
    }
    for (let c = 0; c < C; c++) if (cs[c] !== HELD) {
      const d = drops(w, cs[c]), put = (n, what) => push(ps, cs.map((q, j) => j === c ? n : q), latch, key, what);
      for (const n of d.to) if (n !== cs[c]) put(n, trace && `the cube drops to ${X(box.nodes[n].cells[0])}`);
      for (const [p, q] of links) for (const [x, y] of [[p, q], [q, p]]) if (d.touch >> x & 1) put(box.out[y], trace && `the cube goes from ${x} to ${y}`);
      if (d.gone) put(cubeHome[c], trace && "the cube is lost");
    }
  }
  return result(false);
}

const picks = (n, k) => k === 0 ? [[]] : n < k ? [] : [...picks(n - 1, k), ...picks(n - 1, k - 1).map(l => [...l, n - 1])];
/** Can fewer than the full number of players get out? Returns the first group that might. */
export function fewer(ch, opts) {
  let states = 0;
  for (let k = ch.players - 1; k >= 1; k--) for (const ranks of ch.spawns ? picks(ch.players, k) : [Array.from({ length: k }, (_, i) => i)]) {
    const r = search(ch, ranks, opts);
    states += r.states;
    if (r.won !== false) return { ...r, ranks, states };
  }
  return { won: false, states };
}
