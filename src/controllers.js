// A player who came to the room on a device of their own, as a controller of the host's screen and nothing else: the
// host picks "Controller only" (host.js, setPad) and their seat then plays on the host's screen. Their device shows the
// same controller as a phone that scanned a code (controller.html), and what the two say to each other goes over the
// link they already have in the room, as {t: "pad", m}. To src/pad/phones.js it's one more phone.
import { state } from "./state.js";
import { el, TOKEN } from "./utils.js";
import { t } from "./i18n.js";
import { gameById } from "./games/index.js";
import { canPad } from "./hands.js";
import { isWatched } from "./watch.js";
import { sendFast } from "./fast.js";

// Whether seat s is one just now: a game that needs a screen per player gives them theirs back while it's the room's.
export const isPad = (room, s) => !!s.pad && !isWatched(room) && canPad(gameById(room.gameId));

// --- the host's side ----------------------------------------------------------------------------------------------

let load = () => import("./pad/phones.js");
// start.js has its own way to bring phones.js, which brings the rest of src/pad/ too.
export const setLoader = f => { load = f; };
const SOON = 300, WAITING = 20;   // ms between two hellos, and messages kept until phones.js is here
const links = new Map();          // conn -> its link, like the one a phone that scanned a code has (pad/link.js)

function linkOn(conn) {
  const on = { data: [], close: [] }, waiting = [];
  let closed = false, ready = false;
  const link = {
    owner: conn.token, born: Date.now(),
    gone: false,                  // closed for good, and not just lost
    on(what, f) { on[what].push(f); },
    send(m) { if (!closed) try { conn.send({ t: "pad", m }); } catch {} },
    quick(m) { if (!closed) try { sendFast(conn, { t: "pad", m }); } catch {} },
    close() {
      if (closed) return;
      closed = true;
      if (links.get(conn) === link) links.delete(conn);
      for (const f of on.close) f();
    },
    hear(m) { if (ready) for (const f of on.data) f(m); else if (waiting.length < WAITING) waiting.push(m); },
  };
  links.set(conn, link);
  load().then(phones => {
    if (closed) return;
    phones.knock(link);
    ready = true;
    for (const m of waiting) link.hear(m);
  }, () => link.close());
  return link;
}
// What the device of a player who is a controller said. Its page says hello each time it's opened.
export function padSaid(conn, m) {
  if (!m || typeof m !== "object") return;
  let link = links.get(conn);
  if (m.phone) {
    if (link && Date.now() - link.born < SOON) return;
    if (link) link.close();
    link = linkOn(conn);
  }
  if (link) link.hear(m);
}
export function padGone(conn) { const link = links.get(conn); if (link) link.close(); }
// Ends the links of the devices that aren't controllers any more.
export function sweepPads(stays) {
  for (const link of [...links.values()]) if (!stays(link.owner)) { link.gone = true; link.close(); }
}

// --- the player's side --------------------------------------------------------------------------------------------

let frame = null, up = false, aside = false;   // aside: they asked for their own screen, and the host hasn't heard yet
const say = (m, quick) => { const c = state.hostConn; if (up && c && c.open) try { (quick ? sendFast : (to, msg) => to.send(msg))(c, { t: "pad", m }); } catch {} };
const pass = m => { if (frame) frame.contentWindow.postMessage(m, location.origin); };

// Puts the controller over this device's page when its player is one, and takes it away after. Returns whether it's there.
export function padSelf() {
  const room = state.role === "client" && state.room, seat = room && room.seats.find(s => s.ctrl === TOKEN);
  if (!seat || !seat.pad) aside = false;
  const on = !!seat && !aside && isPad(room, seat);
  if (on && !frame) {
    frame = el("iframe", "pad-self");
    frame.title = t("Controller");
    frame.allow = "fullscreen; screen-wake-lock; gyroscope; accelerometer";
    frame.src = "controller.html#room";
    document.body.append(frame);
    frame.focus();
  } else if (!on && frame) { frame.remove(); frame = null; }
  return on;
}
// The link to the host came up (it has said hello) or went.
export function padLink(is) {
  up = is;
  if (up && aside) say({ bye: 1 });
  pass({ up });
}
export const padHeard = m => pass({ pad: m });
if (typeof addEventListener === "function") addEventListener("message", e => {
  if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
  const { ready, pad, quick } = e.data;
  if (ready) { pass({ up }); return; }
  if (!pad) return;
  say(pad, quick);
  if (pad.bye) { aside = true; again(); }
});
// ui.js says how to draw the page again: it isn't brought from here.
let again = () => padSelf();
export const onAside = f => { again = f; };
