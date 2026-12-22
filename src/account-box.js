// The account button left of Settings (⚙) and its sheet: sign in with one of src/accounts.js, or sign
// out. Both only show where there's a provider set up and a server that keeps players (src/profile.js).
import { $, el, store } from "./utils.js";
import { myName } from "./ui.js";
import { myPid, signedInWith, startSignIn, finishSignIn, signIn, signOut } from "./profile.js";
import { signInsOn } from "./accounts.js";
import { openPlayer } from "./player.js";
import { t, tr, msg, onLanguage } from "./i18n.js";

let note = "";   // how the last try went, shown until the next one
onLanguage(renderAccount);
export function renderAccount() {
  const box = $("account-box"), btn = $("account-btn"), ways = signInsOn();
  btn.hidden = !ways.length || !myPid();
  if (btn.hidden) return;
  const on = signedInWith();
  btn.classList.toggle("icon", !!on);
  btn.title = on ? t("Signed in with {name}", { name: on.name }) : t("Sign in (optional)");
  btn.setAttribute("aria-label", btn.title);
  btn.innerHTML = PERSON;
  if (!on) btn.append(el("span", null, t("Sign in")));   // a phone shows only the person
  box.replaceChildren(el("label", null, on ? t("Signed in with {name}", { name: on.name }) : t("Account (optional)")),
    el("p", "note", on ? t("Your ratings, recent games and tournaments come with you wherever you sign in.")
      : t("Everything works without signing in. Signing in only keeps your ratings, recent games and tournaments when you play on another device.")));
  const row = el("div", "seg");
  if (on) row.append(button(t("Sign out"), async () => { note = ""; await signOut(myName()); renderAccount(); }));
  else for (const [via, a] of ways) row.append(button(t("Sign in with {name}", { name: a.name }), () => { note = ""; startSignIn(via); }));
  row.append(button(t("Your ratings and games"), () => openPlayer(myPid(), myName())));
  box.append(row, el("p", "note", note ? tr(note) : on ? t("Signing out here gives this device a new, unrated player.")
    : t("We keep only an id for your account: never your email, name or picture.")));
}
// A head and shoulders, drawn like the other header icons.
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
const button = (text, fn) => { const b = el("button", "ghost small", text); b.type = "button"; b.onclick = fn; return b; };

// Picks up a sign-in signin.html answered. A device with no name yet takes the player's name; otherwise
// the name typed here becomes the player's. -> true when it signed in.
export async function finishAccount() {
  const r = await finishSignIn(myName());
  if (!r) return false;
  note = r.ok ? "" : msg("Couldn't sign in. Try again?");
  if (r.ok && r.name && !$("name").value.trim()) { $("name").value = r.name; store.set("gh-name", r.name); }
  if (r.ok) signIn(myName());
  renderAccount();
  return r.ok;
}
