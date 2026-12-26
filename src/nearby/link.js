// A link straight between two devices on the same Wi-Fi or phone hotspot, set up without any server: the host
// makes an offer, the guest answers it, and the two tickets (ticket.js) travel as QR codes. What comes out is
// a PipeConn (pipe.js), so host.js and client.js treat it like every other link. `nearby` marks it.
import { PipeConn } from "../pipe.js";
import { pack, unpack, readSdp, writeSdp } from "./ticket.js";

const GATHER = 3000;          // ms to find this device's addresses
const LINKING = 12000;        // ms to link up once each end has the other's ticket
const PART = 16000;           // characters in one message: browsers differ in how much they take at once
const LONGEST = 4e6;          // characters put together from parts, against a far end that never stops

// Host: {ticket, answer(reply) -> is it one for this offer?, conn}. Null when this device has no address to give.
export async function offerLink() {
  const { pc, conn } = open();
  await pc.setLocalDescription(await pc.createOffer());
  const mine = await found(pc);
  if (!mine) { conn.close(); return null; }
  const ticket = pack(mine);
  let answered = false;
  return { ticket, conn, answer(reply) {
    const theirs = !answered && unpack(reply, ticket);
    if (!theirs) return false;
    answered = true;
    const waiting = setTimeout(() => conn.close(), LINKING);
    for (const event of ["open", "close"]) conn.on(event, () => clearTimeout(waiting));
    pc.setRemoteDescription({ type: "answer", sdp: writeSdp(theirs, true) }).catch(() => conn.close());
    return true;
  } };
}
// Guest: {ticket, conn} for the reply to the offer's ticket. The link opens once the host has read it, however
// long that takes: until then the browser may well think it failed.
export async function answerLink(offer) {
  const { pc, conn } = open();
  await pc.setRemoteDescription({ type: "offer", sdp: writeSdp(unpack(offer), false) });
  await pc.setLocalDescription(await pc.createAnswer());
  const mine = await found(pc);
  if (!mine) { conn.close(); return null; }
  return { ticket: pack(mine, offer), conn };
}

function open() {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const channel = pc.createDataChannel("nearby", { negotiated: true, id: 0 });
  const conn = new PipeConn("nearby", text => { if (channel.readyState === "open") for (const part of split(text)) channel.send(part); },
    () => { channel.close(); setTimeout(() => pc.close(), 1000); });   // what was just sent still goes out
  conn.nearby = true;
  conn.peerConnection = pc;   // for the fast lane (fast.js)
  const got = joiner(msg => conn.emit("data", msg), () => conn.close());
  channel.onopen = () => conn.opened();
  channel.onmessage = e => got(e.data);
  channel.onclose = () => conn.close();
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" && conn.open) conn.close(); };
  return { pc, conn };
}
// This device's side of the link, once the browser has found its addresses.
async function found(pc) {
  if (pc.iceGatheringState !== "complete") await new Promise(done => {
    setTimeout(done, GATHER);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") done(); });
  });
  return readSdp(pc.localDescription.sdp);
}

// Long messages go in parts: "+" and a piece for all but the last, which starts with "=".
export function split(text) {
  const parts = [];
  while (text.length > PART) {
    const n = /[\ud800-\udbff]/.test(text[PART - 1]) ? PART - 1 : PART;   // not through the middle of a letter
    parts.push("+" + text.slice(0, n));
    text = text.slice(n);
  }
  return [...parts, "=" + text];
}
export function joiner(got, broken) {
  let kept = "";
  return part => {
    if (typeof part !== "string" || kept.length + part.length > LONGEST) { broken(); return; }
    kept += part.slice(1);
    if (part[0] !== "=") return;
    let msg;
    try { msg = JSON.parse(kept); } catch { msg = undefined; }
    kept = "";
    if (msg !== undefined) got(msg);
  };
}
