// Gives a talker (talk.js) this device's speaker and microphone. The microphone is only listened to for the
// hub's own sounds: nothing is recorded or sent, and it goes off with close().
import { msg } from "../i18n.js";
import { makeModem } from "./sound/modem.js";
import { openSound } from "./sound/sound.js";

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

// make(seconds) -> the talker. Resolves with {close()} once it's listening; call it after a tap.
export async function talkAloud(make) {
  let modem = null, ear = null, talker = null, heard = 0;
  const sound = await openSound(block => {
    if (!ear) return;
    for (const f of ear.push(block)) if (f.bytes) talker.hear(f.bytes);
    heard += block.length;
    const say = talker.tick(heard / sound.rate, ear.busy);
    if (say) sound.play(modem.encode(say));
  });
  modem = makeModem(WAY, sound.rate);
  talker = make(modem.seconds);
  ear = modem.listen();
  return { close() { ear = null; sound.close(); } };
}
