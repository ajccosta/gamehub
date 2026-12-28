// How a phone and the screen it controls find each other, by the hub's own means: its matchmaking server, a direct
// link with a fast lane (fast.js), and the relay or the pipe when nothing else gets through (link.js).
import { loadIce, peerOptions } from "../net.js";
import { dial } from "../link.js";
import { listenPipe } from "../pipe.js";
import { openFast, fastReady, sendFast, tryFast } from "../fast.js";
import { PEER } from "./wire.js";

const SILENT = 8000, LINKING = 25000, SERVER = 15000, AGAIN = [300, 1000, 2000, 4000, 8000];
const wait = ms => new Promise(done => setTimeout(done, ms));
const fail = why => Object.assign(new Error(why), { why });
let ice = null;
const ready = () => ice ||= loadIce();

// A link that closes itself when the other end falls silent.
//   on("data" | "close", f)   send(msg)   close()
//   quick(msg)                what's soon out of date: neither waits for nor resends what got lost
function wrap(conn) {
  const heard = [], ended = [];
  let last = Date.now(), over = false;
  const got = msg => { last = Date.now(); if (!msg || typeof msg !== "object" || msg.still) return; for (const f of heard) f(msg); };
  const end = () => { if (over) return; over = true; clearInterval(beat); for (const f of ended) f(); };
  const close = () => { try { conn.close(); } catch {} end(); };
  const beat = setInterval(() => { if (Date.now() - last > SILENT) close(); else link.quick({ still: 1 }); }, 1000);
  const link = {
    on: (event, f) => { (event === "data" ? heard : ended).push(f); },
    send(msg) { if (!over) try { conn.send(msg); } catch { close(); } },
    // Both ways until something has come back on the fast lane.
    quick(msg) { if (!over) try { if (!fastReady(conn)) tryFast(conn, msg); sendFast(conn, msg); } catch { close(); } },
    close,
  };
  conn.on("data", got); conn.on("close", end); conn.on("error", close);
  openFast(conn, got);
  return link;
}
// Known to the server for as long as it lives. Links already open go on without it.
const stay = peer => peer.on("disconnected", () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch {} }, 1500));

// The screen: waits for phones at `place` -> {close}. `joined` gets each one's link, `lost` runs if the server gives
// up on it. Rejects with why: "taken" (another screen is there) or "server".
export async function openPlace(place, joined, lost) {
  await ready();
  const peer = new Peer(PEER + place.toLowerCase(), peerOptions());
  let closed = false;
  try {
    await new Promise((done, no) => { peer.on("open", done); peer.on("error", no); setTimeout(() => no(new Error("slow")), SERVER); });
  } catch (e) { peer.destroy(); throw fail(e.type === "unavailable-id" ? "taken" : "server"); }
  const accept = conn => conn.open ? joined(wrap(conn)) : conn.on("open", () => joined(wrap(conn)));
  peer.on("connection", accept);
  const stop = listenPipe(peer, accept);
  stay(peer);
  peer.on("close", () => { stop(); if (!closed) lost(); });
  return { close() { closed = true; stop(); setTimeout(() => peer.destroy(), 300); } };
}

// The phone: goes to `place`, and back to it whenever the link drops, until closed -> {close, hurry}. `joined` gets
// each new link, `waiting` why there's none: "" at first or when it dropped, "nobody", "server" or "unreachable".
export function seek(place, { joined, waiting }) {
  const to = PEER + place.toLowerCase();
  let left = false, peer = null, now = null, tries = 0, wake = () => {};
  const once = () => new Promise((done, no) => {
    const p = peer = new Peer(peerOptions());
    let conn = null;
    const stop = why => { clearTimeout(timer); no(fail(why)); if (conn) conn.close(); p.destroy(); };
    const timer = setTimeout(() => stop("unreachable"), LINKING);
    p.on("error", e => { if (e.type === "peer-unavailable") stop("nobody"); else if (!p.open && !conn) stop("server"); });
    p.on("open", () => {
      if (conn) return;
      conn = dial(p, to);
      conn.on("open", () => { clearTimeout(timer); stay(p); done(wrap(conn)); });
      conn.on("close", () => stop("unreachable"));
    });
  });
  (async () => {
    await ready();
    let why = "";
    while (!left) {
      waiting(why);
      try {
        now = await once();
        if (left) { now.close(); break; }
        why = ""; tries = 0;
        const gone = new Promise(done => now.on("close", done));
        joined(now);
        await gone;
      } catch (e) { why = e.why || "unreachable"; }
      now = null;
      if (peer) peer.destroy();
      if (left) break;
      waiting(why);
      await Promise.race([wait(AGAIN[Math.min(tries++, AGAIN.length - 1)]), new Promise(done => { wake = done; })]);
    }
  })();
  return {
    hurry() { tries = 0; wake(); },
    close() { left = true; wake(); if (now) now.close(); const p = peer; setTimeout(() => p && p.destroy(), 300); },
  };
}
