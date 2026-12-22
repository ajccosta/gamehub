// The fast lane: a second way to send on a player's WebRTC link that neither waits for nor resends what
// got lost, so one lost message doesn't hold up the ones behind it. For what is soon out of date (live
// data, see live.js) and for timing the link (clock.js). Everything else keeps to the link itself.
//
// Both ends open the same channel by number, so nothing about it goes through PeerJS, which allows one
// channel a link. The guest says it knows the fast lane when it says hello, the host opens its end and says
// so in its next pong, then the guest opens its own. Until something has arrived on it, or when there is
// none (a pipe, an older version at the other end), sendFast uses the ordinary link.
const LANE = 100;          // the channel's number: PeerJS's own is 0 or 1
const FULL = 16000;        // bytes waiting to go out: more would only arrive late, so drop them

// Opens this end of the lane on `conn`, handing `got` what arrives. Without WebRTC there's nothing to open.
export function openFast(conn, got) {
  const pc = conn.peerConnection;
  if (conn.fast || !pc) return;
  let channel;
  try { channel = pc.createDataChannel("fast", { negotiated: true, id: LANE, ordered: false, maxRetransmits: 0 }); } catch { return; }
  const lane = conn.fast = { channel, heard: false };
  channel.onmessage = e => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    lane.heard = true;
    if (msg && typeof msg === "object") got(msg);
  };
}

export const fastReady = conn => !!conn.fast && conn.fast.heard && conn.fast.channel.readyState === "open";

export function sendFast(conn, msg) {
  if (!fastReady(conn)) { conn.send(msg); return; }
  if (conn.fast.channel.bufferedAmount < FULL) conn.fast.channel.send(JSON.stringify(msg));
}

// Says something on the lane whether or not the other end has been heard: how each end finds out it works.
export function tryFast(conn, msg) {
  if (conn.fast && conn.fast.channel.readyState === "open") conn.fast.channel.send(JSON.stringify(msg));
}
