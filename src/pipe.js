// Pipes: the last way through for players whose devices can't link up at all, not even through the
// TURN relay (networks that let only web traffic out). Messages go over a WebSocket to the matchmaking
// server, which forwards them (relay/matchmaker-server.cjs, "Pipes"). Each end gets an object that
// behaves like a PeerJS DataConnection (on, send, close, open, peer), so host.js and client.js
// handle both alike.
import { serverURL, peerToken } from "./net.js";

const URL_ = serverURL("/pipe", true);
const query = o => `${URL_}?${new URLSearchParams(o)}`;

export class PipeConn {
  constructor(peer, send, close) {
    this.peer = peer;
    this.open = false;
    this.closed = false;
    this.handlers = {};
    this.sendText = send;
    this.closeWire = close;
  }
  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  emit(event, x) { for (const fn of this.handlers[event] || []) fn(x); }
  opened() { if (this.closed || this.open) return; this.open = true; this.emit("open"); }
  send(msg) { if (this.open) this.sendText(JSON.stringify(msg)); }
  // The far end or the wire went away.
  ended() { if (this.closed) return; this.closed = true; this.open = false; this.emit("close"); }
  close() { if (this.closed) return; try { this.closeWire(); } catch {} this.ended(); }
}
const parse = text => { try { return JSON.parse(text); } catch { return undefined; } };

// Player side: a pipe to the host `to`. It opens once the server has told the host about it.
export function dialPipe(peer, to) {
  const ws = new WebSocket(query({ to, id: peer.id, token: peerToken(peer) }));
  const c = new PipeConn(to, text => ws.send(text), () => ws.close());
  ws.onmessage = e => {
    if (!c.open) { if (e.data === "open") c.opened(); return; }
    const msg = parse(e.data);
    if (msg !== undefined) c.emit("data", msg);
  };
  ws.onclose = e => { c.code = e.code; c.ended(); };
  peer.on("close", () => c.close());
  return c;
}

// Host side: one socket to the server for as long as `peer` lives, carrying every player who comes by
// pipe. `onConnection` gets each one, as PeerJS's "connection" event does.
export function listenPipe(peer, onConnection) {
  const conns = new Map();
  let ws = null, timer = null, tries = 0, stopped = false;
  function connect() {
    if (stopped || peer.destroyed) return;
    if (!peer.open) { timer = setTimeout(connect, 2000); return; }
    const sock = ws = new WebSocket(query({ id: peer.id, token: peerToken(peer) }));
    sock.onopen = () => { tries = 0; };
    sock.onmessage = e => {
      const m = parse(e.data);
      if (!m) return;
      if (m.o) {
        const id = m.o;
        if (conns.has(id)) conns.get(id).ended();
        const c = new PipeConn(id, d => sock.send(JSON.stringify({ t: id, d })), () => sock.send(JSON.stringify({ x: id })));
        conns.set(id, c);
        onConnection(c);
        c.opened();
      } else if (m.f) {
        const c = conns.get(m.f), msg = parse(m.d);
        if (c && msg !== undefined) c.emit("data", msg);
      } else if (m.c) {
        const c = conns.get(m.c);
        conns.delete(m.c);
        if (c) c.ended();
      }
    };
    sock.onclose = () => {
      if (sock !== ws) return;
      for (const c of conns.values()) c.ended();
      conns.clear();
      if (!stopped) timer = setTimeout(connect, Math.min(15000, 1000 * 2 ** tries++));
    };
  }
  function stop() { stopped = true; clearTimeout(timer); if (ws) ws.close(); }
  peer.on("close", stop);
  connect();
  return stop;
}
