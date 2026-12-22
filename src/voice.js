// Voice calls between the devices in an online room. Nobody is heard until they agree to it: a player
// starts a call with the phone button, the other devices ring, and each joins only when its player picks
// up. A device in the call tells the host its PeerJS id; the host shares the list as room.voice, and every
// pair of devices in it holds one PeerJS audio call (voice-mesh.js says who rings whom). Calls go straight between the devices or through the
// TURN relay, like game data; a device that only reached the room over the WebSocket pipe has no voice.
//
// Every call sends the same track: the output of a small audio graph, silent until the microphone is
// plugged into it. Turning the mic on or off only opens or closes that gate, so no call is redone.
// What comes in plays through Web Audio too: a gain per voice, then one for the whole call, so each can
// go above 100% (voice-volume.js works out the numbers from the settings); a limiter each way keeps loud
// sound from clipping, which crackles. The call sheet, opened from
// the phone button while in a call, lists who's in it with their volumes, and hangs up.
// Everything here runs off one timer that compares what should be with what is (who's announced, which
// calls are up), so reconnects, new peers and a new host all sort themselves out.
import { state } from "./state.js";
import { $, el, TOKEN } from "./utils.js";
import { pref, setPref, prefControl, rangeInput } from "./prefs.js";
import { links, deviceOf, inCall } from "./voice-mesh.js";
import { RANGE, LIMIT, limitTrim, volumeOf, withVolume, gainOf } from "./voice-volume.js";
import { onSheet, sheetOpen, closeSheet } from "./sheets.js";
import { sendVoice } from "./client.js";
import { notice } from "./ui.js";
import { t as tx, who, onLanguage } from "./i18n.js";

export const PHONE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5h3.5l2 5-2.5 1.6a11 11 0 0 0 5.9 5.9l1.6-2.5 5 2V19a1.5 1.5 0 0 1-1.6 1.5A17 17 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5z"/></svg>`;
export const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/><path class="mic-slash" d="M4 4l16 16"/></svg>`;
const RETRY_AFTER = 15000;   // a call that failed (no route, no answer) is tried again after this
const RING_FOR = 20000;      // a call with no sound by now has failed
const SPEAKING = 0.03;       // loudness (RMS, 0..1) that counts as talking
const FADE = 0.01;           // seconds: how softly the mic's gate opens and shuts (a hard cut clicks)
const SHUT_AFTER = 80;       // ms until the gate has faded shut and the mic can go
const RING_SOUND = 30000;    // an incoming call chirps for this long, then only its banner stays
const JOINED = "gh-voice-call";   // sessionStorage: the room whose call this tab is in, so a reload stays in

const calls = new Map();     // peer id -> {call, peer, audio, source, level, gain, at}
const failed = new Map();    // peer id -> when its call last failed
const muted = new Set();     // device tokens this device doesn't want to hear
let ctx = null, out = null, gate = null, master = null, mic = null, micSource = null, micGain = null, micLevel = null;
let micOn = false, said = "", saidAt = 0, hooked = null, since = 0;
let joined = null, declined = false, ringing = 0, chirped = 0, present = null, drawn = "";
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
    // The default buffer is the shortest there is, which a busy phone can't always fill in time: gaps
    // that crackle. "balanced" is a little longer, as browsers use for calls.
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "balanced" });
    out = ctx.createMediaStreamDestination();
    gate = ctx.createGain();
    gate.gain.value = 0;
    gate.connect(out);
    micGain = ctx.createGain();
    limiter(micGain).connect(gate);
    master = ctx.createGain();
    limiter(master).connect(ctx.destination);
    setVolumes();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

// Turns down only what would go over full scale: voices turned up, or several at once.
function limiter(from) {
  const l = ctx.createDynamicsCompressor(), trim = ctx.createGain();
  for (const k in LIMIT) l[k].value = LIMIT[k];
  trim.gain.value = limitTrim(LIMIT);
  from.connect(l).connect(trim);
  return trim;
}

// ---- the microphone

async function openMic() {
  if (mic) return true;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    notice(tx("Couldn't use the microphone. Check that this site is allowed to use it."));
    return false;
  }
  audio();
  micSource = ctx.createMediaStreamSource(mic);
  micLevel = ctx.createAnalyser();
  micSource.connect(micGain);
  micGain.connect(micLevel);
  return true;
}
function closeMic() {
  if (!mic) return;
  for (const t of mic.getTracks()) t.stop();
  micSource.disconnect();
  micGain.disconnect(micLevel);
  mic = micSource = micLevel = null;
}

export async function setMic(on) {
  if (on && !(await openMic())) on = false;
  micOn = on;
  if (gate) ease(gate.gain, on ? 1 : 0, FADE);
  // Holding to talk keeps the mic open between presses, so the first word isn't lost while it starts.
  if (!on && !holdToTalk()) setTimeout(() => { if (!micOn && !holdToTalk()) closeMic(); }, SHUT_AFTER);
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
  const c = { call, peer: call.peer, audio: null, source: null, level: null, gain: null, at: Date.now() };
  calls.set(call.peer, c);
  call.on("stream", stream => hear(c, stream));
  call.on("close", () => { if (calls.get(c.peer) === c) hangUp(c); });
  call.on("error", () => { if (calls.get(c.peer) === c) { failed.set(c.peer, Date.now()); hangUp(c); } });
}

// The sound plays through Web Audio, to set its volume; the muted <audio> is still needed, as Chrome
// only lets a call's sound into Web Audio while a media element is playing it.
function hear(c, stream) {
  if (calls.get(c.peer) !== c || c.audio) return;
  const a = c.audio = el("audio");
  a.autoplay = true;
  a.hidden = true;
  a.muted = true;
  a.srcObject = stream;
  document.body.append(a);
  a.play().catch(() => {});   // blocked until the page has been touched; the next touch retries
  c.source = audio().createMediaStreamSource(stream);
  c.level = ctx.createAnalyser();
  c.gain = ctx.createGain();
  c.source.connect(c.level);
  c.source.connect(c.gain).connect(master);
  setVolumes();
}

function hangUp(c) {
  calls.delete(c.peer);
  try { c.call.close(); } catch {}
  if (c.audio) { c.audio.srcObject = null; c.audio.remove(); }
  if (c.source) { c.source.disconnect(); c.gain.disconnect(); }
}

// ---- how loud

const personOf = token => volumeOf(pref("voices"), nameOf(token));
const ease = (param, v, over = 0.03) => param.setTargetAtTime(v, ctx.currentTime, over);
// Sets every gain from the settings and who's muted (also while a slider is dragged: see setVolume).
export function setVolumes(live) {
  if (!ctx) return;
  ease(master.gain, live && "hear" in live ? live.hear : pref("hear"));
  ease(micGain.gain, live && "micgain" in live ? live.micgain : pref("micgain"));
  for (const c of calls.values()) {
    if (!c.gain) continue;
    const token = tokenOf(c.peer);
    const person = live && live.token === token ? live.person : personOf(token);
    ease(c.gain.gain, gainOf({ person, muted: muted.has(token) }));
  }
}
const setVolume = (token, person, keep) => {
  if (keep) setPref("voices", withVolume(pref("voices"), nameOf(token), person));
  else setVolumes({ token, person });
};
function toggleMute(token) {
  if (muted.has(token)) muted.delete(token); else muted.add(token);
  setVolumes();
  drawBadges();
}

const tokenOf = peer => (Object.entries(roster()).find(([, v]) => v && v.peer === peer) || [])[0];

// Bring things in line with the room: announce ourselves, ring who we should, drop who's gone.
export function sync() {
  const want = wanted();
  if (!want && micOn) { micOn = false; if (gate) ease(gate.gain, 0, FADE); }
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
  drawCall(want);
}

// ---- what it looks like

const nameOf = token => {
  const s = state.room && state.room.seats.find(s => !s.left && deviceOf(s) === token);
  return s ? who(s.name) : tx("Someone");
};

function drawButtons(want) {
  const others = reachable() ? inCall(roster(), me()) : [], p = $("call-btn");
  p.hidden = !reachable();
  p.classList.toggle("in", want);
  // In the call it opens the call sheet (sheets.js), where you hang up.
  if (want) { p.dataset.sheet = "call"; p.setAttribute("aria-controls", "call"); p.setAttribute("aria-expanded", sheetOpen("call")); }
  else { delete p.dataset.sheet; p.removeAttribute("aria-controls"); p.removeAttribute("aria-expanded"); }
  const what = want ? tx("Voice call: who's in it, volume, hang up") : others.length ? tx("Join the voice call") : tx("Start a voice call");
  p.title = what;
  p.setAttribute("aria-label", what);
  const b = $("mic-btn");
  b.hidden = !want;
  b.classList.toggle("on", micOn);
  b.setAttribute("aria-pressed", micOn);
  const label = holdToTalk() ? tx("Hold to talk (or hold V)") : micOn ? tx("Turn your microphone off") : tx("Turn your microphone on");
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
    const [a, b] = others.map(nameOf), n = others.length - 1;
    $("ring-text").textContent = !n ? tx("{name} is calling", { name: a }) : n === 1 ? tx("{a} and {b} are on a voice call", { a, b })
      : tx("{a} and {n} others are on a voice call", { a, n });
    if (!ringing) ringing = now;
    if (now - ringing < RING_SOUND && now - chirped > 3000) { chirped = now; chirp(); }
  } else ringing = 0;

  if (!want) { present = null; return; }
  if (present) {
    for (const t of others) if (!present.has(t)) notice(tx("{name} joined the call", { name: nameOf(t) }));
    for (const t of present) if (!others.includes(t)) notice(tx("{name} left the call", { name: nameOf(t) }));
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
    o.connect(g).connect(master);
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
  return token && roster()[token] && wanted() ? badge(token, seat.name) : null;
}
function badge(token, name) {
  const b = el("span", "voice"), mine = token === me();
  b.innerHTML = MIC;
  b.dataset.voice = token;
  b.dataset.name = name;
  paint(b);
  if (mine && holdToTalk()) return b;
  b.setAttribute("role", "button");
  b.tabIndex = 0;
  const tap = e => {
    e.stopPropagation();
    if (mine) toggleMic(); else toggleMute(token);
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
  b.title = mine ? (micOn ? tx("Your microphone is on") : tx("Your microphone is off"))
    : !heard ? tx("Can't hear {name}: no voice connection yet", { name })
    : mute ? tx("Muted. Tap to hear {name} again", { name }) : v.mic ? tx("Tap to mute {name}", { name }) : tx("{name}'s microphone is off", { name });
}
onLanguage(() => { const want = wanted(); drawButtons(want); drawRing(want, Date.now()); drawCall(want, true); });
const drawBadges = () => { for (const b of document.querySelectorAll("[data-voice]")) paint(b); };

// The call sheet: you and the others in the call, each with a volume (yours is your microphone), the
// volume for everyone, how the mic works, and hanging up. Redrawn only when who's in it changes, so a
// slider isn't lost mid-drag; the badges keep up on their own.
function drawCall(want, force) {
  if (!sheetOpen("call")) { drawn = ""; return; }
  if (!want) { closeSheet(); return; }
  const others = inCall(roster(), me()), key = JSON.stringify([me(), ...others.map(t => [t, nameOf(t)]), holdToTalk()]);
  if (key === drawn && !force) return;
  drawn = key;
  const row = (token, name, control) => {
    const li = el("li", "call-who");
    li.append(badge(token, name), el("span", "call-name", name), control);
    return li;
  };
  $("call-list").replaceChildren(
    row(me(), tx("You"), prefControl("micgain")),
    ...others.map(t => row(t, nameOf(t), rangeInput(RANGE, personOf(t), tx("Volume of {name}", { name: nameOf(t) }), v => setVolume(t, v), v => setVolume(t, v, true)))),
  );
  if (!others.length) $("call-list").append(el("li", "note", tx("Nobody has picked up yet.")));
  $("call-hear").replaceChildren(prefControl("hear"));
  $("call-talk").replaceChildren(prefControl("talk"));
}

// ---- wiring

if (typeof document !== "undefined") {
  $("call-btn").innerHTML = PHONE;
  // Out of a call it starts or joins one (and doesn't reach sheets.js); in one it opens the call sheet.
  $("call-btn").addEventListener("click", e => { if (wanted()) return; e.stopPropagation(); if (reachable()) join(); });
  $("ring-icon").innerHTML = PHONE;
  for (const id of ["ring-pick", "ring-decline", "hang-up"]) $(id).insertAdjacentHTML("afterbegin", PHONE);
  $("ring-pick").addEventListener("click", () => { if (reachable()) join(); });
  $("ring-decline").addEventListener("click", decline);
  $("hang-up").addEventListener("click", () => { closeSheet(); leave(); });
  onSheet("call", { open: () => drawCall(wanted(), true) });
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
