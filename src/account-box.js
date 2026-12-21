// The Account box at the top of Settings (⚙): sign in with one of src/accounts.js, or sign out. It
// only shows where there's a provider set up and a server that keeps players (src/profile.js).
import { $, el, store } from "./utils.js";
import { myName } from "./ui.js";
import { myPid, signedInWith, startSignIn, finishSignIn, signIn, signOut } from "./profile.js";
import { signInsOn } from "./accounts.js";

let note = "";   // how the last try went, shown until the next one
export function renderAccount() {
  const box = $("account"), ways = signInsOn();
  box.hidden = !ways.length || !myPid();
  if (box.hidden) return;
  const on = signedInWith();
  box.replaceChildren(el("label", null, on ? `Signed in with ${on.name}` : "Account (optional)"),
    el("p", "note", on ? "Your ratings, recent games and tournaments come with you wherever you sign in."
      : "Everything works without signing in. Signing in only keeps your ratings, recent games and tournaments when you play on another device."));
  const row = el("div", "seg");
  if (on) row.append(button("Sign out", async () => { note = ""; await signOut(myName()); renderAccount(); }));
  else for (const [via, a] of ways) row.append(button(`Sign in with ${a.name}`, () => { note = ""; startSignIn(via); }));
  box.append(row, el("p", "note", note || (on ? "Signing out here gives this device a new, unrated player."
    : "We keep only an id for your account: never your email, name or picture.")));
}
const button = (text, fn) => { const b = el("button", "ghost small", text); b.type = "button"; b.onclick = fn; return b; };

// Picks up a sign-in signin.html answered. A device with no name yet takes the player's name; otherwise
// the name typed here becomes the player's. -> true when it signed in.
export async function finishAccount() {
  const r = await finishSignIn(myName());
  if (!r) return false;
  note = r.ok ? "" : "Couldn't sign in. Try again?";
  if (r.ok && r.name && !$("name").value.trim()) { $("name").value = r.name; store.set("gh-name", r.name); }
  if (r.ok) signIn(myName());
  renderAccount();
  return r.ok;
}
