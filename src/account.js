// What the server keeps for this browser's player beyond ratings: friends, a picture, settings that follow
// the account and totals of games (relay/friends.cjs; friends-rules.js has its shape). It only starts keeping
// any of it once the player opens Friends, picks a picture or signs in. Where the server doesn't have this,
// or can't be reached, nothing of it shows and everything else goes on as it was.
import { api, auth, signIn } from "./profile.js";
import { myName } from "./ui.js";

let view = null, owner = null;     // the server's last answer (viewOf), and whose it is
let lacks = false;                 // an older server, or one that refuses this page
let asked = 0, shown = 0;          // answers can come back out of order: only a newer one counts
const hooks = [];

const current = () => { const a = auth(); return a && a.pid === owner ? view : null; };
export const available = () => !lacks && !!current();
export const mine = () => { const v = current(); return v && !v.none ? v : null; };
export const lacking = () => lacks;
export const onAccount = fn => hooks.push(fn);
const tell = () => { for (const fn of hooks) fn(); };

// Asks for one of friends-rules.js's REQUESTS -> the answer. Throws {status, why} when it's refused.
export async function ask(what, fields = {}, again = true) {
  const who = auth();
  if (!who) throw Object.assign(new Error("no player"), { status: 0 });
  const n = ++asked;
  let got;
  try { got = await api("/friends", { ...who, do: what, ...fields }); }
  catch (e) {
    // Signed out from another device, or deleted there: this browser gets a player of its own again. What was
    // meant for the old one (deleting it, say) is never done to the new one.
    if (e.status === 403 && again) {
      await signIn(myName());
      if (auth() && auth().pid !== who.pid) {
        tell();
        const look = ask("look", {}, false);
        if (what === "here" || what === "look") return look;
        look.catch(() => {});
        throw Object.assign(new Error("signed out"), { status: 403, why: "signedout" });
      }
    }
    if (e.status === 403 || (e.status === 404 && what === "look")) { lacks = true; tell(); }
    throw e;
  }
  const now = auth();
  if (got && (got.code || got.none) && now && now.pid === who.pid && n > shown) { shown = n; view = got; owner = who.pid; tell(); }
  return got;
}
// The same, first starting the account if there's nothing kept for this player yet.
export async function askStarted(what, fields) {
  if (!mine()) await ask("start");
  return what ? ask(what, fields) : mine();
}
