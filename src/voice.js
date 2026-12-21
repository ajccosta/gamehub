// Voice calls between the devices in an online room. Nobody is heard until they agree to it: a player
// starts a call with the phone button, the other devices ring, and each joins only when its player picks
// up. A device in the call tells the host its PeerJS id; the host shares the list as room.voice, and every
// pair of devices in it holds one PeerJS audio call (voice-mesh.js says who rings whom). Calls go straight between the devices or through the
// TURN relay, like game data; a device that only reached the room over the WebSocket pipe has no voice.
//
// Every call sends the same track: the output of a small audio graph, silent until the microphone is
// plugged into it. Turning the mic on or off only opens or closes that gate, so no call is redone.
// Everything here runs off one timer that compares what should be with what is (who's announced, which
// calls are up), so reconnects, new peers and a new host all sort themselves out.
import { state } from "./state.js";
import { $, el, TOKEN } from "./utils.js";
import { pref } from "./prefs.js";
import { links, deviceOf, inCall } from "./voice-mesh.js";
import { sendVoice } from "./client.js";
import { notice } from "./ui.js";

export const PHONE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5h3.5l2 5-2.5 1.6a11 11 0 0 0 5.9 5.9l1.6-2.5 5 2V19a1.5 1.5 0 0 1-1.6 1.5A17 17 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5z"/></svg>`;
export const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/><path class="mic-slash" d="M4 4l16 16"/></svg>`;
const RETRY_AFTER = 15000;   // a call that failed (no route, no answer) is tried again after this
const RING_FOR = 20000;      // a call with no sound by now has failed
const SPEAKING = 0.03;       // loudness (RMS, 0..1) that counts as talking
const RING_SOUND = 30000;    // an incoming call chirps for this long, then only its banner stays
const JOINED = "gh-voice-call";   // sessionStorage: the room whose call this tab is in, so a reload stays in

const calls = new Map();     // peer id -> {call, peer, audio, level, at}
const failed = new Map();    // peer id -> when its call last failed
const muted = new Set();     // device tokens this device doesn't want to hear
let ctx = null, out = null, gate = null, mic = null, micSource = null, micLevel = null;
let micOn = false, said = "", saidAt = 0, hooked = null, since = 0;
let joined = null, declined = false, ringing = 0, chirped = 0, present = null;
try { joined = sessionStorage.getItem(JOINED); } catch {}

const me = () => state.role === "host" ? "host" : TOKEN;
const roster = () => state.room && state.room.voice || {};
const online = () => typeof Peer !== "undefined" && !!state.peer && state.peer.open && !state.peer.destroyed;
// A call is possible while this device is in an online room with somebody on another device, and this
// device is in it once its player started it or picked up.
const reachable = () => !!state.role && !!state.room && online() && !$("chat-btn").hidden;
const wanted = () => reachable() && joined === state.room.code;
const holdToTalk = () => pref("talk") === "hold";

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createMediaStreamDestination();
    gate = ctx.createGain();
    gate.gain.value = 0;
    gate.connect(out);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

// ---- the microphone

async function openMic() {
  if (mic) return true;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    notice("Couldn't use the microphone. Check that this site is allowed to use it.");
    return false;
  }
  audio();
  micSource = ctx.createMediaStreamSource(mic);
  micLevel = ctx.createAnalyser();
  micSource.connect(micLevel);
  micSource.connect(gate);
  return true;
}
function closeMic() {
  if (!mic) return;
  for (const t of mic.getTracks()) t.stop();
  micSource.disconnect();
  mic = micSource = micLevel = null;
}

export async function setMic(on) {
  if (on && !(await openMic())) on = false;
  micOn = on;
  if (gate) gate.gain.value = on ? 1 : 0;
  // Holding to talk keeps the mic open between presses, so the first word isn't lost while it starts.
  if (!on && !holdToTalk()) closeMic();
  sync();
}
const toggleMic = () => setMic(!micOn);

// Starting a call and picking up are the same: join it, mic on (or ready to hold, when holding to talk).
function join() {
  joined = state.room.code; since = Date.now(); declined = false;
  remember();
  setMic(!holdToTalk());
}
function leave() {
  joined = null; present = null; declined = true;   // no ringing back into the call just left
  remember();
  setMic(false);
}
function decline() { declined = true; sync(); }
function remember() { try { if (joined) sessionStorage.setItem(JOINED, joined); else sessionStorage.removeItem(JOINED); } catch {} }

// ---- the calls

function hook(peer) {
  if (hooked === peer) return;
  hooked = peer;
  peer.on("call", call => {
    if (peer !== state.peer || !wanted()) { call.close(); return; }
    audio();
    call.answer(out.stream);
    track(call);
  });
}

function track(call) {
  const old = calls.get(call.peer);
  if (old && old.call !== call) hangUp(old);
  const c = { call, peer: call.peer, audio: null, level: null, at: Date.now() };
  calls.set(call.peer, c);
  call.on("stream", stream => hear(c, stream));
  call.on("close", () => { if (calls.get(c.peer) === c) hangUp(c); });
  call.on("error", () => { if (calls.get(c.peer) === c) { failed.set(c.peer, Date.now()); hangUp(c); } });
}

function hear(c, stream) {
  if (calls.get(c.peer) !== c || c.audio) return;
  const a = c.audio = el("audio");
  a.autoplay = true;
  a.hidden = true;
  a.srcObject = stream;
  a.muted = muted.has(tokenOf(c.peer));
  document.body.append(a);
  a.play().catch(() => {});   // blocked until the page has been touched; the next touch retries
  c.level = audio().createAnalyser();
  ctx.createMediaStreamSource(stream).connect(c.level);
}

function hangUp(c) {
  calls.delete(c.peer);
  try { c.call.close(); } catch {}
  if (c.audio) { c.audio.srcObject = null; c.audio.remove(); }
}

const tokenOf = peer => (Object.entries(roster()).find(([, v]) => v && v.peer === peer) || [])[0];

// Bring things in line with the room: announce ourselves, ring who we should, drop who's gone.
export function sync() {
  const want = wanted();
  if (!want && micOn) { micOn = false; if (gate) gate.gain.value = 0; }
  if (!want) closeMic();
  if (online()) hook(state.peer);

  // Tell the host when what it lists for us is out of date (again every few seconds, in case it was lost).
  if (want && !since) since = Date.now();
  const listed = roster()[me()], should = want ? { peer: state.peer.id, mic: micOn, since } : null;
  const now = Date.now(), text = JSON.stringify(should);
  if (state.role && text !== JSON.stringify(listed || null) && (text !== said || now - saidAt > 3000)) {
    said = text; saidAt = now;
    sendVoice(should);
  }

  const others = want ? links(roster(), me()) : [];
  const keep = new Set(others.map(l => l.peer));
  for (const c of [...calls.values()]) {
    const ice = c.call.peerConnection && c.call.peerConnection.iceConnectionState;
    const dead = ice === "failed" || ice === "closed" || (!c.audio && now - c.at > RING_FOR);
    if (dead) failed.set(c.peer, now);
    if (dead || !keep.has(c.peer)) hangUp(c);
  }
  for (const l of others) {
    if (!l.dial || calls.has(l.peer) || now - (failed.get(l.peer) || 0) < RETRY_AFTER) continue;
    audio();
    track(state.peer.call(l.peer, out.stream));
  }
  drawButtons(want);
  drawRing(want, now);
}

// ---- what it looks like

const nameOf = token => {
  const s = state.room && state.room.seats.find(s => !s.left && deviceOf(s) === token);
  return s ? s.name : "Someone";
};
const listOf = names => names.length < 3 ? names.join(" and ") : `${names[0]} and ${names.length - 1} others`;

function drawButtons(want) {
  const others = reachable() ? inCall(roster(), me()) : [], p = $("call-btn");
  p.hidden = !reachable();
  p.classList.toggle("in", want);
  const what = want ? (others.length ? "Hang up" : "Hang up (nobody has picked up yet)") : others.length ? "Join the voice call" : "Start a voice call";
  p.title = what;
  p.setAttribute("aria-label", what);
  const b = $("mic-btn");
  b.hidden = !want;
  b.classList.toggle("on", micOn);
  b.setAttribute("aria-pressed", micOn);
  const label = holdToTalk() ? "Hold to talk (or hold V)" : micOn ? "Turn your microphone off" : "Turn your microphone on";
  b.title = label;
  b.setAttribute("aria-label", label);
}

// An incoming call: a banner to pick up or decline, with a short chirp now and then for a while. It shows
// while others are in a call this device isn't in, until its player declines; a new call rings again.
// In the call, the others joining and leaving are told.
function drawRing(want, now) {
  const others = reachable() ? inCall(roster(), me()) : [];
  if (!others.length) declined = false;
  const ring = !want && !declined && others.length > 0;
  $("ring").hidden = !ring;
  if (ring) {
    $("ring-text").textContent = others.length > 1 ? `${listOf(others.map(nameOf))} are on a voice call` : `${nameOf(others[0])} is calling`;
    if (!ringing) ringing = now;
    if (now - ringing < RING_SOUND && now - chirped > 3000) { chirped = now; chirp(); }
  } else ringing = 0;

  if (!want) { present = null; return; }
  if (present) {
    for (const t of others) if (!present.has(t)) notice(`${nameOf(t)} joined the call`);
    for (const t of present) if (!others.includes(t)) notice(`${nameOf(t)} left the call`);
  }
  present = new Set(others);
}
function chirp() {
  if (!ctx && !navigator.userActivation?.hasBeenActive) return;
  const c = audio(), at = c.currentTime;
  for (const [i, f] of [[0, 880], [1, 660]]) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.15, at + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.18 + 0.16);
    o.connect(g).connect(c.destination);
    o.start(at + i * 0.18);
    o.stop(at + i * 0.18 + 0.17);
  }
}

const loud = analyser => {
  if (!analyser) return 0;
  const buf = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (const v of buf) sum += ((v - 128) / 128) ** 2;
  return Math.sqrt(sum / buf.length);
};
function levelOf(token) {
  if (token === me()) return micOn ? loud(micLevel) : 0;
  const c = callOf(token);
  return c && !muted.has(token) ? loud(c.level) : 0;
}
const callOf = token => { const v = roster()[token], c = v && calls.get(v.peer); return c && c.audio ? c : null; };

// The mic beside a player's name, for players on a device in voice chat: dim while their mic is off,
// crossed out when you've muted them (tap to mute or unmute; tap your own to turn your mic on or off).
export function voiceBadge(seat) {
  const token = deviceOf(seat);
  if (!token || !roster()[token] || !wanted()) return null;
  const b = el("span", "voice"), mine = token === me();
  b.innerHTML = MIC;
  b.dataset.voice = token;
  b.dataset.name = seat.name;
  paint(b);
  if (mine && holdToTalk()) return b;
  b.setAttribute("role", "button");
  b.tabIndex = 0;
  const tap = e => {
    e.stopPropagation();
    if (mine) { toggleMic(); return; }
    if (muted.has(token)) muted.delete(token); else muted.add(token);
    for (const c of calls.values()) if (c.audio) c.audio.muted = muted.has(tokenOf(c.peer));
    paint(b);
  };
  b.addEventListener("click", tap);
  b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(e); } });
  return b;
}
// Its look follows the calls as they come and go, so it's redrawn on the speaking timer too.
function paint(b) {
  const token = b.dataset.voice, name = b.dataset.name, v = roster()[token] || {}, mine = token === me();
  const heard = mine || !!callOf(token), mute = muted.has(token);
  b.classList.toggle("quiet", !(mine ? micOn : v.mic));
  b.classList.toggle("muted", mute);
  b.classList.toggle("lost", !heard);
  b.classList.toggle("speaking", heard && levelOf(token) > SPEAKING);
  b.title = mine ? (micOn ? "Your microphone is on" : "Your microphone is off")
    : !heard ? `Can't hear ${name}: no voice connection yet`
    : mute ? `Muted. Tap to hear ${name} again` : v.mic ? `Tap to mute ${name}` : `${name}'s microphone is off`;
}
const drawBadges = () => { for (const b of document.querySelectorAll("[data-voice]")) paint(b); };

// ---- wiring

if (typeof document !== "undefined") {
  $("call-btn").innerHTML = PHONE;
  $("call-btn").addEventListener("click", () => { if (wanted()) leave(); else if (reachable()) join(); });
  $("ring-icon").innerHTML = PHONE;
  $("ring-pick").addEventListener("click", () => { if (reachable()) join(); });
  $("ring-decline").addEventListener("click", decline);
  const b = $("mic-btn");
  b.innerHTML = MIC;
  b.addEventListener("click", () => { if (!holdToTalk()) toggleMic(); });
  const hold = on => { if (holdToTalk() && wanted() && on !== micOn) setMic(on); };
  b.addEventListener("pointerdown", e => { if (holdToTalk()) { e.preventDefault(); b.setPointerCapture(e.pointerId); hold(true); } });
  for (const ev of ["pointerup", "pointercancel"]) b.addEventListener(ev, () => hold(false));
  b.addEventListener("contextmenu", e => { if (holdToTalk()) e.preventDefault(); });
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  addEventListener("keydown", e => { if (e.key.toLowerCase() === "v" && !e.repeat && !typing(e) && holdToTalk()) hold(true); });
  addEventListener("keyup", e => { if (e.key.toLowerCase() === "v") hold(false); });
  addEventListener("blur", () => hold(false));
  // Browsers only play sound after the page has been touched.
  addEventListener("pointerdown", () => {
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    for (const c of calls.values()) if (c.audio && c.audio.paused) c.audio.play().catch(() => {});
  }, true);
  setInterval(sync, 1000);
  setInterval(drawBadges, 150);
}
