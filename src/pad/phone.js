// The phone's page (controller.html): touches in, what's held out, and the controls the screen's game uses drawn as
// large keys. It knows nothing of the games: the screen says what to show (wire.js, readFace).
import { $, el } from "../utils.js";
import { t, msg, tr, who as called, language, setLanguage, onLanguage } from "../i18n.js";
import { BUTTONS, glyph } from "./layouts.js";
import { PARTS, keysOf, leanAt, waysAt } from "./keys.js";
import { codeText, hello, makeHands, newWho, readDeed, readFace, readHand, readHello, readPhoneCode, readShake } from "./wire.js";
import { seek } from "./link.js";

// Opened by the hub over its own page, for a player of a room whom the host made a controller (src/controllers.js): what
// it says then goes through that page and over the room's link, and there's no code.
const inRoom = location.hash === "#room" && parent !== window;

const GAP = 12;                          // ms between messages at least
const AFTER = 300, OFTEN = 40, HELD = 100;   // after a change it's said again for a while, and for as long as something is held

const hands = makeHands();
let link = null, line = null, code = null, face = { title: "", kind: "menu", note: "", controls: [] }, state = msg("Connecting…"), number = 0, name = "", away = false;

// This page, for the screen to know it again after a reload or a lost link.
const who = (() => {
  let id = "";
  try { id = sessionStorage.getItem("gh-phone") || ""; } catch {}
  if (!readHello(hello(id, ""))) { id = newWho(); try { sessionStorage.setItem("gh-phone", id); } catch {} }
  return id;
})();

// --- what's held, to the screen -----------------------------------------------------------------------------------

let sent = 0, buttons = 0, idle = true, changed = 0, soon = 0;
function tell() {
  clearTimeout(soon); soon = 0;
  sent = performance.now();
  if (!link || !number) return;
  const now = hands.pack();
  // A press, and letting everything go, mustn't get lost; where a stick is matters only now.
  if (now.b !== buttons || hands.idle !== idle) link.send(now);
  link.quick(now);
  buttons = now.b; idle = hands.idle;
}
function touched() {
  changed = performance.now();
  const wait = hands.buttons !== buttons ? 0 : sent + GAP - changed;
  if (wait <= 0) tell(); else soon ||= setTimeout(tell, wait);
}
setInterval(() => {
  const now = performance.now(), since = now - sent;
  if (now - changed < AFTER ? since >= OFTEN - 5 : !hands.idle && since >= HELD - 5) tell();
}, OFTEN / 2);

// --- the keys -----------------------------------------------------------------------------------------------------

const keys = {};                         // part -> {box, words, letGo}
const WAYS = ["up", "down", "left", "right"], STICK = { left: 0, right: 1 };
const buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };

// One finger on a part: `at(x, y)` with where it is, -1..1 from the middle, and `off()` when it goes.
function finger(box, at, off) {
  let id = null;
  const where = e => { const r = box.getBoundingClientRect(); at((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1); touched(); };
  const end = () => { if (id === null) return; id = null; box.classList.remove("held"); off(); touched(); };
  box.addEventListener("pointerdown", e => {
    if (id !== null || e.button) return;
    e.preventDefault();
    id = e.pointerId;
    try { box.setPointerCapture(id); } catch {}
    box.classList.add("held");
    buzz(8);
    where(e);
  });
  box.addEventListener("pointermove", e => { if (e.pointerId === id) where(e); });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) box.addEventListener(type, e => { if (e.pointerId === id) end(); });
  return end;
}
function makeKey(part) {
  const box = el("div", `key ${part in STICK ? "stick" : part === "cross" ? "cross" : "button"} k-${part}`), words = el("span", "words");
  box.hidden = true;
  box.setAttribute("role", "button");
  let letGo;
  if (part in STICK) {
    const knob = el("i", "knob");
    box.append(knob, words);
    const lean = (x, y) => { hands.lean(STICK[part], x, y); knob.style.transform = `translate(${x * 55}%, ${y * 55}%)`; };
    letGo = finger(box, (x, y) => { const v = leanAt(x, y); lean(v.x, v.y); }, () => lean(0, 0));
  } else if (part === "cross") {
    box.innerHTML = `<svg viewBox="0 0 60 60" aria-hidden="true"><path class="body" d="M21 3h18v18h18v18H39v18H21V39H3V21h18z"/>${WAYS.map((w, i) =>
      `<path class="w-${w}" transform="rotate(${[0, 180, 270, 90][i]} 30 30)" d="M30 8l6 8H24z"/>`).join("")}</svg>`;
    box.append(words);
    const hold = ways => { for (const w of WAYS) { ways.includes(w) ? hands.press(w) : hands.release(w); box.classList.toggle("on-" + w, ways.includes(w)); } };
    letGo = finger(box, (x, y) => hold(waysAt(x, y, face.kind === "play")), () => hold([]));
  } else {
    box.innerHTML = glyph(part, "other");
    box.append(words);
    letGo = finger(box, () => hands.press(part), () => hands.release(part));
  }
  return { box, words, letGo };
}
const GROUPS = { shouldersL: ["l2", "l1"], shouldersR: ["r1", "r2"], left: ["left", "cross"], middle: ["select", "l3", "right", "r3", "start"], right: ["y", "x", "b", "a"] };
for (const g in GROUPS) {
  const box = el("div", "group g-" + g);
  for (const part of GROUPS[g]) box.append((keys[part] = makeKey(part)).box);
  $("pad").append(box);
}
const longest = text => Math.max(4, ...text.split(/\s+/).map(w => w.length));
// In place, never made again: a finger may be on one of them.
function draw() {
  const shown = keysOf(face);
  for (const part of PARTS) {
    const { box, words, letGo } = keys[part], k = shown[part];
    if (!k && !box.hidden) letGo();
    box.hidden = !k;
    if (!k) continue;
    if (words.textContent !== k.text) { words.textContent = k.text; words.style.setProperty("--long", longest(k.text)); box.classList.toggle("long", k.text.length > 10); }
    box.classList.toggle("off", k.off);
    box.setAttribute("aria-label", k.text || t((BUTTONS[part] || { label: msg("the left stick") }).label.k));
  }
  $("pad").classList.toggle("both", !!(shown.left && shown.cross));
  $("title").textContent = face.title;
  $("note").textContent = face.note;
  $("state").textContent = state ? tr(state) : away ? t("The screen shows something else now.") : called(name) || t("Phone {n}", { n: number });
  $("state").classList.toggle("bad", !!state || away);
  $("pad").classList.toggle("apart", !!state);
  $("swap").hidden = !hand;
  $("swap").textContent = cards ? t("Buttons") : t("My cards");
  $("hand").hidden = !(hand && cards);
  $("pad").classList.toggle("cards", !!(hand && cards));
}
function letGoAll() { for (const part of PARTS) keys[part].letGo(); hands.letGo(); touched(); }

// --- the player's own side of a game ------------------------------------------------------------------------------

// In a game with something to hide the phone draws it as its player sees it, in a page of its own (hand.html), and
// "Buttons" brings the controller back.
let hand = null, cards = true, up = false;
const page = () => $("hand").contentWindow;
const pass = m => { if (up) page().postMessage(m, location.origin); };
function deal(now) {
  if (now && (!hand || hand.game !== now.game)) { cards = true; letGoAll(); }
  hand = now;
  if (now && !$("hand").src) $("hand").src = "hand.html";
  pass({ hand });
  draw();
}
addEventListener("message", e => {
  if (e.source !== page() || e.origin !== location.origin || !e.data) return;
  const { ready, act, live } = e.data;
  if (ready) { up = true; pass({ hand }); }
  else if (link && number && act !== undefined) link.send({ act });
  else if (link && number && live !== undefined) link.send({ live });
});
$("swap").addEventListener("click", () => { cards = !cards; letGoAll(); draw(); });

// --- the link -----------------------------------------------------------------------------------------------------

const WAITING = {
  "": msg("Connecting…"), nobody: msg("The screen isn't there. Looking for it…"),
  server: msg("No connection to the internet. Trying again…"), unreachable: msg("Couldn't reach the screen. Trying again…"),
};
const BYE = {
  off: msg("The screen disconnected this phone."), code: msg("That code is no longer good. Look for the new one on the screen."),
  full: msg("No more phones fit on this screen."),
};
// The room's link in the place of one of its own (link.js, seek).
function roomLine({ waiting, joined }) {
  let hear = null;
  const say = m => parent.postMessage(m, location.origin);
  const l = { on(what, f) { if (what === "data") hear = f; }, send: pad => say({ pad }), quick: pad => say({ pad, quick: true }), close() {} };
  addEventListener("message", e => {
    if (e.source !== parent || e.origin !== location.origin || !e.data) return;
    if (e.data.up === true) joined(l);
    else if (e.data.up === false) waiting("nobody");
    else if (e.data.pad && typeof e.data.pad === "object" && hear) hear(e.data.pad);
  });
  const ready = () => say({ ready: true });
  ready();
  setInterval(() => { if (!number) ready(); }, 3000);   // until the screen has answered
  return { hurry() {}, close() {} };
}
function connect(to) {
  code = to;
  if (!inRoom) history.replaceState(null, "", "#" + codeText(to.place, to.key).replace("-", ""));
  $("enter").hidden = true; $("pad").hidden = false;
  state = WAITING[""];
  draw();
  line = (inRoom ? roomLine : how => seek(to.place, how))({
    waiting(why) { link = null; number = 0; state = WAITING[why] || WAITING[""]; letGoAll(); draw(); },
    joined(l) {
      link = l;
      l.on("data", m => { if (link === l) heard(m); });
      l.send(hello(who, code.key));
    },
  });
}
function heard(m) {
  if (Number.isInteger(m.you) && typeof m.key === "string") {
    if (typeof m.name === "string") name = m.name.slice(0, 16);
    const next = !inRoom && readPhoneCode(code.place + m.key);
    if (next && next.key !== code.key) { code = next; history.replaceState(null, "", "#" + code.place + code.key); }
    if (!number) buttons = 0;
    number = m.you; state = null; away = false;
    draw(); touched();
  } else if (m.face) {
    const f = readFace(m.face);
    if (!f) return;
    face = f;
    if (f.lang && f.lang !== language()) setLanguage(f.lang).then(draw, () => {});
    draw();
  } else if ("hand" in m) deal(readHand(m.hand));
  else if ("live" in m) { const live = readDeed(m.live, 2000); if (Number.isInteger(m.seat) && live !== undefined) pass({ live, seat: m.seat }); }
  else if (m.shake) { const ms = readShake(m.shake); if (ms) buzz(ms); }
  else if ("away" in m) { away = !!m.away; draw(); }
  else if (Object.hasOwn(BYE, m.bye)) ask(BYE[m.bye]);
}
function ask(why = null) {
  letGoAll();
  if (inRoom) return;   // the hub takes this page away
  if (line) line.close();
  line = link = null; number = 0;
  deal(null);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $("enter").hidden = false; $("pad").hidden = true;
  $("why").textContent = why ? tr(why) : "";
}

$("enter").addEventListener("submit", e => {
  e.preventDefault();
  const to = readPhoneCode($("code").value);
  if (!to) { $("why").textContent = t("That isn't a whole code: it has 11 letters and numbers."); return; }
  $("code").blur();
  connect(to);
});
$("leave").addEventListener("click", () => { letGoAll(); if (inRoom) parent.postMessage({ pad: { bye: 1 } }, location.origin); else if (link) link.send({ bye: 1 }); const l = line; line = null; setTimeout(() => l && l.close(), 200); ask(); });
if (inRoom) $("leave").textContent = t("Own screen");
$("full").hidden = !document.fullscreenEnabled;
$("full").addEventListener("click", () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); });
// Another code opened in this same tab.
addEventListener("hashchange", () => { const to = !inRoom && readPhoneCode(location.hash); if (to && (!code || to.key !== code.key || to.place !== code.place)) { ask(); connect(to); } });

// --- the phone itself ---------------------------------------------------------------------------------------------

// Nobody looks at this screen while playing, and it mustn't go dark.
let lock = null;
const stayOn = () => { if (!lock && !document.hidden && navigator.wakeLock) { lock = navigator.wakeLock.request("screen").then(l => l.addEventListener("release", () => { lock = null; }), () => { lock = null; }); } };
addEventListener("pointerup", stayOn);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) letGoAll();
  else { stayOn(); if (line) line.hurry(); }
});
addEventListener("pagehide", letGoAll);
addEventListener("blur", letGoAll);
addEventListener("online", () => line && line.hurry());
for (const type of ["contextmenu", "gesturestart", "dblclick"]) addEventListener(type, e => { if (!$("pad").hidden) e.preventDefault(); });
$("pad").addEventListener("touchstart", e => { if (!e.target.closest("button")) e.preventDefault(); }, { passive: false });

onLanguage(draw);
await setLanguage("auto");
const given = readPhoneCode(location.hash);
if (inRoom) connect({ place: "", key: "" }); else if (given) connect(given); else ask(location.hash.length > 1 ? msg("That isn't a whole code: it has 11 letters and numbers.") : null);
stayOn();
