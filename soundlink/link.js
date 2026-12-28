// Several devices in one room, on one air: everyone hears everyone, themselves too, and two at once are noise.
// Whoever wants to speak waits for quiet, then says it until each one it's for has answered.
//
//   makeLink({ me, all, modem, settle, random }) -> { send(to, bytes, told), hear(frames, busy), tick(t) -> samples or null }
//
// me: 1 to 15, all: everyone's numbers, to: one of them or 0 for all. The caller calls tick often, plays what it
// gives at once, and hands over what modem.listen() heard. `told({ ok, tries, seconds, missing })` ends a send.
// Nothing here knows of clocks, speakers or microphones: `t` is seconds, from anywhere.
//
// A frame is two bytes and what's being said: from | to, kind | number. The number tells a repeat from news.
import { LONGEST } from "../src/nearby/sound/modem.js";

const SAY = 0, GOT = 1, LETGO = 2;       // LETGO: news nobody answers, as good as the last of its kind
export const MOST = LONGEST - 2;         // bytes in one go
const TRIES = 8;

export function makeLink({ me, all, modem, settle = .3, random = Math.random, onMessage = () => {} }) {
  const others = all.filter(n => n !== me).sort((a, b) => a - b), queue = [], heard = new Map(), owed = [];
  const answer = modem.seconds(2), slot = answer + settle;       // settle: seconds sound takes to get out of one device and into another
  let now = 0, quietFrom = 0, playing = 0, busy = false, number = Math.floor(random() * 64), pending = null;

  const pack = (to, kind, n, bytes = []) => Uint8Array.from([me << 4 | to, kind << 6 | n, ...bytes]);
  const wait = tries => random() * slot * Math.min(8, 2 ** tries);
  function play(bytes) {
    playing = now + modem.seconds(bytes.length);
    return modem.encode(bytes);
  }
  function finish(ok) {
    const { told, tries, since, left } = pending;
    pending = null;
    told({ ok, tries, seconds: now - since, missing: [...left] });
  }
  const link = {
    get waiting() { return queue.length + (pending ? 1 : 0); },
    send(to, bytes, told = () => {}, { sure = true } = {}) {
      if (!bytes.length || bytes.length > MOST) throw new Error("1 to " + MOST + " bytes");
      queue.push({ to, bytes, told, sure });
    },
    hear(frames, nowBusy) {
      busy = nowBusy;
      for (const { bytes } of frames) {
        if (!bytes || bytes.length < 2) continue;
        const from = bytes[0] >> 4, to = bytes[0] & 15, kind = bytes[1] >> 6, n = bytes[1] & 63;
        if (from === me || !others.includes(from)) continue;       // our own voice, or strangers
        if (kind === GOT) {
          if (to === me && pending && pending.n === n && pending.left.delete(from) && !pending.left.size) finish(true);
          continue;
        }
        const answers = kind === LETGO ? 0 : to ? 1 : others.length;
        quietFrom = Math.max(quietFrom, now + answers * slot);      // the air is theirs who answer
        if (to && to !== me) continue;
        // Everyone answers in turn, by number, or they'd all speak at once.
        if (answers) owed.push({ to: from, n, at: now + .02 + (to ? 0 : all.filter(o => o !== from && o < me).length * slot) });
        if (heard.get(from) === n) continue;
        heard.set(from, n);
        onMessage({ from, to, bytes: bytes.slice(2) });
      }
    },
    tick(t) {
      now = t;
      if (now < playing) return null;
      const due = owed.findIndex(o => o.at <= now);
      if (due >= 0) { const [o] = owed.splice(due, 1); return play(pack(o.to, GOT, o.n)); }
      if (owed.length || busy) { if (busy) quietFrom = Math.max(quietFrom, now + .02 + wait(0)); return null; }
      if (pending && now >= pending.until && pending.tries >= TRIES) finish(false);
      if (!pending && queue.length) {
        const { to, bytes, told, sure } = queue.shift();
        number = (number + 1) & 63;
        pending = { to, bytes, told, sure, n: number, tries: 0, since: now, until: 0, left: new Set(to ? [to] : others) };
      }
      if (!pending || now < pending.until || now < quietFrom) return null;
      const p = pending, out = play(pack(p.to, p.sure ? SAY : LETGO, p.n, p.bytes));
      p.tries++;
      if (!p.sure) { p.left.clear(); finish(true); return out; }
      p.until = playing + (p.to ? 1 : others.length) * slot + settle + wait(p.tries);
      return out;
    },
  };
  return link;
}
