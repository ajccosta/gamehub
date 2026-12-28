// Playing with someone in the same place, without the matchmaking server: the host's box shows an offer and
// watches for the reply, the guest's shows the reply. Two scans a guest, then the next guest gets a new offer.
// The two can also cross as sound (talk.js): the host turns it on in the same box, the guest taps Listen.
import { t, tr, msg } from "../i18n.js";
import { el } from "../utils.js";
import { openBox, qrPicture, cameraView } from "../qr/box.js";
import { watchCodes } from "../qr/camera.js";
import { offerLink, answerLink } from "./link.js";
import { hostTalk, guestTalk } from "./talk.js";
import { talkAloud, micProblem } from "./aloud.js";
import { details, finding, meter } from "./hearing.js";
import { inviteLink, replyText, readReply } from "../room-code.js";

const HOST_HINT = msg("Your friend taps Scan on GameHub's home screen and reads this code. Then hold the code they get up to this camera. You both need to be on the same Wi-Fi or phone hotspot.");
const NEXT = msg("Linked! The next friend can scan the new code.");
const LINKING = msg("Got it. Linking up…");
const FAILED = msg("Couldn't link up. Check that you're both on the same Wi-Fi or phone hotspot, then scan the new code.");
const STALE = msg("That reply is for an earlier code. Your friend needs to scan the one showing now.");
const NOT_REPLY = msg("That isn't a reply. Your friend's code shows up after they scan this one.");
const NO_CAMERA = msg("There's no camera to read your friend's code with. Pair by sound instead, or friends can join with the room code.");
const NO_NETWORK = msg("This device isn't on a Wi-Fi or phone hotspot. Turn one on and try again.");
const REPLY_HINT = msg("Hold this code up to the host's camera. You're in as soon as they read it.");
const HOST_SOUND = msg("Listening for your friend, who taps Listen on GameHub's home screen. Turn the volume up on both and keep them close. You both need to be on the same Wi-Fi or phone hotspot.");
const NEXT_SOUND = msg("Linked! The next friend can tap Listen, or scan the new code.");
const FAILED_SOUND = msg("Couldn't link up. Check that you're both on the same Wi-Fi or phone hotspot. Still listening, to try again.");
const GUEST_SOUND = msg("Calling the host… Turn the volume up on both and keep them close.");
const NOTHING = msg("Nobody has answered yet. The host opens Play nearby in the room's lobby and turns on Pair by sound.");
const HEARD = code => msg("Heard room {code}. Linking up…", { code });
const LOST = msg("The link didn't open. Trying again: hold the two closer, and check that both are on the same Wi-Fi.");

const QUIET = 20000;      // ms without an answer before the guest is told what the host has to do

// The picture for pairing by sound, wherever it's offered: a speaker and its waves.
export function soundIcon() {
  const icon = el("span", "sound-icon");
  icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M3 9h4l5-4v14l-5-4H3z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18.5 6.5a8 8 0 0 1 0 11"/></svg>';
  return icon;
}

// What this device hears, under a box's note: a meter, what it means in a sentence, and a line of details to read
// out when it won't work. {el, show(s, about), failed(error)}
function hearingView() {
  const root = el("div", "hearing"), bar = el("div", "level"), fill = el("i"), line = el("p"), small = el("small");
  bar.setAttribute("aria-hidden", "true");
  bar.append(fill);
  root.append(bar, line, small);
  root.hidden = true;
  let last = null;
  return {
    el: root,
    show(s, about) {
      const f = finding(s);
      root.hidden = bar.hidden = line.hidden = false;
      fill.style.width = 100 * meter(s.level) + "%";
      if (f !== last) { line.textContent = tr(f.say); root.dataset.finding = f.id; }
      last = f;
      small.textContent = details(s, about);
    },
    failed(e) { root.hidden = false; bar.hidden = line.hidden = true; small.textContent = [e && e.name, e && e.message].filter(Boolean).join(": "); },
    hide() { root.hidden = true; last = null; },
  };
}

// Host: lets guests into room `code`, handing `accept` each link before it opens.
export function hostNearby(code, accept) {
  let offer = null, making = false, linking = false, over = false, last = null, picture = null;
  let sound = null, opening = false;
  const { view, video } = cameraView();
  const b = openBox(t("Play nearby"), () => { over = true; stop(); hush(); if (offer && !linking) offer.conn.close(); }, { stays: true });
  const aloud = el("button", "ghost with-icon");
  aloud.append(soundIcon(), el("span", "", t("Pair by sound")));
  aloud.setAttribute("aria-pressed", "false");
  aloud.addEventListener("click", () => sound ? quiet() : listen());
  b.box.classList.add("nearby");
  b.box.insertBefore(view, b.note);
  const hearing = hearingView();
  b.note.after(aloud, hearing.el);
  b.box.addEventListener("click", () => sound && sound.wake());
  b.say(HOST_HINT);

  async function next(line) {
    offer = null;
    linking = false;
    if (sound) sound.linking(false);
    making = true;
    const made = await offerLink().catch(() => null);
    making = false;
    if (over) { if (made) made.conn.close(); return; }
    if (picture) picture.remove();
    if (!made) { stop(); hush(); view.hidden = true; b.say(NO_NETWORK); return; }
    offer = made;
    b.box.insertBefore(picture = qrPicture(inviteLink(code, location.href, made.ticket)), view);
    b.say(line);
  }
  // Whichever of the camera and the microphone comes first makes the first offer: only with one of them open do
  // browsers give the device's real address.
  const start = line => { if (offer || making || linking) b.say(line); else next(line); };
  // Links up with the guest whose reply this is; false when it's for an earlier offer.
  function link(reply, nextLine, failedLine) {
    const { conn } = offer;
    if (!offer.answer(reply)) return false;
    linking = true;
    if (sound) sound.linking(true);
    accept(conn);
    b.say(LINKING);
    let linked = false;
    conn.on("open", () => { linked = true; if (!over) next(nextLine); });
    conn.on("close", () => { if (!linked && !over) next(failedLine); });
    return true;
  }
  function read(text) {
    if (!offer || linking || text === last) return;   // the camera sees the same reply many times
    const reply = readReply(text);
    if (!reply) { b.say(NOT_REPLY); return; }
    last = text;
    if (!link(reply, NEXT, FAILED)) b.say(STALE);
  }
  async function listen() {
    if (opening) return;
    opening = true;
    const got = await talkAloud("host", seconds => hostTalk({ code, seconds,
      offer: () => offer && !linking ? offer.ticket : null,
      take: reply => link(reply, NEXT_SOUND, FAILED_SOUND) }), hearing.show).catch(e => { if (!over) { b.say(micProblem(e)); hearing.failed(e); } return null; });
    opening = false;
    if (!got) return;
    if (over) { got.close(); return; }
    sound = got;
    aloud.setAttribute("aria-pressed", "true");
    start(HOST_SOUND);
  }
  function hush() {
    if (sound) sound.close();
    sound = null;
    hearing.hide();
    aloud.setAttribute("aria-pressed", "false");
  }
  function quiet() { hush(); if (!linking) b.say(view.hidden ? NO_CAMERA : HOST_HINT); }
  const stop = watchCodes(video, read, { ready: () => { view.hidden = false; start(sound ? HOST_SOUND : HOST_HINT); }, problem: () => { if (!sound) b.say(NO_CAMERA); } });
}

// Guest: shows the reply to the offer's ticket until the host has read it. Resolves with the open link, or null
// if the player closes the box first.
export function joinNearby(ticket) {
  return new Promise(done => {
    let conn = null, over = false;
    const b = openBox(t("Play nearby"), () => { over = true; if (conn && !conn.open) conn.close(); done(conn && conn.open ? conn : null); }, { stays: true });
    answerLink(ticket).catch(() => null).then(made => {
      if (!made) { if (!over) b.say(NO_NETWORK); return; }
      conn = made.conn;
      if (over) { conn.close(); return; }
      conn.on("open", b.close);
      b.box.insertBefore(qrPicture(replyText(made.ticket)), b.note);
      b.say(REPLY_HINT);
    });
  });
}

// Guest, by sound: calls until a host answers. Resolves with {code, link}, the room and the open link to it, or
// null if the player closes the box first.
export function joinBySound() {
  return new Promise(done => {
    let sound = null, conn = null, room = null, over = false, talker = null, hint = null;
    const b = openBox(t("Pair by sound"), () => {
      over = true;
      clearTimeout(hint);
      if (sound) sound.close();
      if (conn && !conn.open) conn.close();
      done(conn && conn.open ? { code: room, link: conn } : null);
    }, { stays: true });
    const hearing = hearingView();
    b.note.after(hearing.el);
    b.box.addEventListener("click", () => sound && sound.wake());
    const drop = () => { if (conn) conn.close(); conn = null; if (sound) sound.linking(false); };
    async function offered(code, ticket) {
      clearTimeout(hint);
      drop();
      b.say(HEARD(code));
      const made = await answerLink(ticket).catch(() => null);
      if (over) { if (made) made.conn.close(); return; }
      if (!made) { b.say(NO_NETWORK); talker.answer(null); return; }
      room = code;
      conn = made.conn;
      conn.on("open", b.close);
      if (sound) sound.linking(true);
      talker.answer(made.ticket);
    }
    b.say(GUEST_SOUND);
    talkAloud("guest", seconds => talker = guestTalk({ seconds, offered, lost: () => { drop(); b.say(LOST); } }), hearing.show).then(got => {
      if (over) { got.close(); return; }
      sound = got;
      hint = setTimeout(() => b.say(NOTHING), QUIET);
    }).catch(e => { if (!over) { b.say(micProblem(e)); hearing.failed(e); } });
  });
}
