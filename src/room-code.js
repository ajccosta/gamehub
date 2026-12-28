// Room codes and invite links, wherever they come from: the address bar, a link the app was opened with, or a
// QR code. A QR code can hold anything, so only this hub's own links and bare room codes are taken, and only
// for the code in them: nothing scanned is ever opened, run or shown as HTML.
//
// The code can come with a ticket (nearby/ticket.js) for linking up with the host directly: …/#CODE.ticket. An
// ordinary way in, such as the phone's own camera app, takes the code and leaves the ticket.
import { readLink } from "./app.js";
import { unpack } from "./nearby/ticket.js";

export const SITE = "https://ajccosta.github.io/gamehub/";
const CODE = /^[A-Z0-9]{5}$/, WITH_TICKET = /^([^.]*)\.([\w-]+)$/, REPLY = "near:";

// The link that brings a friend to room `code`, from the page at `here`. `ticket`: for a direct link, too.
export const inviteLink = (code, here = location.href, ticket = "") => here.split("#")[0] + "#" + code + (ticket && "." + ticket);

// What comes after a link's # -> the room's code, or null when it isn't one.
export function roomIn(hash) {
  const code = String(hash || "").replace(WITH_TICKET, "$1").toUpperCase();
  return CODE.test(code) ? code : null;
}
// Text from a QR code -> {code, ticket} of the room, or null; `ticket` is null for an ordinary invitation. Links
// count when they are to this page, to the hub's site or to its app, whatever else is in them.
export function readRoom(text, here = location.href) {
  text = String(text || "").trim();
  if (CODE.test(text.toUpperCase())) return { code: text.toUpperCase(), ticket: null };
  let u; try { u = new URL(text); } catch { return null; }
  const ours = u.protocol === "gamehub:" ? u.host === "open" : [here, SITE].some(page => pageOf(page) === pageOf(u));
  const to = ours && readLink(text);
  const code = to ? roomIn(to.hash) : null, [, , ticket] = to && WITH_TICKET.exec(to.hash) || [];
  return code && { code, ticket: ticket && unpack(ticket) ? ticket : null };
}
// What a guest's screen shows the host in return for a ticket, and back: a ticket's text, or null.
export const replyText = ticket => REPLY + ticket;
export const readReply = text => String(text).startsWith(REPLY) ? text.slice(REPLY.length) : null;
const pageOf = link => { const u = new URL(link); return u.origin + u.pathname.replace(/index\.html$/, ""); };
