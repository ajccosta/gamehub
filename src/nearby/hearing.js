// What a device hears while it pairs by sound, and what that says about why nothing happens. Pure: the times
// come in as seconds. aloud.js fills it in, box.js shows it.
import { msg } from "../i18n.js";
import { kindOf } from "./talk.js";

const SETTLE = 3;          // seconds before a microphone that gives nothing counts as broken
const STUCK = 15;          // seconds a link over the Wi-Fi may take after the sounds have crossed
const NOTHING = 1e-5;      // a working microphone always hisses more than this
const LATE = 1;            // seconds a device's own sound may take to come back to it

// The first that fits is shown. `s` is what look() gives.
export const FINDINGS = [
  { id: "asleep", when: s => !s.running && s.age > 1, say: msg("The sound is paused by the browser. Tap here to start it.") },
  { id: "dead", when: s => !s.blocks && s.age > SETTLE, say: msg("The microphone is on but gives no sound. Close other apps that use it, then close this box and try again.") },
  { id: "silent", when: s => s.top < NOTHING && s.age > SETTLE, say: msg("The microphone hears nothing at all. Check that it isn't switched off in the device's privacy settings.") },
  { id: "mute", when: s => s.said >= 2 && !s.own, say: msg("This device can't hear its own sound, so the other one can't either. Turn its volume up, disconnect headphones and Bluetooth speakers, and end any call.") },
  { id: "stuck", when: s => s.linking > STUCK, say: msg("The sound works, but the Wi-Fi link doesn't open. Check that both are on the same Wi-Fi and that no VPN is on, or use a phone hotspot.") },
  { id: "same", when: s => s.role === "guest" && s.heard.hello && !s.heard.offer, say: msg("The other device is calling too. Only one taps Listen: the other opens a room, then Play nearby, then Pair by sound.") },
  { id: "oneway", when: s => s.role === "host" && s.heard.hello >= 4 && !s.heard.reply, say: msg("Your friend's device keeps calling, so it can't hear this one. Turn the volume up here and hold the two closer.") },
  { id: "heard", when: s => s.heard[s.role === "guest" ? "offer" : "hello"], say: msg("Heard the other device.") },
  { id: "unclear", when: s => s.unclear, say: msg("Heard the other device, but not clearly. Hold the two closer, away from noise.") },
  { id: "fine", when: s => s.own, say: msg("The speaker and microphone work here. The other device hasn't been heard yet.") },
  { id: "start", when: () => true, say: msg("Checking the speaker and microphone…") },
];
export const finding = s => FINDINGS.find(f => f.when(s));

// role: "host" or "guest". start: when the listening began.
export function makeHearing(role, start) {
  const s = { role, blocks: 0, top: 0, level: 0, said: 0, own: 0, unclear: 0, heard: {} };
  let mine = [], quiet = start, waiting = false, linkingAt = null;
  return {
    block(samples) {
      let top = 0;
      for (const v of samples) top = Math.max(top, Math.abs(v));
      s.blocks++;
      s.top = Math.max(s.top, top);
      s.level = Math.max(top, s.level * .9);
    },
    // This device says `bytes`, which takes `length` seconds.
    say(bytes, now, length) { mine = [...mine.slice(-3), String(bytes)]; quiet = now + length + LATE; waiting = true; },
    // A frame the modem found: {bytes} or {bad}. True when it's somebody else's.
    frame(f, now) {
      if (f.bytes ? mine.includes(String(f.bytes)) : now < quiet) { s.own++; return false; }
      if (!f.bytes) { s.unclear++; return false; }
      const kind = kindOf(f.bytes);
      if (kind) s.heard[kind] = (s.heard[kind] || 0) + 1;
      return true;
    },
    // Whether the sounds have crossed and the link is being opened.
    linking(on, now) { linkingAt = on ? linkingAt ?? now : null; },
    look(now, running = true) {
      if (waiting && now >= quiet) { s.said++; waiting = false; }      // only what has had the time to come back
      return { ...s, running, age: now - start, linking: linkingAt === null ? 0 : now - linkingAt };
    },
  };
}
// 0 to 1 for a meter: from a very quiet room to as loud as it gets.
export const meter = level => Math.max(0, Math.min(1, 1 + Math.log10(Math.max(level, 1e-9)) / 3.5));
// One short line to read out to whoever looks into it.
export const details = (s, about) => [
  `${Math.round(20 * Math.log10(Math.max(s.top, 1e-6)))} dB`, `said ${s.said}`, `own ${s.own}`,
  `heard ${Object.entries(s.heard).map(([k, n]) => k + " " + n).join(" ") || 0}`, `unclear ${s.unclear}`, ...about].join(" · ");
