// Room codes and invite links, wherever they come from: the address bar, a link the app was opened with, or a
// QR code. A QR code can hold anything, so only this hub's own links and bare room codes are taken, and only
// for the code in them: nothing scanned is ever opened, run or shown as HTML.
import { readLink } from "./app.js";

const SITE = "https://ajccosta.github.io/gamehub/";
const CODE = /^[A-Z0-9]{5}$/;

// The link that brings a friend to room `code`, from the page at `here`.
export const inviteLink = (code, here = location.href) => here.split("#")[0] + "#" + code;

// What comes after a link's # -> the room's code, or null when it isn't one.
export function roomIn(hash) {
  const code = String(hash || "").toUpperCase();
  return CODE.test(code) ? code : null;
}
// Text from a QR code -> the room's code, or null. Links count when they are to this page, to the hub's site
// or to its app, whatever else is in them.
export function readRoom(text, here = location.href) {
  text = String(text || "").trim();
  if (roomIn(text)) return roomIn(text);
  let u; try { u = new URL(text); } catch { return null; }
  const ours = u.protocol === "gamehub:" ? u.host === "open" : [here, SITE].some(page => pageOf(page) === pageOf(u));
  const to = ours && readLink(text);
  return to ? roomIn(to.hash) : null;
}
const pageOf = link => { const u = new URL(link); return u.origin + u.pathname.replace(/index\.html$/, ""); };
