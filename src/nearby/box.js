// Playing with someone in the same place, without the matchmaking server: the host's box shows an offer and
// watches for the reply, the guest's shows the reply. Two scans a guest, then the next guest gets a new offer.
import { t, msg } from "../i18n.js";
import { openBox, qrPicture, cameraView } from "../qr/box.js";
import { watchCodes } from "../qr/camera.js";
import { offerLink, answerLink } from "./link.js";
import { inviteLink, replyText, readReply } from "../room-code.js";

const HOST_HINT = msg("Your friend taps Scan on GameHub's home screen and reads this code. Then hold the code they get up to this camera. You both need to be on the same Wi-Fi or phone hotspot.");
const NEXT = msg("Linked! The next friend can scan the new code.");
const LINKING = msg("Got it. Linking up…");
const FAILED = msg("Couldn't link up. Check that you're both on the same Wi-Fi or phone hotspot, then scan the new code.");
const STALE = msg("That reply is for an earlier code. Your friend needs to scan the one showing now.");
const NOT_REPLY = msg("That isn't a reply. Your friend's code shows up after they scan this one.");
const NO_CAMERA = msg("Playing nearby needs the camera, to read your friend's code. Friends can still join with the room code.");
const NO_NETWORK = msg("This device isn't on a Wi-Fi or phone hotspot. Turn one on and try again.");
const REPLY_HINT = msg("Hold this code up to the host's camera. You're in as soon as they read it.");

// Host: lets guests into room `code`, handing `accept` each link before it opens.
export function hostNearby(code, accept) {
  let offer = null, linking = false, over = false, last = null;
  const { view, video } = cameraView();
  const b = openBox(t("Play nearby"), () => { over = true; stop(); if (offer && !linking) offer.conn.close(); }, { stays: true });
  b.box.classList.add("nearby");
  b.box.insertBefore(view, b.note);
  b.say(HOST_HINT);
  let picture = null;
  async function next(line) {
    offer = null;
    linking = false;
    const made = await offerLink().catch(() => null);
    if (over) { if (made) made.conn.close(); return; }
    if (picture) picture.remove();
    if (!made) { stop(); view.hidden = true; b.say(NO_NETWORK); return; }
    offer = made;
    b.box.insertBefore(picture = qrPicture(inviteLink(code, location.href, made.ticket)), view);
    b.say(line);
  }
  function read(text) {
    if (!offer || linking || text === last) return;   // the camera sees the same reply many times
    const reply = readReply(text);
    if (!reply) { b.say(NOT_REPLY); return; }
    last = text;
    const { conn } = offer;
    if (!offer.answer(reply)) { b.say(STALE); return; }
    linking = true;
    accept(conn);
    b.say(LINKING);
    let linked = false;
    conn.on("open", () => { linked = true; if (!over) next(NEXT); });
    conn.on("close", () => { if (!linked && !over) next(FAILED); });
  }
  // The camera comes first: only then do browsers give the device's real address.
  const stop = watchCodes(video, read, { ready: () => { view.hidden = false; next(HOST_HINT); }, problem: () => b.say(NO_CAMERA) });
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
