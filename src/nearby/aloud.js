// Gives a talker (talk.js) this device's speaker and microphone. The microphone is only listened to for the
// hub's own sounds: nothing is recorded or sent, and it goes off with close().
import { msg } from "../i18n.js";
import { makeModem } from "./sound/modem.js";
import { LEAD, openSound } from "./sound/sound.js";
import { makeHearing } from "./hearing.js";
import { checkFrame } from "./talk.js";

const WAY = "sure";       // the sturdiest: it's the one that gets through echoes, noise and low volume

// Why there's no microphone, by the name of the browser's error.
const REFUSED = msg("The microphone isn't allowed here. Allow it in the phone's or browser's settings and try again.");
const NONE = msg("There's no microphone to use on this device.");
const PROBLEMS = {
  NotAllowedError: REFUSED, SecurityError: REFUSED,
  NotFoundError: NONE, OverconstrainedError: NONE,
  NotReadableError: msg("Another app is using the microphone. Close it and try again."),
};
const INSECURE = msg("Browsers only lend the microphone to pages opened over https.");
const OTHER = msg("The microphone didn't start.");
export const micProblem = e => globalThis.isSecureContext === false ? INSECURE : PROBLEMS[e && e.name] || OTHER;

const CHECKS = 4, EVERY = 5;       // times a host's device tries to hear itself, and seconds between them
const LOOK = 250;                  // ms between looks at what it hears

// make(seconds) -> the talker. Resolves with {linking(on), wake(), close()} once it's listening; call it after a tap.
// role: "host" or "guest". show(s, about): called again and again with what it hears (hearing.js) and with words
// about the microphone and speaker.
export async function talkAloud(role, make, show = () => {}) {
  let modem = null, ear = null, talker = null, hearing = null, heard = 0, checks = role === "host" ? CHECKS : 0, check = .5;
  const now = () => performance.now() / 1000;
  const say = bytes => {
    hearing.say(bytes, now(), modem.seconds(bytes.length) + LEAD);
    sound.play(modem.encode(bytes));
  };
  const sound = await openSound(block => {
    if (!ear) return;
    hearing.block(block);
    for (const f of ear.push(block)) if (hearing.frame(f, now())) talker.hear(f.bytes);
    if (!ear) return;                                     // closed by what it heard
    heard += block.length;
    const time = heard / sound.rate, said = talker.tick(time, ear.busy);
    if (said) say(said);
    else if (checks && time >= check && !ear.busy) {
      if (hearing.look(now()).own) checks = 0;
      else { checks--; check = time + EVERY; say(checkFrame()); }
    }
  });
  modem = makeModem(WAY, sound.rate);
  hearing = makeHearing(role, now());
  talker = make(length => modem.seconds(length) + LEAD);
  ear = modem.listen();
  const cleaning = Object.entries(sound.settings).filter(([k, v]) => /Cancell|Suppress|autoGain/.test(k) && v).map(([k]) => k);
  const about = () => [sound.rate + " Hz", sound.running() ? "running" : "paused", cleaning.join(" ") || "raw"];
  const look = setInterval(() => show(hearing.look(now(), sound.running()), about()), LOOK);
  return {
    linking: on => hearing.linking(on, now()),
    wake: sound.wake,
    close() { ear = null; clearInterval(look); sound.close(); },
  };
}
