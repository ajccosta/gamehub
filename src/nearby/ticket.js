// What two devices must know of each other to link up directly, small enough for a QR code. WebRTC describes
// it as a page of text (SDP), nearly all of it the same every time: a ticket keeps only what differs, as
// bytes, and the page is written again around it at the other end.
//
//   version, flags | ICE name and password | fingerprint of the certificate | addresses | for a reply, which offer
//
// A ticket comes from a camera or a microphone, so nothing in it is trusted: whatever doesn't fit exactly is refused, and no
// text of it reaches the SDP except the ICE name and password, whose letters are checked.
const VERSION = 1;
const PRINT = 32, TAG = 4;      // bytes: a SHA-256 fingerprint, and the mark of an offer
const MOST = 5;                 // addresses in a ticket; each makes the QR code denser
const ICE = /^[A-Za-z0-9+/]+$/;
const LIMITS = { ufrag: [4, 32], pwd: [22, 64] };

const hex = b => b.toString(16).padStart(2, "0");
const bytesOf = digits => digits.match(/../g).map(d => parseInt(d, 16));
const UUID = /^([\da-f]{8})-([\da-f]{4})-([\da-f]{4})-([\da-f]{4})-([\da-f]{12})\.local$/i;

// The kinds of address a device goes by, the likeliest to work first: how each is recognised, its bytes and
// back. Browsers give a made-up ".local" name instead of the address until the page has used the camera.
const KINDS = [
  { size: 4, is: a => /^\d{1,3}(\.\d{1,3}){3}$/.test(a) && a.split(".").every(n => n < 256), pack: a => a.split(".").map(Number), show: b => b.join(".") },
  { size: 16, is: a => UUID.test(a), pack: a => bytesOf(a.replace(/\.local$/i, "").replace(/-/g, "")),
    show: b => b.map(hex).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-") + ".local" },
  { size: 16, is: a => a.includes(":") && !!groups(a), pack: a => groups(a).flatMap(g => [g >> 8, g & 255]),
    show: b => Array.from({ length: 8 }, (_, i) => (b[2 * i] << 8 | b[2 * i + 1]).toString(16)).join(":") },
];
// The eight numbers of an IPv6 address, or null.
function groups(address) {
  const halves = address.split("::"), read = s => s ? s.split(":") : [];
  if (halves.length > 2) return null;
  const a = read(halves[0]), b = read(halves[1]), gap = 8 - a.length - b.length;
  if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
  const all = [...a, ...Array(gap).fill("0"), ...b];
  return all.every(g => /^[\da-f]{1,4}$/i.test(g)) ? all.map(g => parseInt(g, 16)) : null;
}

// SDP -> {ufrag, pwd, print, at: [{kind, address, port}]}, or null when there's nothing to link up with.
export function readSdp(sdp) {
  const line = re => (re.exec(sdp) || [])[1];
  const ufrag = line(/^a=ice-ufrag:(\S+)/m), pwd = line(/^a=ice-pwd:(\S+)/m), print = line(/^a=fingerprint:sha-256 ([\dA-F:]+)/mi);
  if (!ufrag || !pwd || !print) return null;
  const at = [];
  for (const [, proto, address, port] of sdp.matchAll(/^a=candidate:\S+ 1 (\w+) \d+ (\S+) (\d+) typ host/gm)) {
    const kind = KINDS.findIndex(k => k.is(address));
    if (/^udp$/i.test(proto) && kind >= 0) at.push({ kind, address, port: Number(port) });
  }
  at.sort((a, b) => a.kind - b.kind);
  return at.length ? { ufrag, pwd, print: bytesOf(print.replace(/:/g, "")), at: at.slice(0, MOST) } : null;
}

// What readSdp found -> the SDP the other end is given. `answer`: it's a reply.
export function writeSdp({ ufrag, pwd, print, at }, answer) {
  return ["v=0", "o=- 1 1 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
    ...at.map((c, i) => "a=" + ["candidate:" + (i + 1), 1, "udp", (126 << 24) + ((65535 - i) << 8) + 255, c.address, c.port, "typ", "host"].join(" ")),
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, "a=ice-options:trickle",
    `a=fingerprint:sha-256 ${print.map(b => hex(b).toUpperCase()).join(":")}`,
    `a=setup:${answer ? "active" : "actpass"}`, "a=mid:0", "a=sctp-port:5000", "a=max-message-size:65536", ""].join("\r\n");
}

// -> the ticket's text. `to`: the offer's ticket, when this is the reply to it.
export function pack({ ufrag, pwd, print, at }, to) {
  const text = s => [s.length, ...[...s].map(c => c.charCodeAt(0))];
  return toText([VERSION << 1 | (to ? 1 : 0), ...text(ufrag), ...text(pwd), ...print, at.length,
    ...at.flatMap(c => [c.kind, ...KINDS[c.kind].pack(c.address), c.port >> 8, c.port & 255]), ...(to ? tagOf(to) : [])]);
}
// A ticket's text -> what readSdp gives, or null. `to` as above: a reply to anything else is refused.
export function unpack(ticket, to) {
  const bytes = toBytes(ticket);
  if (!bytes) return null;
  let i = 0;
  const take = n => { if (i + n > bytes.length) throw 0; return bytes.slice(i, i += n); };
  const text = ([least, most]) => {
    const [n] = take(1), s = String.fromCharCode(...take(n));
    if (n < least || n > most || !ICE.test(s)) throw 0;
    return s;
  };
  try {
    if (take(1)[0] !== (VERSION << 1 | (to ? 1 : 0))) return null;
    const ufrag = text(LIMITS.ufrag), pwd = text(LIMITS.pwd), print = take(PRINT), [n] = take(1), at = [];
    if (n < 1 || n > MOST) return null;
    while (at.length < n) {
      const [kind] = take(1), address = KINDS[kind].show(take(KINDS[kind].size)), [high, low] = take(2), port = high << 8 | low;
      if (!port) return null;
      at.push({ kind, address, port });
    }
    if (to && take(TAG).join() !== tagOf(to).join()) return null;
    return i === bytes.length ? { ufrag, pwd, print, at } : null;
  } catch { return null; }
}

// Tells one offer from another (FNV-1a), so a reply to an earlier one isn't mistaken for this one's.
function tagOf(ticket) {
  let h = 0x811c9dc5;
  for (const c of ticket) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return [h >>> 24, h >>> 16 & 255, h >>> 8 & 255, h & 255];
}

// Bytes as text that a link can hold, and back (null when it isn't such a text).
export const toText = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function toBytes(text) {
  if (typeof text !== "string" || !/^[\w-]{1,600}$/.test(text)) return null;
  try { return [...atob(text.replace(/-/g, "+").replace(/_/g, "/"))].map(c => c.charCodeAt(0)); } catch { return null; }
}
