// A phone as a controller (phones.js on the screen, phone.js on the phone): what the two say to each other, and how
// a phone's touches become a controller like the ones the browser gives. No page and no network here.
//
// phone -> screen  {phone: 1, who, key}        hello: who this phone is, and the code's secret part
//                  {n, b, c, s}                what's held: a number that goes up, the buttons as bits (in the
//                                              browser's standard order), how often each was pressed (three bits
//                                              each, so that a tap counts even when its message got lost) and the
//                                              sticks [lx, ly, rx, ry], -100..100
//                  {act} and {live}            its player's move and live data, from the game drawn there (hand.js)
//                  {bye: 1}                    it goes away for good
// screen -> phone  {you, key}                  let in, as phone number `you`; the key to come back with
//                  {you, key: "", name}        the same for a player of the room (src/controllers.js), who has no code
//                  {face}                      what to show: see readFace
//                  {shake: [strong, weak, ms]}
//                  {hand}                      its player's side of the game to draw, or null: see readHand
//                  {live, seat}                live data from another player (ctx.live)
//                  {away: true or false}       the screen isn't being looked at
//                  {bye: "off", "full" or "code"}   not let in, or not any more
// Whatever arrives is checked here first: only these shapes, within these bounds, get any further.
import { CODE_CHARS, rand } from "../utils.js";
import { tidy } from "../tidy.js";
import { BUTTONS, STICKS } from "./layouts.js";

export const PEER = "gamehub-pad-v1-";
// The code has two parts: where the screen is (the matchmaking server knows it) and a key only shown on the screen.
export const PLACE = 5, KEY = 6;
export const MOST = 8;                   // phones on a screen
export const FIRST = 16;                 // a phone's number as a controller: after any the browser gives
export const BITS = 16, FULL = 100;
const HOLD = 45, QUIET = 1000;           // ms: a tap lasts at least this long; held with no word for this long is let go
const RATE = 200, BURST = 300;           // messages a second

export const codeText = (place, key) => `${place}-${key}`;
// A code as typed, or a link with one after its # -> {place, key}, or null.
export function readPhoneCode(text) {
  const code = String(text ?? "").split("#").pop().toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== PLACE + KEY || [...code].some(c => !CODE_CHARS.includes(c))) return null;
  return { place: code.slice(0, PLACE), key: code.slice(PLACE) };
}

const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const newWho = () => rand(10);
export const hello = (who, key) => ({ phone: 1, who, key });
export function readHello(m) {
  return m && m.phone === 1 && typeof m.who === "string" && /^[a-z0-9]{8,40}$/.test(m.who) && typeof m.key === "string" && m.key.length <= 20
    ? { who: m.who, key: m.key } : null;
}
export function readState(m) {
  return m && whole(m.n, 1, Number.MAX_SAFE_INTEGER) && whole(m.b, 0, 2 ** BITS - 1) && whole(m.c, 0, 8 ** BITS - 1) && Array.isArray(m.s) && m.s.length === 4 && m.s.every(v => whole(v, -FULL, FULL))
    ? { n: m.n, b: m.b, c: m.c, s: m.s } : null;
}

// What a phone shows: {title, lang, kind, note, controls: [{on: [names], text, off}]}. `kind`: "play" for a game's own
// controls, "menu" for choosing, "write" while a text is written. `off`: nothing to do with it just now.
const words = (v, most) => typeof v === "string" ? v.slice(0, most) : "";
export function readFace(m) {
  if (!m || typeof m !== "object" || !["play", "menu", "write"].includes(m.kind) || !Array.isArray(m.controls)) return null;
  const controls = m.controls.slice(0, 40).flatMap(c => {
    const on = c && Array.isArray(c.on) ? c.on.filter(n => typeof n === "string" && (Object.hasOwn(BUTTONS, n) || Object.hasOwn(STICKS, n))) : [];
    return on.length ? [{ on, text: words(c.text, 80), off: !!c.off, ...(c.steer === true && { steer: true }) }] : [];
  });
  return { title: words(m.title, 80), lang: words(m.lang, 12), kind: m.kind, note: words(m.note, 400), buzz: m.buzz !== false, controls };
}
// A player's side of a game: {game: its id, seat, seats, g: the state as that seat may see it, clock, lang}.
export function readHand(m) {
  if (!m || typeof m !== "object" || typeof m.game !== "string" || !/^[\w-]{1,40}$/.test(m.game) || !m.g || typeof m.g !== "object" || !Number.isFinite(m.clock)
    || !Array.isArray(m.seats) || m.seats.length > 40 || !whole(m.seat, 0, m.seats.length - 1)) return null;
  const seats = m.seats.map(s => ({ name: words(s && s.name, 40), color: words(s && s.color, 40), online: !!(s && s.online), ...(s && s.ai && { ai: true }) }));
  return tidy({ game: m.game, seat: m.seat, seats, g: m.g, clock: m.clock, lang: words(m.lang, 12) });
}
// A move or live data from a phone: small and plain, or undefined. The game's rules then check it like anybody's.
export function readDeed(v, most) {
  if (v === undefined || v === null) return undefined;
  let text;
  try { text = JSON.stringify(v); } catch { return undefined; }
  return text && text.length <= most ? tidy(JSON.parse(text)) : undefined;
}
export const ACT_MOST = 20000, LIVE_MOST = 300;
// How long to buzz for, in ms: a phone can't be told how hard, so a weak shake is a shorter one.
export function readShake(v) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) return 0;
  const hard = Math.max(0, Math.min(1, Math.max(v[0], v[1])));
  return hard && Math.round(Math.max(0, Math.min(1000, v[2])) * (.4 + .6 * hard));
}

// What's held on the phone's side, as it's sent.
export function makeHands() {
  const presses = Array(BITS).fill(0), sticks = [0, 0, 0, 0];
  let bits = 0, n = 0;
  return {
    press(name) { const i = BUTTONS[name].at; if (!(bits >> i & 1)) { bits |= 1 << i; presses[i] = (presses[i] + 1) % 8; } },
    release(name) { bits &= ~(1 << BUTTONS[name].at); },
    // Stick 0 is the left one, 1 the right; x and y are -1..1.
    lean(stick, x, y) { sticks[stick * 2] = Math.round(x * FULL); sticks[stick * 2 + 1] = Math.round(y * FULL); },
    letGo() { bits = 0; sticks.fill(0); },
    get buttons() { return bits; },
    get idle() { return !bits && sticks.every(v => !v); },
    pack: () => ({ n: ++n, b: bits, c: presses.reduce((sum, k, i) => sum + k * 8 ** i, 0), s: [...sticks] }),
  };
}

// So many messages a second from one phone, and no more.
export function meter(now, rate = RATE, burst = BURST) {
  let left = burst, last = now;
  return t => { left = Math.min(burst, left + (t - last) / 1000 * rate); last = t; return left >= 1 ? (left -= 1, true) : false; };
}

// A phone's side of the browser's controllers: `raw` is one, as navigator.getGamepads() gives them.
export function makePhone(number, buzz = () => {}) {
  const raw = {
    id: "GameHub phone " + number, index: FIRST + number - 1, phone: number, mapping: "standard", connected: true, timestamp: 0,
    axes: [0, 0, 0, 0], buttons: Array.from({ length: BITS + 1 }, () => ({ pressed: false, touched: false, value: 0 })),
    vibrationActuator: { playEffect(type, { duration = 0, strongMagnitude = 0, weakMagnitude = 0 } = {}) { buzz([strongMagnitude, weakMagnitude, duration]); return Promise.resolve("complete"); } },
  };
  const since = Array(BITS).fill(-1e9);
  let seen = 0, bits = 0, heard = 0, presses = null;
  return {
    raw,
    // Out of order or not a state: nothing changes. Returns whether it was taken.
    take(msg, t) {
      const s = readState(msg);
      if (!s || s.n <= seen) return false;
      const times = Array.from({ length: BITS }, (_, i) => Math.floor(s.c / 8 ** i) % 8);
      times.forEach((k, i) => { if (presses ? k !== presses[i] : s.b >> i & 1) since[i] = t; });
      presses = times;
      seen = s.n; bits = s.b; heard = t;
      s.s.forEach((v, i) => { raw.axes[i] = v / FULL; });
      return true;
    },
    // Brings `raw` up to date: called before each look at it.
    look(t) {
      if (t - heard > QUIET) this.letGo();
      raw.timestamp = heard;
      for (let i = 0; i < BITS; i++) {
        const on = !!(bits >> i & 1) || t - since[i] < HOLD, b = raw.buttons[i];
        b.pressed = b.touched = on; b.value = on ? 1 : 0;
      }
      return raw;
    },
    letGo() { bits = 0; raw.axes.fill(0); since.fill(-1e9); },
    // It came back with a page that counts from 1 again.
    again() { this.letGo(); seen = 0; presses = null; },
  };
}
