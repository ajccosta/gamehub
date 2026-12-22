// Two real browsers playing each other over a real WebRTC link made worse on purpose, and what each saw.
//
//   node tools/netlab.mjs [--ref <git ref>] [--game airhockey|touchhockey] [--rtt 50,100,200] [--seconds 40]
//                         [--slow 1] [--shots <dir>] [--serve <port>] [--json]
//
// Nothing outside this computer is used: the pages, and the matchmaking PeerJS needs, come from a small
// server in here. It needs the installed Chrome (CHROME=<path> for another), run without a window and with
// a throwaway profile. `--ref` plays an older version of the site instead, `--ref-guest` only on the
// guest's side (an old app against a new site; `.` is the version here); `--slow 4` makes the guest's processor 4 times slower,
// like a cheap phone's. `--serve` only serves, for opening pages by hand. measure.mjs says what is measured.
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { compare, line } from "./net/measure.mjs";

const { values: opt } = parseArgs({ options: {
  ref: { type: "string" }, "ref-guest": { type: "string" }, game: { type: "string", default: "airhockey,touchhockey" }, rtt: { type: "string", default: "50,100,200" },
  seconds: { type: "string", default: "40" }, slow: { type: "string", default: "1" }, shots: { type: "string" }, serve: { type: "string" }, json: { type: "boolean" },
} });
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, ".."), temps = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function checkout(ref) {
  if (ref === ".") ref = undefined;
  if (!ref) return root;
  const dir = mkdtempSync(join(tmpdir(), "netlab-"));
  temps.push(dir);
  execFileSync("tar", ["-x", "-C", dir], { input: execFileSync("git", ["archive", ref, "src", "vendor", "index.html", "styles.css", "package.json"], { cwd: root, maxBuffer: 1 << 30 }) });
  return dir;
}

// ---- the site and the matchmaking server ----
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const peers = new Map();
function serve(dir, port = 0) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path === "/gh/peerjs/id") { res.end(Math.random().toString(36).slice(2)); return; }
    if (path.startsWith("/gh/")) { req.resume(); res.setHeader("content-type", "application/json"); res.end("[]"); return; }
    const file = path === "/lab.js" ? join(here, "net/page.js") : join(dir, normalize(path === "/" ? "/index.html" : path));
    if (!existsSync(file) || file === dir) { res.statusCode = 404; res.end(); return; }
    let body = readFileSync(file);
    if (path === "/") body = String(body).replace("<head>", `<head><script src="/lab.js"></script>`);
    if (path === "/src/ice.js") body = String(body).replace(/export const STUN = \[[\s\S]*?\n\];/, "export const STUN = [];").replace(/export const TURN = \[[\s\S]*?\n\];/, "export const TURN = [];")
      .replace(/export const MATCHMAKER = .*/, `export const MATCHMAKER = { host: "127.0.0.1", port: ${server.address().port}, path: "/gh", secure: false };`);
    res.setHeader("content-type", TYPES[extname(file)] || (path === "/" ? "text/html" : "application/octet-stream"));
    res.setHeader("cache-control", "no-store");
    res.end(body);
  });
  // PeerJS's server, as much as two peers need: it passes their messages on. Text frames only.
  server.on("upgrade", (req, socket) => {
    const url = new URL(req.url, "http://x"), id = url.searchParams.get("id");
    if (url.pathname !== "/gh/peerjs") { socket.destroy(); return; }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64")}\r\n\r\n`);
    const send = msg => {
      const b = Buffer.from(JSON.stringify(msg)), head = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]);
      socket.write(Buffer.concat([head, b]));
    };
    peers.set(id, send);
    let buf = Buffer.alloc(0);
    socket.on("data", d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return;
        let len = buf[1] & 127, at = 2;
        if (len === 126) { len = buf.readUInt16BE(2); at = 4; }
        if (buf.length < at + 4 + len) return;
        const body = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((x, i) => x ^ buf[at + (i & 3)]), op = buf[0] & 15;
        buf = buf.subarray(at + 4 + len);
        if (op === 8) { socket.end(); return; }
        if (op !== 1) continue;
        const msg = JSON.parse(body), to = peers.get(msg.dst);
        if (msg.dst) to ? to({ ...msg, src: id }) : send({ type: "EXPIRE", src: msg.dst, dst: id });
      }
    });
    socket.on("close", () => { if (peers.get(id) === send) peers.delete(id); });
    socket.on("error", () => {});
    send({ type: "OPEN" });
  });
  return new Promise(r => server.listen(port, "127.0.0.1", () => r(server)));
}

// ---- Chrome, over its debugging pipe ----
function launch() {
  const profile = mkdtempSync(join(tmpdir(), "netlab-chrome-"));
  temps.push(profile);
  const child = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--mute-audio",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const waiting = new Map(), logs = [];
  let id = 0, buf = "";
  child.stdio[4].on("data", d => {
    buf += d;
    for (let i; (i = buf.indexOf("\0")) >= 0; buf = buf.slice(i + 1)) {
      const m = JSON.parse(buf.slice(0, i));
      if (m.id) { const { ok, no } = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
      else if (m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0"); });
  async function page(url, { width, height, mobile = false, slow = 1 }) {
    const { browserContextId } = await call("Target.createBrowserContext");
    const { targetId } = await call("Target.createTarget", { url: "about:blank", browserContextId, width, height, newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const send = (m, p) => call(m, p, sessionId);
    await send("Runtime.enable"); await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    if (slow > 1) await send("Emulation.setCPUThrottlingRate", { rate: slow });
    await send("Page.navigate", { url });
    const run = async code => {
      const r = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (code, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await run(code).catch(() => false)) return; throw new Error(`waited too long for ${code}`); };
    const shot = async file => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    return { send, run, until, shot, close: () => call("Target.disposeBrowserContext", { browserContextId }) };
  }
  return { page, logs, close: () => call("Browser.close").catch(() => {}) };
}

if (opt.serve) {
  const s = await serve(checkout(opt.ref), +opt.serve);
  console.log(`http://127.0.0.1:${s.address().port}/?delay=50&jitter=10&loss=0.02`);
} else {
  const hostSite = await serve(checkout(opt.ref)), guestSite = opt["ref-guest"] ? await serve(checkout(opt["ref-guest"])) : hostSite;
  const chrome = launch(), out = [];
  async function match(gameId, rtt) {
    // A tenth of the way as jitter, and more loss the longer the way.
    const link = rtt ? `?delay=${rtt / 2}&jitter=${rtt / 20}&loss=${rtt >= 100 ? .02 : .01}` : "", at = s => `http://127.0.0.1:${s.address().port}/${link}`;
    const [host, guest] = await Promise.all([chrome.page(at(hostSite), { width: 900, height: 900 }), chrome.page(at(guestSite), { width: 390, height: 800, mobile: true, slow: +opt.slow })]);
    for (const p of [host, guest]) await p.until("!!window.lab && !!document.querySelector('#join') && document.readyState === 'complete'");
    const code = await host.run(`lab.host("${gameId}", 0, {target: ${gameId === "airhockey" ? 10 : 15}})`);
    await host.until("lab.opened()");
    await guest.run(`lab.join("${code}")`);
    await host.until("lab.seats().then(n => n === 2)");
    await sleep(1500);
    await host.run("lab.start()");
    for (const p of [host, guest]) await p.until("!!document.querySelector('.ah-table')");
    await Promise.all([host.run(`lab.play("${gameId}", 0)`), guest.run(`lab.play("${gameId}", 1)`)]);
    const fast = (await Promise.all([host, guest].map(p => p.run("lab.fast()")))).flat().every(Boolean);
    await sleep(+opt.seconds * 500);
    if (opt.shots) { mkdirSync(opt.shots, { recursive: true }); await host.shot(join(opt.shots, `${gameId}-${rtt}-host.png`)); await guest.shot(join(opt.shots, `${gameId}-${rtt}-guest.png`)); }
    await sleep(+opt.seconds * 500);
    const [a, b] = (await Promise.all([host, guest].map(p => p.run("JSON.stringify({frames: lab.frames, flicks: lab.flicks})")))).map(s => JSON.parse(s));
    await Promise.all([host.close(), guest.close()]);
    const R = await import(pathToFileURL(join(root, `src/games/${gameId}/rules.js`))), rules = { W: R.W, PR: R.PR, MR: R.MR, maxV: gameId === "airhockey" ? .45 : 1.5 };
    const from = Math.max(a.frames[0].t, b.frames[0].t) + 2000;
    return { game: gameId, rtt, fast, host: compare(rules, a, b, 0, from), guest: compare(rules, b, a, 1, from) };
  }
  try {
    // One pair at a time per game would take long; a few pairs at once still keep 60 frames a second (it says if not).
    const jobs = opt.game.split(",").flatMap(g => opt.rtt.split(",").map(r => [g, +r]));
    while (jobs.length) out.push(...await Promise.all(jobs.splice(0, 3).map(j => match(...j))));
  } finally { chrome.close(); await sleep(500); for (const t of temps) rmSync(t, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  for (const r of out) {
    console.log(`\n${r.game}, ${opt.ref || "working tree"}${opt["ref-guest"] ? ` against a guest on ${opt["ref-guest"]}` : ""}, ${r.rtt} ms there and back${r.fast ? "" : ", NO FAST LANE"}: score ${r.host.score} / ${r.guest.score}, ${r.host.fps.toFixed(0)}/${r.guest.fps.toFixed(0)} fps`);
    for (const who of ["host", "guest"]) console.log(`  ${who.padEnd(5)} ${line(r[who])}`);
  }
  if (chrome.logs.length) console.log("\npage errors:\n" + [...new Set(chrome.logs)].join("\n"));
  if (opt.json) console.log(JSON.stringify(out));
  process.exit(0);
}
