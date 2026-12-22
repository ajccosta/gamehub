// How smooth a table game looks between two devices over a bad connection, measured in virtual time.
//
//   node tools/netplay.mjs [--ref <git ref>] [--game touchhockey|airhockey] [--seconds 120] [--seeds 3] [--net <name>]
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
// What it prints, per device, in table widths (%) unless said otherwise:
//   clock    how far the guest's idea of the host's clock is off: its spread (sd) and biggest change between two frames, ms
//   jumps    frames a minute where the puck moved 5% of the table further than it can fly (a snap), and the biggest such excess
//   uneven   how much the puck's step changes from one frame to the next (99th percentile)
//   paddle   the other player's paddle: how far behind the real one (ms, best fit), what's left after that lag (rms),
//            and its shake (how much its step changes from frame to frame, rms, over the real paddle's)
//   hits     hits sent, and how many the host turned down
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
    this.clientWidth = 400; this.clientHeight = 700; this.kids = []; this.classList = { add() {}, toggle() {} }; }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...n) { this.kids.push(...n); }
  prepend(...n) { this.kids.unshift(...n); }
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

async function play(gameId, net, seed) {
  const rules = await load(`games/${gameId}/rules.js`), art = await load(`games/${gameId}/art.js`), { makeView } = await load("games/airhockey/view.js");
  const game = (await load(`games/${gameId}/index.js`)).default;
  const clockMod = await optional("clock.js"), liveMod = await optional("live.js");
  const rand = random(seed), queue = [];
  let T = 1e6, order = 0;                          // the true time, which is the host's clock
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
  const devices = [0, 1].map(seat => ({ seat, view: makeView(rules, art), frame: null, puck: [], other: [], own: [], clock: [], target: null, wander: rand() * 9,
    now: seat === 0 ? () => Math.floor(T) : () => guestClock ? guestClock.now(guestLocal()) : guestLocal() + offset }));
  const [host, guest] = devices, as = (d, f) => { const was = device; device = d; try { return f(); } finally { device = was; } };

  let G = game.newGame([{ name: "a", color: "#d00" }, { name: "b", color: "#00d" }], { target: 15 }, T);
  let sent = 0, refused = 0;
  const show = (d, g) => as(d, () => d.view.render(g, d.ctx));
  function broadcast() {
    const g = JSON.parse(JSON.stringify(G)), now = Math.floor(T);
    show(host, G);
    toGuest(() => { if (guestClock) guestClock.heard(now, guestLocal()); else offset = now - guestLocal(); show(guest, g); }, true);
  }
  function hostAct(seat, a) { const next = game.act(G, seat, a, Math.floor(T)); sent++; if (next) { G = next; broadcast(); } else refused++; }

  // Live data. Views that only need the newest go over the unordered lane, stamped, checked and repeated by live.js.
  for (const d of devices) {
    const other = devices[1 - d.seat], out = d === host ? toGuest : toHost, fast = !!(liveMod && d.view.latest);
    const inbox = liveMod && new liveMod.LiveInbox();
    other.hear = (seat, data, when) => { if (!inbox || inbox.fresh(seat, when)) as(other, () => other.view.live(seat, data, when)); };
    const ship = (seat, data, when) => out(() => other.hear(seat, data, when), !fast);
    const outbox = liveMod && new liveMod.LiveOutbox(ship, (f, ms) => { let on = true; later(T + ms, () => on && f()); return () => { on = false; }; });
    d.ctx = { mine: [d.seat], seats: [{}, {}], you: () => false, viewing: null, now: d.now, redraw() {},
      act: (a, seat) => { const copy = { ...a }; if (d === host) later(T, () => hostAct(seat, copy)); else toHost(() => hostAct(seat, copy), true); },
      live: (data, seat) => outbox ? outbox.send(seat, data, d.now(), fast) : ship(seat, { ...data }) };
    made.length = 0;
    as(d, () => d.view.mount(new Node_(), d.ctx));
    // In the order the view makes them: the table, its layer, the ring, the puck and the two paddles.
    [d.svg, , , d.puckEl, d.mal0, d.mal1] = made;
  }
  broadcast();

  // A player: strikes a puck on their half (seen a moment late), else guards, never quite still.
  const { W, H, home } = rules, side = (seat, y) => seat === 0 ? y > H / 2 : y < H / 2;
  function steer(d) {
    const p = d.puck.length > 6 ? d.puck[d.puck.length - 6] : null, h = home(d.seat), t = T / 1000 + d.wander;
    let x = h.x + W * .16 * Math.sin(t * 2.3) + W * .06 * Math.sin(t * 7.1), y = h.y + H * .04 * Math.sin(t * 3.7);
    if (p && side(d.seat, p.y)) {
      const dir = d.seat === 0 ? 1 : -1, dy = (d.y ?? h.y) - p.y;
      x = p.x + W * .03 * Math.sin(t * 5); y = dy * dir > 0 ? p.y - dir * H * .02 : p.y + dir * H * .15;
    }
    // A hand gets there over a tenth of a second or so.
    d.x = (d.x ?? h.x) + (x - (d.x ?? h.x)) * .18; d.y = (d.y ?? h.y) + (y - (d.y ?? h.y)) * .18;
    as(d, () => d.svg.on.pointermove({ clientX: d.x, clientY: d.y, type: "pointermove", preventDefault() {} }));
  }
  const drawn = (d, seat) => at(seat ? d.mal1 : d.mal0);
  const end = T + SECONDS * 1000;
  devices.forEach((d, i) => {
    const ms = 1000 / net.fps[i];
    const tick = () => {
      steer(d);
      const f = d.frame; d.frame = null;
      if (f) as(d, () => f(T));
      d.puck.push({ t: T, ...at(d.puckEl) });
      d.own.push({ t: T, ...drawn(d, d.seat) }); d.other.push({ t: T, ...drawn(d, 1 - d.seat) });
      d.clock.push(d.now() - T);
      later(T + ms * (.97 + .06 * rand()), tick);
    };
    later(T + rand() * ms, tick);
  });
  const beat = () => { const next = game.tick(G, Math.floor(T)); if (next) { G = next; broadcast(); } if (G.done) { G = game.newGame(G.players, { target: 15 }, T); broadcast(); } later(T + 250, beat); };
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

  // ---- what they saw, from the third second on ----
  const report = (d, o) => {
    const maxV = gameId === "airhockey" ? .45 : 1.5, pct = 100 / W;
    const steps = [], excess = [];
    let before = null;
    for (let i = 1; i < d.puck.length; i++) {
      const a = d.puck[i - 1], b = d.puck[i];
      if (b.t < 1e6 + 3000) continue;
      const step = Math.hypot(b.x - a.x, b.y - a.y), serve = Math.abs(b.x - W / 2) < .01 && step > W * .1;
      if (serve) { before = null; continue; }      // back to the middle after a goal
      const over = step - maxV * (b.t - a.t) * 1.05;
      if (over > W * .05) excess.push(over * pct);
      const v = step / (b.t - a.t) * 16.7;
      if (before !== null) steps.push(Math.abs(v - before) * pct);
      before = v;
    }
    // The other paddle against where it really was, a while ago.
    const real = o.own, where = t => { let lo = 0, hi = real.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (real[m].t <= t) lo = m; else hi = m; }
      const a = real[lo], b = real[hi], k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1))); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
    const seen = d.other.filter(p => p.t > 1e6 + 3000);
    let lag = 0, left = Infinity;
    for (let l = 0; l <= 400; l += 5) { const e = rms(seen.map(p => { const w = where(p.t - l); return Math.hypot(p.x - w.x, p.y - w.y) * pct; })); if (e < left) { left = e; lag = l; } }
    const shake = path => { const out = []; for (let i = 2; i < path.length; i++) { const [a, b, c] = path.slice(i - 2, i + 1), u = 16.7 / (b.t - a.t), v = 16.7 / (c.t - b.t);
      out.push(Math.hypot((c.x - b.x) * v - (b.x - a.x) * u, (c.y - b.y) * v - (b.y - a.y) * u) * pct); } return rms(out); };
    return { jumps: excess.length / (SECONDS - 3) * 60, biggest: Math.max(0, ...excess), uneven: quantile(steps, .99), lag, left, shake: shake(seen) / shake(real.filter(p => p.t > 1e6 + 3000)) };
  };
  const c = guest.clock.slice(180), jump = Math.max(...c.slice(1).map((x, i) => Math.abs(x - c[i])));
  return { clockMean: mean(c), clockSd: Math.sqrt(mean(c.map(x => (x - mean(c)) ** 2))), clockJump: jump, guest: report(guest, host), host: report(host, guest), sent, refused };
}

const average = rs => typeof rs[0] === "number" ? mean(rs) : Object.fromEntries(Object.keys(rs[0]).map(k => [k, average(rs.map(r => r[k]))]));
const n = (x, d = 1) => x.toFixed(d).padStart(6);
const out = [];
for (const gameId of opt.game ? [opt.game] : ["touchhockey", "airhockey"]) {
  console.log(`\n${gameId}, ${opt.ref || "working tree"}: ${SEEDS} × ${SECONDS} s`);
  for (const net of NETS.filter(x => !opt.net || x.id === opt.net)) {
    const runs = [];
    for (let s = 1; s <= SEEDS; s++) runs.push(await play(gameId, net, s * 7919));
    const r = average(runs);
    out.push({ gameId, net: net.id, ...r });
    console.log(`${net.id} (${net.delay} ms ±${net.jitter}, ${net.loss * 100}% lost, ${net.fps.join("/")} fps): clock off ${n(r.clockMean)}, sd ${n(r.clockSd)}, jump ${n(r.clockJump)} ms; hits ${r.sent.toFixed(0)}, refused ${r.refused.toFixed(1)}`);
    for (const who of ["guest", "host"]) { const d = r[who]; console.log(`  ${who.padEnd(5)} puck: ${n(d.jumps)} jumps/min, biggest ${n(d.biggest)}%, uneven ${n(d.uneven, 2)}%   paddle: ${n(d.lag, 0)} ms behind, ${n(d.left, 2)}% off, shake ×${n(d.shake, 2)}`); }
  }
}
if (opt.json) console.log(JSON.stringify(out));
process.exit(0);
