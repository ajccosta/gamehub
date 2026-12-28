// Phones as controllers, the screen's side. "Use a phone as a controller" shows a code; a phone that opens it
// (controller.html, phone.js) becomes one more controller, and the rest of src/pad/ can't tell it from a real one.
// Nothing of it goes through a game or a room, and a phone only ever reaches the screen whose code it was given.
import { el, newCode } from "../utils.js";
import { t, msg, language, onLanguage } from "../i18n.js";
import { openBox, qrPicture } from "../qr/box.js";
import { SITE } from "../room-code.js";
import { seenBy } from "../seen.js";
import { onScreen, phonesChanged, seatOf, setPhones } from "../hands.js";
import { openPlace } from "./link.js";
import { ACT_MOST, KEY, LIVE_MOST, MOST, PLACE, codeText, makePhone, meter, readDeed, readHello } from "./wire.js";

const KEPT = "gh-phones";                 // sessionStorage: this tab's code, so that phones find it after a reload
const GRACE = 40e3;                       // ms a phone that dropped out keeps its place, with nothing held
const HELLO = 5000, KNOCKS = 12;          // ms to say hello in, and links that haven't yet

const phones = new Map();                 // who -> {who, number, phone, link, lost}
const barred = new Set();                 // sent away by the screen's owner: only the code it shows now lets them back
let place = "", key = "", open = null, opening = null, knocks = 0, face = null, box = null;
let came = () => {};
// Called when a phone joins, with nobody else to notice: start.js brings the rest of src/pad/ then.
export const onPhone = f => { came = f; };

// --- as controllers -----------------------------------------------------------------------------------------------

export const phoneRaws = () => { const now = performance.now(); return [...phones.values()].map(p => p.phone.look(now)); };
export const anyPhone = () => phones.size > 0;
// What the phones show: sent when it changes.
export function showFace(now) {
  if (dealt && !onScreen().now()) showHands();   // the room was left
  const text = JSON.stringify(now);
  if (face && face.text === text) return;
  face = { text, now };
  for (const p of phones.values()) if (p.link) p.link.send({ face: now });
}

// --- as their players' own screens (hands.js) ---------------------------------------------------------------------

let dealt = false;                        // some phone shows its player's side of a game
const seatFor = (p, now) => now ? seatOf(p.number, now.seats, now.mine) : -1;
// Each phone gets its player's side of the game, when it changes.
function showHands() {
  const now = onScreen() && onScreen().now();
  dealt = !!now;
  for (const p of phones.values()) {
    const seat = seatFor(p, now), has = seat >= 0;
    const hand = has ? { game: now.game.id, seat, seats: now.seats.map(s => ({ name: s.name, color: s.color, online: s.online, ai: !!s.ai })), g: seenBy(now.game, now.g, [seat]), lang: language() } : null;
    const text = JSON.stringify(hand);
    if (!p.link || p.hand === text) continue;
    p.hand = text;
    p.link.send({ hand: hand && { ...hand, clock: now.clock } });
  }
}
function showLive(seat, data) {
  const now = onScreen() && onScreen().now();
  for (const p of phones.values()) if (p.link && seatFor(p, now) >= 0 && seatFor(p, now) !== seat) p.link.send({ live: data, seat });
}
// A phone plays for its own player and nobody else.
function deed(p, m) {
  const seat = seatFor(p, onScreen() && onScreen().now()), act = readDeed(m.act, ACT_MOST), live = readDeed(m.live, LIVE_MOST);
  if (seat < 0) return;
  if (act !== undefined) onScreen().act(seat, act);
  else if (live !== undefined) onScreen().live(seat, live);
}
setPhones({ numbers: () => [...phones.values()].map(p => p.number), show: showHands, live: showLive });

// --- letting them in ----------------------------------------------------------------------------------------------

try { const k = JSON.parse(sessionStorage.getItem(KEPT)); if (k && k.place.length === PLACE && k.key.length === KEY) ({ place, key } = k); } catch {}
const keep = () => { try { if (open) sessionStorage.setItem(KEPT, JSON.stringify({ place, key })); else sessionStorage.removeItem(KEPT); } catch {} };
// This tab had phones before it was reloaded: they are on their way back.
export const expected = () => !!place;

function start() {
  if (open) return Promise.resolve();
  return opening ||= (async () => {
    // Its own place again after a reload, once the server has noticed the old page went; a copy of the tab gets another.
    for (let tries = 0; ; tries++) {
      if (!place || tries > 5) { place = newCode(PLACE); key = newCode(KEY); }
      try { open = await openPlace(place, knock, () => { open = null; if (phones.size || box) again(); }); break; }
      catch (e) {
        if (e.why !== "taken" || tries > 8) throw e;
        await new Promise(done => setTimeout(done, 1000));
      }
    }
    keep();
  })().finally(() => { opening = null; });
}
const again = () => setTimeout(() => start().then(draw, () => { if (phones.size || box) again(); }), 3000);
function stop() {
  if (open) open.close();
  open = null; place = key = "";
  keep();
}

function knock(link) {
  if (++knocks > KNOCKS) { knocks--; link.close(); return; }
  let p = null, waiting = true;
  const heard = () => { if (waiting) { waiting = false; knocks--; clearTimeout(late); } };
  const refuse = why => { heard(); link.send({ bye: why }); setTimeout(() => link.close(), 500); };
  const late = setTimeout(() => { heard(); link.close(); }, HELLO);
  const allow = meter(performance.now());
  link.on("close", () => { heard(); if (p && p.link === link) drop(p); });
  link.on("data", m => {
    const now = performance.now();
    if (!allow(now)) return;
    if (p) {
      if (p.link !== link) return;
      if (m.bye) { p.link = null; link.close(); leave(p); } else if ("act" in m || "live" in m) deed(p, m); else p.phone.take(m, now);
      return;
    }
    if (!waiting) return;
    const hello = readHello(m);
    if (!hello) return;
    if (hello.key !== key) return refuse(barred.has(hello.who) ? "off" : "code");
    p = phones.get(hello.who);
    if (!p && phones.size >= MOST) return refuse("full");
    heard();
    p = p ? back(p, link) : join(hello.who, link);
    link.send({ you: p.number, key });
    if (document.hidden) link.send({ away: true });
    if (face) link.send({ face: face.now });
    p.hand = "null";
    phonesChanged();
    showHands();
    draw();
  });
}
function join(who, link) {
  let number = 1;
  while ([...phones.values()].some(p => p.number === number)) number++;
  const p = { who, number, link, lost: 0 };
  p.phone = makePhone(number, shake => { if (p.link) p.link.quick({ shake }); });
  phones.set(who, p);
  came();
  return p;
}
function back(p, link) {
  const old = p.link;
  clearTimeout(p.lost);
  p.link = link;
  p.phone.again();
  if (old) old.close();
  return p;
}
function drop(p) {
  p.link = null;
  p.phone.letGo();
  p.lost = setTimeout(() => leave(p), GRACE);
  draw();
}
function leave(p) {
  clearTimeout(p.lost);
  if (phones.get(p.who) === p) phones.delete(p.who);
  if (!phones.size && !box) stop();
  phonesChanged();
  draw();
}
// Sent away: it can't come back with the code it had, and the others get the new one.
function sendAway(p) {
  barred.add(p.who);
  key = newCode(KEY);
  keep();
  const link = p.link;
  p.link = null;
  if (link) { link.send({ bye: "off" }); setTimeout(() => link.close(), 500); }
  leave(p);
  for (const o of phones.values()) if (o.link) o.link.send({ you: o.number, key });
}

document.addEventListener("visibilitychange", () => { for (const p of phones.values()) if (p.link) p.link.send({ away: document.hidden }); });

// --- the box ------------------------------------------------------------------------------------------------------

// The controller's page. A hub open on this computer's own address can't be reached from a phone: the site's page
// does as well, since both know the same matchmaking server.
export function pageFor(code, here = location.href) {
  const u = new URL(here), local = !/^https?:$/.test(u.protocol) || /^(localhost|127\.[\d.]+|\[::1\])$/.test(u.hostname);
  return new URL("controller.html", local ? SITE : u.origin + u.pathname).href + "#" + code.replace("-", "");
}
export function openPhones() {
  if (box) return;
  const b = openBox(t("Use a phone as a controller"), () => { box = null; if (!phones.size) stop(); });
  const view = el("div", "phones");
  b.box.classList.add("phones-box");
  b.box.insertBefore(view, b.note);
  box = { ...b, view };
  draw();
  if (!open) start().then(draw, () => { if (box) { box.failed = true; draw(); } });
}
function draw() {
  if (!box) return;
  box.box.querySelector("h2").textContent = t("Use a phone as a controller");
  const now = onScreen() && onScreen().now();
  const rows = [...phones.values()].map(p => {
    const seat = seatFor(p, now);
    const row = el("li"), off = el("button", "ghost small", t("Disconnect"));
    off.type = "button";
    off.addEventListener("click", () => sendAway(p));
    row.append(el("b", null, t("Phone {n}", { n: p.number })), el("span", "note", !p.link ? t("Reconnecting…") : seat >= 0 ? now.seats[seat].name : ""), off);
    return row;
  });
  const parts = [];
  if (open) parts.push(qrPicture(pageFor(codeText(place, key))), el("div", "big-code phones-code", codeText(place, key)));
  if (rows.length) { const list = el("ul", "phones-list"); list.append(...rows); parts.push(list); }
  if (box.failed && !open) {
    const retry = el("button", "primary", t("Try again"));
    retry.type = "button";
    retry.addEventListener("click", () => { box.failed = false; draw(); start().then(draw, () => { if (box) { box.failed = true; draw(); } }); });
    parts.push(retry);
  }
  box.view.replaceChildren(...parts);
  box.say(open ? phones.size >= MOST ? msg("No more phones fit on this screen.") : msg("Scan this with the phone's camera. The phone then plays on this screen like a game controller, and more phones can join with the same code.")
    : box.failed ? msg("Couldn't reach the matchmaking server. Check the internet connection and try again.") : msg("Getting a code…"));
}
onLanguage(draw);

// After a reload the phones that were here come back by themselves.
export const resume = () => { if (expected()) start().then(() => setTimeout(() => { if (!phones.size && !box) stop(); }, GRACE), stop); };
