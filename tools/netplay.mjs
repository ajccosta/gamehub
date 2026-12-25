// How smooth a real-time game looks between two devices over a bad connection, measured in virtual time.
//
//   node tools/netplay.mjs [--ref <git ref>] [--game touchhockey|airhockey|mortagua|portals|penacova|cabeceiras|espinho] [--seconds 120] [--seeds 3] [--net <name>]
//
// It plays a host and a guest against each other with the game's real view and rules (over a stand-in
// for the page), through a simulated link with delay, jitter and loss, and reports what the guest and
// the host saw. `--ref` measures an older version of src/ instead, for a before and after:
//
//   node tools/netplay.mjs --ref 9399429 && node tools/netplay.mjs
//
// The room layer between the views (host.js, client.js) is stood in for here; the parts of it that
// matter to smoothness (src/clock.js, src/live.js) are the real ones when the version has them.
//
// A new game is one more entry in GAMES: how to put its view up, play it, note what a frame shows and
// sum that up. What it prints first, for every game:
//   clock    how far the guest's idea of the host's clock is off: its spread (sd) and biggest change between two frames, ms
//   sent     what the players did (hits, control changes), and how many of those the host turned down
//
// The hockey tables, per device, in table widths (%) unless said otherwise:
//   jumps    frames a minute where the puck moved 5% of the table further than it can fly (a snap), and the biggest such excess
//   uneven   how much the puck's step changes from one frame to the next (99th percentile)
//   paddle   the other player's paddle: how far behind the real one (ms, best fit), what's left after that lag (rms),
//            and its shake (how much its step changes from frame to frame, rms, over the real paddle's)
//
// Mortágua, per device, in arena units (a tile is 16, a player runs 75 a second):
//   answer   from this player's own change of way to the first frame that shows it, ms (median and 95th percentile)
//   self, other, dead   frames a minute where this player, the other one or one of the dead moved 2 units
//            further than they can run (a snap), and the biggest such excess
//   back     times a minute one of the dead appeared out of nowhere (mostly shot here, but not really)
//   behind   how far the other player is behind the real one (ms, best fit), and what's left after that (rms)
//   work     real time a frame took on this computer, ms (mean and 99th percentile)
//
// Portals, per device, in chamber units (a player is 10 wide and runs 130 a second): answer, self, other and
// behind and work as in Mortágua, going by steps to the side, and
//   hops     times a minute this player was somewhere else at once: through a portal, or dropped back in
//
// Penacova, per device, in court units (the court is 580, a player runs 225 a second): answer, self, other,
// behind and work as above, and
//   shuttle  frames a minute where the shuttle moved 12 units further than it can fly, and the biggest such excess
//   rally    hits a point, to see that the two did play
// Cabeceiras, per device, in pitch units (the pitch is 800 long, a player runs 190 a second): answer, self,
// other, behind and work as in Mortágua, and
//   ball     frames a minute where the ball moved 12 units further than it can fly, and the biggest such excess
//
// Espinho, per device, in court units (a puppet is 100 tall): self, other and ball (snaps a minute, past the
// fastest anything there goes), behind and work as above, of the puppets' heads and hips, and
//   shake    how much the other puppet's step changes from frame to frame, rms, over the real one's
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values: opt } = parseArgs({ options: {
  ref: { type: "string" }, game: { type: "string" }, seconds: { type: "string", default: "120" },
  seeds: { type: "string", default: "3" }, net: { type: "string" }, json: { type: "boolean" },
} });
const SECONDS = +opt.seconds, SEEDS = +opt.seeds;

// One-way delay, jitter (mean of an exponential on top), loss, and frames per second on [host, guest].
const NETS = [
  { id: "near", delay: 2, jitter: 0, loss: 0, fps: [60, 60] },
  { id: "wifi", delay: 15, jitter: 4, loss: 0, fps: [60, 60] },
  { id: "mobile", delay: 40, jitter: 15, loss: .02, fps: [60, 60] },
  { id: "bad", delay: 70, jitter: 30, loss: .05, fps: [60, 60] },
  { id: "bad-120hz", delay: 70, jitter: 30, loss: .05, fps: [60, 120] },
];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let src = join(root, "src"), temp = null;
if (opt.ref) {
  temp = mkdtempSync(join(tmpdir(), "netplay-"));
  const tar = execFileSync("git", ["archive", opt.ref, "src", "package.json"], { cwd: root, maxBuffer: 1 << 30 });
  execFileSync("tar", ["-x", "-C", temp], { input: tar });
  src = join(temp, "src");
}
process.on("exit", () => temp && rmSync(temp, { recursive: true, force: true }));
const load = p => import(pathToFileURL(join(src, p)));
const optional = p => existsSync(join(src, p)) ? load(p) : null;

// ---- the page, as far as a table's view needs one ----
class Node_ {
  constructor() { this.attrs = {}; this.on = {}; this.dataset = {}; this.style = { setProperty() {} }; this.isConnected = true; this.innerHTML = ""; this.textContent = "";
    this.clientWidth = 400; this.clientHeight = 700; this.kids = []; this.classList = { add() {}, toggle() {}, remove() {} }; }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...n) { this.kids.push(...n); }
  appendChild(n) { this.kids.push(n); return n; }
  prepend(...n) { this.kids.unshift(...n); }
  getAttribute(k) { return this.attrs[k]; }
  querySelector() { return new Node_(); }
  get firstElementChild() { return new Node_(); }
  get children() { return [new Node_(), new Node_()]; }
  contains() { return true; }
  focus() {}
  replaceChildren(...n) { this.kids = n; }
  addEventListener(type, f) { this.on[type] = f; }
  getScreenCTM() { return { inverse: () => null }; }
}
let device = null;   // the one whose code is running
const made = [];
globalThis.document = { createElement: () => new Node_(), createElementNS: () => { const n = new Node_(); made.push(n); return n; }, addEventListener() {}, documentElement: new Node_() };
globalThis.ResizeObserver = class { observe() {} };
globalThis.DOMPoint = class { constructor(x, y) { this.x = x; this.y = y; } matrixTransform() { return this; } };
globalThis.requestAnimationFrame = f => { device.frame = f; return 1; };

function random(seed) {   // mulberry32
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const at = node => { const m = /translate\((\S+) (\S+)\)/.exec((node && node.attrs.transform) || ""); return m ? { x: +m[1], y: +m[2] } : null; };
const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / (a.length || 1));
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);

// How far what was seen of a thing trails where it really was (both lists of {t, x, y}): ms, and what's left (rms).
const START = 1e6, SETTLED = START + 3000;       // reports go from the third second on
function trail(seen, real, unit = 1) {
  const where = t => { let lo = 0, hi = real.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (real[m].t <= t) lo = m; else hi = m; }
    const a = real[lo], b = real[hi], k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1))); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
  let lag = 0, left = Infinity;
  for (let l = 0; l <= 400; l += 5) { const e = rms(seen.map(p => { const w = where(p.t - l); return Math.hypot(p.x - w.x, p.y - w.y) * unit; })); if (e < left) { left = e; lag = l; } }
  return { lag, left };
}
const perMinute = k => k / (SECONDS - 3) * 60;

// ---- the games ----
async function hockey(gameId) {
  const rules = await load(`games/${gameId}/rules.js`), art = await load(`games/${gameId}/art.js`), { makeView } = await load("games/airhockey/view.js");
  // A player: strikes a puck on their half (seen a moment late), else guards, never quite still.
  const { W, H, home } = rules, side = (seat, y) => seat === 0 ? y > H / 2 : y < H / 2;
  function steer(d, T) {
    const p = d.puck.length > 6 ? d.puck[d.puck.length - 6] : null, h = home(d.seat), t = T / 1000 + d.wander;
    let x = h.x + W * .16 * Math.sin(t * 2.3) + W * .06 * Math.sin(t * 7.1), y = h.y + H * .04 * Math.sin(t * 3.7);
    if (p && side(d.seat, p.y)) {
      const dir = d.seat === 0 ? 1 : -1, dy = (d.y ?? h.y) - p.y;
      x = p.x + W * .03 * Math.sin(t * 5); y = dy * dir > 0 ? p.y - dir * H * .02 : p.y + dir * H * .15;
    }
    // A hand gets there over a tenth of a second or so.
    d.x = (d.x ?? h.x) + (x - (d.x ?? h.x)) * .18; d.y = (d.y ?? h.y) + (y - (d.y ?? h.y)) * .18;
    d.svg.on.pointermove({ clientX: d.x, clientY: d.y, type: "pointermove", preventDefault() {} });
  }
  const drawn = (d, seat) => at(seat ? d.mal1 : d.mal0);
  const report = (d, o) => {
    const maxV = gameId === "airhockey" ? .45 : 1.5, pct = 100 / W;
    const steps = [], excess = [];
    let before = null;
    for (let i = 1; i < d.puck.length; i++) {
      const a = d.puck[i - 1], b = d.puck[i];
      if (b.t < SETTLED) continue;
      const step = Math.hypot(b.x - a.x, b.y - a.y), serve = Math.abs(b.x - W / 2) < .01 && step > W * .1;
      if (serve) { before = null; continue; }      // back to the middle after a goal
      const over = step - maxV * (b.t - a.t) * 1.05;
      if (over > W * .05) excess.push(over * pct);
      const v = step / (b.t - a.t) * 16.7;
      if (before !== null) steps.push(Math.abs(v - before) * pct);
      before = v;
    }
    const real = o.own, seen = d.other.filter(p => p.t > SETTLED), { lag, left } = trail(seen, real, pct);
    const shake = path => { const out = []; for (let i = 2; i < path.length; i++) { const [a, b, c] = path.slice(i - 2, i + 1), u = 16.7 / (b.t - a.t), v = 16.7 / (c.t - b.t);
      out.push(Math.hypot((c.x - b.x) * v - (b.x - a.x) * u, (c.y - b.y) * v - (b.y - a.y) * u) * pct); } return rms(out); };
    return { jumps: perMinute(excess.length), biggest: Math.max(0, ...excess), uneven: quantile(steps, .99), lag, left, shake: shake(seen) / shake(real.filter(p => p.t > SETTLED)) };
  };
  return {
    settings: { target: 15 }, views: [0, 1].map(() => makeView(rules, art)), steer, report,
    // In the order the view makes them: the table, its layer, the ring, the puck and the two paddles.
    mounted(d, made) { [d.svg, , , d.puckEl, d.mal0, d.mal1] = made; d.puck = []; },
    record(d, t) { d.puck.push({ t, ...at(d.puckEl) }); d.own.push({ t, ...drawn(d, d.seat) }); d.other.push({ t, ...drawn(d, 1 - d.seat) }); },
    print: d => `puck: ${n(d.jumps)} jumps/min, biggest ${n(d.biggest)}%, uneven ${n(d.uneven, 2)}%   paddle: ${n(d.lag, 0)} ms behind, ${n(d.left, 2)}% off, shake ×${n(d.shake, 2)}`,
  };
}

let copies = 0;
async function arena(gameId) {
  const { DIRS, dirOf, gridOf } = await load(`games/${gameId}/rules.js`), { MAPS } = await load(`games/${gameId}/maps.js`);
  // The view keeps its state in the module, so each device gets a copy of its own, fresh for each match.
  const views = [];
  for (const seat of [0, 1]) views.push((await import(`${pathToFileURL(join(src, `games/${gameId}/view.js`))}?copy=${++copies}`)).view);
  const RUN = .075, DEAD = .04, STEP = 20, SNAP = 2, COLORS = ["#d00", "#00d"], spawns = gridOf(MAPS[0].id).spawns;
  const KEYS = [["d"], ["d", "s"], ["s"], ["s", "a"], ["a"], ["a", "w"], ["w"], ["w", "d"]];
  const press = (d, type, key) => d.root.on[type]({ type, key, preventDefault() {} });

  // A player: turns to the nearest of the dead they see (a moment late) and shoots, backing off from close
  // ones; otherwise runs about.
  function steer(d, T, rand) {
    if (T < d.next) return;
    const s = d.seen[d.seen.length - 12], me = s && s.players[d.seat];
    let near = null, best = 110;
    if (me) for (const f of s.foes) { const r = Math.hypot(f.x - me.x, f.y - me.y); if (r < best) { best = r; near = f; } }
    let go, fire = false;
    if (near) {
      const want = dirOf(near.x - me.x, near.y - me.y);
      if (d.facing !== want || !d.fire) { go = d.facing = want; fire = d.go === want; } else { go = best < 45 ? (want + 4) % 8 : rand() < .5 ? (want + 2) % 8 : -1; fire = true; }
    } else { go = rand() < .15 ? -1 : Math.floor(rand() * 8); d.facing = go; }
    if (d.fire && !fire) press(d, "keyup", " ");
    const keys = go < 0 ? [] : KEYS[go];
    for (const k of d.held) if (!keys.includes(k)) press(d, "keyup", k);
    for (const k of keys) if (!d.held.includes(k)) press(d, "keydown", k);
    if (fire && !d.fire) press(d, "keydown", " ");
    if (go !== d.go && go >= 0) d.asked.push({ t: T, go });
    Object.assign(d, { go, fire, held: keys, next: T + (fire && !near ? 60 : 90) + rand() * 350 });
  }
  function record(d, t) {
    const players = [], foes = [];
    for (const m of d.layer.innerHTML.matchAll(/<g transform="translate\((\S+) (\S+)\) scale\(-?1 1\)">(.*?)(?=<g transform="translate\(\S+ \S+\) scale\(-?1 1\)">|$)/gs)) {
      const seat = COLORS.findIndex(c => m[3].includes(`"${c}"`)), p = { t, x: +m[1], y: +m[2] };
      if (seat >= 0) players[seat] = p; else foes.push(p);
    }
    d.seen.push({ t, players, foes });
  }
  function report(d, o) {
    const snaps = { self: [], other: [], dead: [] }, seen = d.seen.filter(s => s.t > SETTLED);
    let back = 0;
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1], b = seen[i], ms = b.t - a.t + STEP;
      const over = (p, q, v) => Math.hypot(q.x - p.x, q.y - p.y) - v * ms;
      for (const [who, seat] of [["self", d.seat], ["other", 1 - d.seat]]) if (a.players[seat] && b.players[seat]) { const x = over(a.players[seat], b.players[seat], RUN); if (x > SNAP) snaps[who].push(x); }
      for (const f of b.foes) {
        const x = Math.min(...a.foes.map(q => over(q, f, DEAD)));
        if (x > 12) { if (!spawns.some(s => Math.hypot(s.x - f.x, s.y - f.y) < 20)) back++; } else if (x > SNAP) snaps.dead.push(x);
      }
    }
    // How soon a change of way shows.
    const waits = d.asked.map(({ t, go }, k) => {
      const until = Math.min(t + 500, (d.asked[k + 1] || { t: Infinity }).t), i = d.seen.findIndex(s => s.t >= t);
      for (let j = Math.max(1, i); j < d.seen.length && d.seen[j].t < until; j++) {
        const a = d.seen[j - 1].players[d.seat], b = d.seen[j].players[d.seat];
        if (a && b && (b.x - a.x) * DIRS[go][0] + (b.y - a.y) * DIRS[go][1] > .9 * Math.hypot(b.x - a.x, b.y - a.y) && Math.hypot(b.x - a.x, b.y - a.y) > .5) return d.seen[j].t - t;
      }
      return null;
    }).filter(x => x !== null);
    const path = (dev, seat) => dev.seen.filter(s => s.players[seat] && s.t > START).map(s => s.players[seat]);
    const t = trail(path(d, 1 - d.seat).filter(p => p.t > SETTLED), path(o, 1 - d.seat));
    return { answer: quantile(waits, .5), slowest: quantile(waits, .95), back: perMinute(back), ...t, work: mean(d.work), workTop: quantile(d.work, .99),
      ...Object.fromEntries(Object.entries(snaps).flatMap(([k, v]) => [[k, perMinute(v.length)], [k + "Top", Math.max(0, ...v)]])) };
  }
  return {
    settings: { map: 0, mode: 0 }, views, steer, record, report,
    mounted(d, [, , layer]) { Object.assign(d, { layer, root: d.stage.kids[0], seen: [], asked: [], work: [], held: [], go: -1, fire: false, facing: 0, next: START + 500 }); },
    print: d => `answer ${n(d.answer, 0)} (${n(d.slowest, 0)}) ms   snaps/min (biggest): self ${n(d.self)} (${n(d.selfTop)}), other ${n(d.other)} (${n(d.otherTop)}), dead ${n(d.dead)} (${n(d.deadTop)}); back ${n(d.back)}   behind ${n(d.lag, 0)} ms, ${n(d.left, 2)} off   work ${n(d.work, 2)} (${n(d.workTop, 2)}) ms`,
  };
}

async function badminton(gameId) {
  const { W, RUN, fly } = await load(`games/${gameId}/rules.js`), { courtOf } = await load(`games/${gameId}/courts.js`);
  const views = [];   // a copy for each device, as in the arena
  for (const seat of [0, 1]) views.push((await import(`${pathToFileURL(join(src, `games/${gameId}/view.js`))}?copy=${++copies}`)).view);
  const RUNS = RUN / 1000 * 1.3, FLIES = 1.7, STEP = 20, SNAP = 4, court = courtOf("hall");
  const press = (d, type, key) => d.root.on[type]({ type, key, target: { closest: () => null }, preventDefault() {} });

  // A player: runs to where the shuttle they see will come down, and swings at it; otherwise back to the middle.
  function steer(d, T, rand) {
    if (d.swung && T > d.swung + 80) { press(d, "keyup", "s"); d.swung = 0; }
    if (T < d.next) return;
    d.next = T + 40 + rand() * 40;
    const s = d.seen[d.seen.length - 1], was = d.seen[d.seen.length - 4], me = s && s.players[d.seat], way = d.seat ? -1 : 1;
    const swing = () => { if (!d.swung) { press(d, "keydown", "s"); d.swung = T; } };
    let go = 0;
    if (!me || !s.shuttle) { if (rand() < .05) swing(); }
    else {
      let to = W * (d.seat ? .75 : .25);
      if (was && was.shuttle) {
        const ms = (s.t - was.t) / 1000, b = { ...s.shuttle, vx: (s.shuttle.x - was.shuttle.x) / ms, vy: (s.shuttle.y - was.shuttle.y) / ms };
        if (b.vx * way < 0 || (b.x - W / 2) * way < 0) {
          if (Math.hypot(b.x - me.x - way * 12, b.y - me.y - 80) < 72) swing();
          for (let i = 0; i < 600 && (b.y > 70 || b.vy > 0); i++) fly(b, court);
          to = b.x - way * 20;
        }
      }
      go = Math.abs(to - me.x) < 9 ? 0 : Math.sign(to - me.x);
    }
    if (go === d.go) return;
    const key = way => way < 0 ? "a" : "d";
    if (d.go) press(d, "keyup", key(d.go));
    if (go) { press(d, "keydown", key(go)); d.asked.push({ t: T, go }); }
    d.go = go;
  }
  function record(d, t) {
    const html = d.layer.innerHTML, players = [...html.matchAll(/<g transform="translate\((\S+) (\S+)\) scale\(-?1 1\)">/g)].map(m => ({ t, x: +m[1], y: -m[2] }));
    const all = [...html.matchAll(/<ellipse cx="(\S+)"/g)], fell = html.match(/<g transform="translate\((\S+) (\S+)\) rotate\(\S+\) scale\(1.15\)">/);
    d.seen.push({ t, players, shuttle: all.length > 2 ? { t, x: +all[2][1], y: fell ? -fell[2] : 340 } : null, high: !fell, hit: html.includes("pv-hit") });
  }
  function report(d, o) {
    const snaps = { self: [], other: [], shuttle: [] }, seen = d.seen.filter(s => s.t > SETTLED);
    let hits = 0, points = 0;
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1], b = seen[i], ms = b.t - a.t + STEP;
      for (const [who, seat] of [["self", d.seat], ["other", 1 - d.seat]]) if (a.players[seat] && b.players[seat] && a.shuttle && b.shuttle) {
        const x = Math.abs(b.players[seat].x - a.players[seat].x) - RUNS * ms; if (x > SNAP) snaps[who].push(x);
      }
      if (a.shuttle && b.shuttle) { const x = Math.hypot(b.shuttle.x - a.shuttle.x, a.high || b.high ? 0 : b.shuttle.y - a.shuttle.y) - FLIES * ms; if (x > 12) snaps.shuttle.push(x); }
      if (b.hit && !a.hit) hits++;
      if (a.shuttle && !b.shuttle) points++;
    }
    const waits = d.asked.map(({ t, go }, k) => {
      const until = Math.min(t + 500, (d.asked[k + 1] || { t: Infinity }).t);
      for (let j = Math.max(1, d.seen.findIndex(s => s.t >= t)); j < d.seen.length && d.seen[j].t < until; j++) {
        const a = d.seen[j - 1].players[d.seat], b = d.seen[j].players[d.seat];
        if (a && b && (b.x - a.x) * go > .5) return d.seen[j].t - t;
      }
      return null;
    }).filter(x => x !== null);
    const path = (dev, seat) => dev.seen.filter(s => s.players[seat] && s.t > START).map(s => s.players[seat]);
    const t = trail(path(d, 1 - d.seat).filter(p => p.t > SETTLED), path(o, 1 - d.seat));
    return { answer: quantile(waits, .5), slowest: quantile(waits, .95), rally: hits / (points || 1), ...t, work: mean(d.work), workTop: quantile(d.work, .99),
      ...Object.fromEntries(Object.entries(snaps).flatMap(([k, v]) => [[k, perMinute(v.length)], [k + "Top", Math.max(0, ...v)]])) };
  }
  return {
    settings: {}, quiet: true, views, steer, record, report,
    mounted(d, [, , layer]) { Object.assign(d, { layer, root: d.stage.kids[0], seen: [], asked: [], work: [], go: 0, swung: 0, next: START + 500 }); },
    print: d => `answer ${n(d.answer, 0)} (${n(d.slowest, 0)}) ms   snaps/min (biggest): self ${n(d.self)} (${n(d.selfTop)}), other ${n(d.other)} (${n(d.otherTop)}), shuttle ${n(d.shuttle)} (${n(d.shuttleTop)})   behind ${n(d.lag, 0)} ms, ${n(d.left, 2)} off   rally ${n(d.rally)}   work ${n(d.work, 2)} (${n(d.workTop, 2)}) ms`,
  };
}

async function portals(gameId) {
  const views = [];
  for (const seat of [0, 1]) views.push((await import(`${pathToFileURL(join(src, `games/${gameId}/view.js`))}?copy=${++copies}`)).view);
  const RUN = .13, STEP = 16, SNAP = 1.5, HOP = 30, COLORS = ["#d00", "#00d"], WALK = { "-1": "KeyA", 1: "KeyD" };
  const press = (d, type, code) => d.root.on[type]({ type, code, preventDefault() {} });
  // A player: walks one way or the other a while, jumps now and then and opens portals on the walls.
  function steer(d, T, rand) {
    if (T < d.next) return;
    const go = Math.floor(rand() * 3) - 1;
    if (go !== d.go) {
      if (d.go) press(d, "keyup", WALK[d.go]);
      if (go) { press(d, "keydown", WALK[go]); d.asked.push({ t: T, go }); }
      d.go = go;
    }
    if (rand() < .3) press(d, "keydown", "Space");
    if (rand() < .25) d.svg.on.pointerdown({ clientX: rand() < .5 ? 10 : 310, clientY: 80 + rand() * 55, button: rand() < .5 ? 0 : 2, pointerType: "mouse", pointerId: 1 });
    d.next = T + 150 + rand() * 600;
  }
  function record(d, t) {
    const players = [];
    for (const m of d.layer.innerHTML.matchAll(/<g transform="translate\((\S+) (\S+)\)">(.*?)<\/g>/gs)) {
      const seat = COLORS.findIndex(c => m[3].includes(`"${c}"`));
      if (seat >= 0) players[seat] = { t, x: +m[1], y: +m[2] };
    }
    d.seen.push({ t, players });
  }
  function report(d, o) {
    const seen = d.seen.filter(s => s.t > SETTLED), snaps = { self: [], other: [] };
    let hops = 0;
    for (let i = 1; i < seen.length; i++) for (const [who, seat] of [["self", d.seat], ["other", 1 - d.seat]]) {
      const a = seen[i - 1].players[seat], b = seen[i].players[seat];
      if (!a || !b) continue;
      if (Math.hypot(b.x - a.x, b.y - a.y) > HOP) { if (who === "self") hops++; continue; }
      const over = Math.abs(b.x - a.x) - RUN * (b.t - a.t + STEP);
      if (over > SNAP) snaps[who].push(over);
    }
    const waits = d.asked.map(({ t, go }, k) => {
      const until = Math.min(t + 500, (d.asked[k + 1] || { t: Infinity }).t), i = d.seen.findIndex(s => s.t >= t);
      for (let j = Math.max(1, i); j < d.seen.length && d.seen[j].t < until; j++) {
        const a = d.seen[j - 1].players[d.seat], b = d.seen[j].players[d.seat];
        if (a && b && (b.x - a.x) * go > .1 && Math.abs(b.x - a.x) < HOP) return d.seen[j].t - t;
      }
      return null;
    }).filter(x => x !== null);
    const path = dev => dev.seen.map(s => s.players[1 - d.seat]).filter(Boolean);
    return { answer: quantile(waits, .5), slowest: quantile(waits, .95), hops: perMinute(hops), ...trail(path(d).filter(p => p.t > SETTLED), path(o)),
      work: mean(d.work), workTop: quantile(d.work, .99), ...Object.fromEntries(Object.entries(snaps).flatMap(([k, v]) => [[k, perMinute(v.length)], [k + "Top", Math.max(0, ...v)]])) };
  }
  return {
    settings: { start: 1 }, quiet: true, views, steer, record, report,
    mounted(d, [svg, , layer]) { Object.assign(d, { svg, layer, root: d.stage.kids[0], seen: [], asked: [], work: [], go: 0, next: START + 500 }); },
    print: d => `answer ${n(d.answer, 0)} (${n(d.slowest, 0)}) ms   snaps/min (biggest): self ${n(d.self)} (${n(d.selfTop)}), other ${n(d.other)} (${n(d.otherTop)}); hops ${n(d.hops)}   behind ${n(d.lag, 0)} ms, ${n(d.left, 2)} off   work ${n(d.work, 2)} (${n(d.workTop, 2)}) ms`,
  };
}

async function heads(gameId) {
  const views = [];
  for (const seat of [0, 1]) views.push((await import(`${pathToFileURL(join(src, `games/${gameId}/view.js`))}?copy=${++copies}`)).view);
  const { FEEL } = await load(`games/${gameId}/rules.js`);
  // Faster than anyone runs with every power-up, and faster than the ball ever flies.
  const RUN = FEEL.run * 1.6 / 1000, FLY = FEEL.ballMax / 1000, STEP = 20, SNAP = 4, OFF = 12, COLORS = ["#d00", "#00d"], WALK = { "-1": "a", 1: "d" };
  const press = (d, type, key) => d.root.on[type]({ type, key, target: { closest: () => null }, preventDefault() {} });
  // A player: after the ball as seen a moment ago, wandering now and then, jumping and kicking when it is near.
  function steer(d, T, rand) {
    if (T < d.next) return;
    if (d.kicking) { press(d, "keyup", " "); d.kicking = false; }
    if (d.up) { press(d, "keyup", "w"); d.up = false; }
    const s = d.seen[d.seen.length - 10], me = s && s.players[d.seat];
    let go = Math.floor(rand() * 3) - 1;
    if (me && s.ball && rand() < .7) {
      const dx = s.ball.x - me.x;
      go = Math.abs(dx) < 12 ? 0 : Math.sign(dx);
      if (Math.abs(dx) < 70) { if (rand() < .6) { press(d, "keydown", " "); d.kicking = true; } if (s.ball.y < me.y - 20) { press(d, "keydown", "w"); d.up = true; } }
    }
    if (!me || !d.started) { press(d, "keydown", " "); d.kicking = true; d.started = !!me; }
    if (go !== d.go) {
      if (d.go) press(d, "keyup", WALK[d.go]);
      if (go) { press(d, "keydown", WALK[go]); d.asked.push({ t: T, go }); }
      d.go = go;
    }
    d.next = T + 80 + rand() * 300;
  }
  function record(d, t) {
    const players = [], html = d.layer.innerHTML;
    for (const m of html.matchAll(/<g transform="translate\((\S+) (\S+)\) scale\(\S+ \S+\)">(.*?)(?=<g transform="translate\(\S+ \S+\) (?:rotate\(\S+\) )?scale|$)/gs)) {
      // The first colour: this device's marker, in its own, follows the last player.
      const seat = COLORS.indexOf((/"(#d00|#00d)"/.exec(m[3]) || [])[1]);
      if (seat >= 0 && !players[seat]) players[seat] = { t, x: +m[1], y: +m[2] };
    }
    const b = /<g transform="translate\((\S+) (\S+)\) rotate\(\S+\) scale/.exec(html);
    d.seen.push({ t, players, ball: b && { t, x: +b[1], y: +b[2] } });
  }
  function report(d, o) {
    const seen = d.seen.filter(s => s.t > SETTLED), snaps = { self: [], other: [], ball: [] };
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1], b = seen[i], ms = b.t - a.t + STEP;
      if (a.ball && b.ball && Math.abs(b.ball.x - 400) < 15 && Math.abs(a.ball.x - b.ball.x) > 60) { i += 12; continue; }   // put back for a kick-off
      const over = (p, q, v) => Math.abs(q.x - p.x) - v * ms;
      for (const [who, seat] of [["self", d.seat], ["other", 1 - d.seat]]) if (a.players[seat] && b.players[seat]) { const x = over(a.players[seat], b.players[seat], RUN); if (x > SNAP) snaps[who].push(x); }
      if (a.ball && b.ball) { const x = over(a.ball, b.ball, FLY); if (x > OFF) snaps.ball.push(x); }
    }
    const waits = d.asked.map(({ t, go }, k) => {
      const until = Math.min(t + 500, (d.asked[k + 1] || { t: Infinity }).t), i = d.seen.findIndex(s => s.t >= t);
      for (let j = Math.max(1, i); j < d.seen.length && d.seen[j].t < until; j++) {
        const a = d.seen[j - 1].players[d.seat], b = d.seen[j].players[d.seat];
        if (a && b && (b.x - a.x) * go > .1) return d.seen[j].t - t;
      }
      return null;
    }).filter(x => x !== null);
    const path = (dev, f) => dev.seen.map(f).filter(Boolean), other = s => s.players[1 - d.seat], ball = s => s.ball;
    const b = trail(path(d, ball).filter(p => p.t > SETTLED), path(o, ball));
    return { answer: quantile(waits, .5), slowest: quantile(waits, .95), ...trail(path(d, other).filter(p => p.t > SETTLED), path(o, other)), ballLag: b.lag, ballLeft: b.left,
      work: mean(d.work), workTop: quantile(d.work, .99), ...Object.fromEntries(Object.entries(snaps).flatMap(([k, v]) => [[k, perMinute(v.length)], [k + "Top", Math.max(0, ...v)]])) };
  }
  return {
    settings: { mode: 0 }, quiet: true, views, steer, record, report,
    mounted(d, [svg, , , layer]) { Object.assign(d, { svg, layer, root: d.stage.kids[0], seen: [], asked: [], work: [], go: 0, next: START + 500 }); },
    print: d => `answer ${n(d.answer, 0)} (${n(d.slowest, 0)}) ms   snaps/min (biggest): self ${n(d.self)} (${n(d.selfTop)}), other ${n(d.other)} (${n(d.otherTop)}), ball ${n(d.ball)} (${n(d.ballTop)})   other ${n(d.lag, 0)} ms behind, ${n(d.left, 2)} off, ball ${n(d.ballLag, 0)} ms, ${n(d.ballLeft, 2)} off   work ${n(d.work, 2)} (${n(d.workTop, 2)}) ms`,
  };
}

async function court(gameId) {
  const views = [];
  for (const seat of [0, 1]) views.push((await import(`${pathToFileURL(join(src, `games/${gameId}/view.js`))}?copy=${++copies}`)).view);
  const TOP = .82, SNAP = 6;   // the fastest anything goes (units a ms), and how far past it counts
  const press = (d, type, key) => d.root.on[type]({ type, key, preventDefault() {} });
  // A player: runs under the ball they see (a moment late), jumps at it when it's near, serves when they can.
  function steer(d, T, rand) {
    if (T < d.next) return;
    const s = d.seen[d.seen.length - 12], keys = [];
    if (s && s.ball && s.players[d.seat]) {
      const me = s.players[d.seat], far = d.seat ? s.ball.x > 300 : s.ball.x < 340, x = far ? s.ball.x + (d.seat ? 22 : -22) : [100, 520][d.seat];
      if (Math.abs(x - me.x) > 12) keys.push(x < me.x ? "a" : "d");
      if (far && Math.abs(s.ball.x - me.x) < 70 && s.ball.y > 40) keys.push("w");
      if (rand() < .1) keys.push("s");
      if (rand() < .3) keys.push(" ");
    }
    for (const k of d.held) if (!keys.includes(k)) press(d, "keyup", k);
    for (const k of keys) if (!d.held.includes(k)) press(d, "keydown", k);
    Object.assign(d, { held: keys, next: T + 70 + rand() * 160 });
  }
  function record(d, t) {
    const html = d.layer.innerHTML, players = [];
    for (const m of html.matchAll(/<g transform="translate\((\S+) (\S+)\) scale\((-?1) 1\)">/g)) players[m[3] === "1" ? 0 : 1] = { t, x: +m[1], y: +m[2] };
    const b = /<g transform="translate\((\S+) (\S+)\)[^>]*><circle r="15"/.exec(html);
    d.seen.push({ t, players, ball: b && { t, x: +b[1], y: +b[2] } });
  }
  function report(d, o) {
    const seen = d.seen.filter(s => s.t > SETTLED && s.ball && s.players.length === 2), who = { self: s => s.players[d.seat], other: s => s.players[1 - d.seat], ball: s => s.ball }, out = {};
    // Everyone goes back to their place for a new rally: a snap that is in the match itself.
    const restart = s => Math.abs(s.players[0].y - 252) < 3 && Math.abs(s.players[1].y - 252) < 3 && Math.abs(s.players[0].x - 100) < 25 && Math.abs(s.players[1].x - 500) < 25;
    for (const [k, of] of Object.entries(who)) {
      const over = seen.slice(1).map((b, i) => restart(b) || restart(seen[i]) ? 0 : Math.hypot(of(b).x - of(seen[i]).x, of(b).y - of(seen[i]).y) - TOP * (b.t - seen[i].t + 20)).filter(x => x > SNAP);
      out[k] = perMinute(over.length); out[k + "Top"] = Math.max(0, ...over);
    }
    const path = (dev, from) => dev.seen.filter(s => s.t > from && s.players.length === 2).map(s => s.players[1 - d.seat]);
    const shake = p => rms(p.slice(2).map((c, i) => { const a = p[i], b = p[i + 1], u = 16.7 / (b.t - a.t), v = 16.7 / (c.t - b.t); return Math.hypot((c.x - b.x) * v - (b.x - a.x) * u, (c.y - b.y) * v - (b.y - a.y) * u); }).filter(x => x < 60));
    return { ...out, ...trail(path(d, SETTLED), path(o, START)), shake: shake(path(d, SETTLED)) / shake(path(o, SETTLED)), work: mean(d.work), workTop: quantile(d.work, .99) };
  }
  return {
    settings: { target: 15 }, quiet: true, views, steer, record, report,
    mounted(d, [, , layer]) { Object.assign(d, { layer, root: d.stage.kids[0], seen: [], work: [], held: [], next: START + 500 }); },
    print: d => `snaps/min (biggest): self ${n(d.self)} (${n(d.selfTop)}), other ${n(d.other)} (${n(d.otherTop)}), ball ${n(d.ball)} (${n(d.ballTop)})   behind ${n(d.lag, 0)} ms, ${n(d.left, 2)} off, shake ×${n(d.shake, 2)}   work ${n(d.work, 2)} (${n(d.workTop, 2)}) ms`,
  };
}

const GAMES = { touchhockey: hockey, airhockey: hockey, mortagua: arena, portals, penacova: badminton, cabeceiras: heads, espinho: court };

async function play(gameId, net, seed) {
  const { views, settings, ...kind } = await GAMES[gameId](gameId);
  const game = (await load(`games/${gameId}/index.js`)).default;
  const clockMod = await optional("clock.js"), liveMod = await optional("live.js");
  const rand = random(seed), queue = [];
  let T = START, order = 0;                          // the true time, which is the host's clock
  const later = (t, run) => { queue.push({ t, order: order++, run }); };

  // The link. Reliable messages arrive in order, a lost one after being sent again (holding up those behind
  // it); the others arrive whenever they do, or never.
  const lane = () => { let free = 0; return (deliver, reliable) => {
    const trip = () => net.delay - net.jitter * Math.log(1 - rand());
    let t = T + trip();
    if (reliable) { for (let wait = Math.max(120, net.delay * 3); rand() < net.loss; wait *= 2) t += wait; t = free = Math.max(t, free); }
    else if (rand() < net.loss) return;
    later(t, deliver);
  }; };
  const toGuest = lane(), toHost = lane();

  const SKEW = 7321.4;                             // the guest's own clock is this far ahead
  const guestLocal = () => Math.floor(T + SKEW), guestClock = clockMod && new clockMod.HostClock();
  let offset = 0;                                  // as ui.js had it: set by each room message
  const devices = [0, 1].map(seat => ({ seat, view: views[seat], frame: null, own: [], other: [], clock: [], wander: rand() * 9,
    now: seat === 0 ? () => Math.floor(T) : () => guestClock ? guestClock.now(guestLocal()) : guestLocal() + offset }));
  const [host, guest] = devices, as = (d, f) => { const was = device; device = d; try { return f(); } finally { device = was; } };

  let G = game.newGame([{ name: "a", color: "#d00" }, { name: "b", color: "#00d" }], settings, T);
  let sent = 0, refused = 0;
  const show = (d, g) => as(d, () => d.view.render(g, d.ctx));
  function broadcast() {
    const g = JSON.parse(JSON.stringify(G)), now = Math.floor(T);
    show(host, G);
    toGuest(() => { if (guestClock) guestClock.heard(now, guestLocal()); else offset = now - guestLocal(); show(guest, g); }, true);
  }
  function hostAct(seat, a) { const next = game.act(G, seat, a, Math.floor(T)); sent++; if (next) { G = next; broadcast(); } else if (!(G.log || []).some(h => h.at === a.at && h.seat === seat)) refused++; }
  // Hits that came with live data (src/shared.js), as host.js hostLive takes them.
  function hostLive(seat, data) {
    if (!game.shared) return;
    for (const a of game.shared.acts(data)) { const next = game.act(G, seat, a, Math.floor(T)); if (next) { G = next; broadcast(); } }
  }

  // Live data. Views that only need the newest go over the unordered lane, stamped, checked and repeated by live.js.
  for (const d of devices) {
    const other = devices[1 - d.seat], out = d === host ? toGuest : toHost, fast = !!(liveMod && d.view.latest);
    const inbox = liveMod && new liveMod.LiveInbox();
    other.hear = (seat, data, when) => { if (!inbox || inbox.fresh(seat, when)) as(other, () => other.view.live(seat, data, when)); };
    const ship = (seat, data, when) => {
      out(() => { other.hear(seat, data, when); if (d !== host) hostLive(seat, data); }, !fast);
      if (d === host) later(T, () => hostLive(seat, data));
    };
    const outbox = liveMod && new liveMod.LiveOutbox(ship, (f, ms) => { let on = true; later(T + ms, () => on && f()); return () => { on = false; }; });
    d.ctx = { mine: [d.seat], seats: [{}, {}], you: () => false, viewing: null, quiet: !!kind.quiet, now: d.now, redraw() {},
      act: (a, seat) => { const copy = { ...a }; if (d === host) later(T, () => hostAct(seat, copy)); else toHost(() => hostAct(seat, copy), true); },
      live: (data, seat) => outbox ? outbox.send(seat, data, d.now(), fast) : ship(seat, { ...data }) };
    made.length = 0;
    as(d, () => d.view.mount(d.stage = new Node_(), d.ctx));
    kind.mounted(d, [...made]);
  }
  broadcast();

  const end = T + SECONDS * 1000;
  devices.forEach((d, i) => {
    const ms = 1000 / net.fps[i];
    const tick = () => {
      as(d, () => kind.steer(d, T, rand));
      const f = d.frame; d.frame = null;
      const began = performance.now();
      if (f) as(d, () => f(T));
      if (d.work) d.work.push(performance.now() - began);
      kind.record(d, T);
      d.clock.push(d.now() - T);
      later(T + ms * (.97 + .06 * rand()), tick);
    };
    later(T + rand() * ms, tick);
  });
  const beat = () => { const next = game.tick(G, Math.floor(T)); if (next) { G = next; broadcast(); } if (G.done) { G = game.newGame(G.players, settings, T); broadcast(); } later(T + 250, beat); };
  later(T + 250, beat);
  if (guestClock) {
    const ping = () => { const s = guestLocal(); toHost(() => { const now = Math.floor(T); toGuest(() => guestClock.round(s, now, guestLocal()), false); }, false); };
    for (const t of clockMod.PING_BURST) later(T + t, ping);
    const every = () => { ping(); later(T + 3000, every); };
    later(T + 3000, every);
  }
  while (T < end) {
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].t < queue[best].t || (queue[i].t === queue[best].t && queue[i].order < queue[best].order)) best = i;
    const e = queue[best]; queue[best] = queue[queue.length - 1]; queue.pop();
    T = e.t; e.run();
  }

  const c = guest.clock.slice(180), jump = Math.max(...c.slice(1).map((x, i) => Math.abs(x - c[i])));
  return { clockMean: mean(c), clockSd: Math.sqrt(mean(c.map(x => (x - mean(c)) ** 2))), clockJump: jump, guest: kind.report(guest, host), host: kind.report(host, guest), sent, refused };
}

const average = rs => typeof rs[0] === "number" ? mean(rs) : Object.fromEntries(Object.keys(rs[0]).map(k => [k, average(rs.map(r => r[k]))]));
const n = (x, d = 1) => x.toFixed(d).padStart(6);
const out = [];
for (const gameId of opt.game ? [opt.game] : Object.keys(GAMES)) {
  console.log(`\n${gameId}, ${opt.ref || "working tree"}: ${SEEDS} × ${SECONDS} s`);
  for (const net of NETS.filter(x => !opt.net || x.id === opt.net)) {
    const runs = [];
    for (let s = 1; s <= SEEDS; s++) runs.push(await play(gameId, net, s * 7919));
    const r = average(runs);
    out.push({ gameId, net: net.id, ...r });
    console.log(`${net.id} (${net.delay} ms ±${net.jitter}, ${net.loss * 100}% lost, ${net.fps.join("/")} fps): clock off ${n(r.clockMean)}, sd ${n(r.clockSd)}, jump ${n(r.clockJump)} ms; sent ${r.sent.toFixed(0)}, refused ${r.refused.toFixed(1)}`);
    const { print } = await GAMES[gameId](gameId);
    for (const who of ["guest", "host"]) console.log(`  ${who.padEnd(5)} ${print(r[who])}`);
  }
}
if (opt.json) console.log(JSON.stringify(out));
process.exit(0);
