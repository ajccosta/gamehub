// A player's link to the host, by whichever way gets through first:
// - WebRTC (PeerJS): straight between the devices, or through the TURN relay when they can't see each
//   other (src/ice.js);
// - a pipe through the matchmaking server (src/pipe.js), tried too when WebRTC hasn't opened after
//   PIPE_AFTER, and from the start next time for a host that needed it.
// The result behaves like a PeerJS DataConnection, so client.js doesn't care which way won.
//
// Each attempt sends the matchmaking server a short report: which way won and how long it took, or,
// when nothing got through, what WebRTC tried. relay/deploy-matchmaker.sh --reports sums them up.
//
// `?net=pipe` in the page's address skips WebRTC, and `?net=relay` keeps WebRTC to the TURN relay
// (net.js), to try those ways on a network where the direct one works.
import { PipeConn, dialPipe } from "./pipe.js";
import { serverURL, NET } from "./net.js";

const PIPE_AFTER = 6000;
const REPORT_AFTER = 5000;   // an attempt dropped sooner was just superseded, not a failure
const piped = new Set();     // hosts we last reached by pipe

export function dial(peer, to) {
  const link = new PipeConn(to, () => {}, () => {});
  const started = Date.now(), tries = [];
  let won = null, rtc = null, gone = false;
  // The server doesn't know the host (PeerJS says so on the peer, the pipe with 4404): the room is
  // gone, not the network.
  const unavailable = e => { if (e.type === "peer-unavailable" && String(e.message).includes(to)) gone = true; };
  peer.on("error", unavailable);
  function attempt(c, via) {
    tries.push(c);
    c.on("open", () => {
      if (won || closing) { c.close(); return; }
      won = c;
      link.via = via;
      link.send = msg => c.send(msg);
      link.peerConnection = c.peerConnection;  // for the fast lane (fast.js); a pipe has none
      for (const o of tries) if (o !== c) o.close();
      if (via === "pipe") piped.add(to); else piped.delete(to);
      link.opened();
      describe(rtc, via === "rtc").then(d => report({ ok: true, via, ms: Date.now() - started, ...d }));
    });
    c.on("data", msg => { if (c === won) link.emit("data", msg); });
    // WebRTC giving up early (no route at all) is no reason to wait for the timer.
    c.on("close", () => { if (c === won) link.ended(); else if (c === rtc && !won) tryPipe(); });
    c.on("error", () => { if (c === won) { link.ended(); c.close(); } else if (c === rtc && !won) tryPipe(); });
  }
  let pipeTimer = null, pipeTried = false, closing = false;
  function tryPipe() {
    clearTimeout(pipeTimer);
    if (pipeTried || won || closing) return;
    pipeTried = true;
    attempt(dialPipe(peer, to), "pipe");
  }
  if (NET !== "pipe") attempt(rtc = peer.connect(to, { reliable: true }), "rtc");
  pipeTimer = setTimeout(tryPipe, NET === "pipe" || piped.has(to) ? 0 : PIPE_AFTER);
  link.closeWire = () => {
    closing = true;
    peer.off("error", unavailable);
    clearTimeout(pipeTimer);
    if (!won && Date.now() - started > REPORT_AFTER) {
      const ms = Date.now() - started;
      gone ||= tries.some(c => c.code === 4404);
      describe(rtc, false).then(d => { report({ ok: false, ms, ...(gone && { gone }), ...d }); for (const c of tries) c.close(); });
    } else for (const c of tries) c.close();
  };
  return link;
}

// What WebRTC found: the kinds of address each side offered ("host", "srflx" = seen from outside,
// "relay" = TURN, with the protocol), the state it reached and, when it linked, the pair it used.
async function describe(rtc, linked) {
  const pc = rtc && rtc.peerConnection;
  const out = { net: (navigator.connection && navigator.connection.type) || "", mobile: /Mobi|Android/i.test(navigator.userAgent) };
  if (!pc) return out;
  try {
    const stats = await pc.getStats(), local = new Set(), remote = new Set();
    let pair = null;
    const kind = c => `${c.candidateType}/${c.relayProtocol || c.protocol}`;
    stats.forEach(r => {
      if (r.type === "local-candidate") local.add(kind(r));
      else if (r.type === "remote-candidate") remote.add(kind(r));
      else if (r.type === "transport" && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId);
      else if (r.type === "candidate-pair" && r.selected) pair = r;
    });
    Object.assign(out, { ice: pc.iceConnectionState, local: [...local], remote: [...remote] });
    if (linked && pair) {
      const a = stats.get(pair.localCandidateId), b = stats.get(pair.remoteCandidateId);
      if (a) out.mine = kind(a);
      if (b) out.theirs = kind(b);
    }
  } catch {}
  return out;
}

const REPORT = serverURL("/report");
function report(r) {
  try { fetch(REPORT, { method: "POST", body: JSON.stringify(r), keepalive: true }).catch(() => {}); } catch {}
}
