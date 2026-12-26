// The account button left of Settings (⚙) and its sheet: sign in with one of src/accounts.js, or sign
// out. Both only show where there's a provider set up and a server that keeps players (src/profile.js).
// Where the server keeps more for a player (src/account.js), also: a picture, totals of games finished, a
// copy of what's kept, signing out other devices, and deleting it all.
import { $, el, store } from "./utils.js";
import { myName, gameIcon, confirmTap } from "./ui.js";
import { myPid, signedInWith, startSignIn, finishSignIn, signIn, signOut } from "./profile.js";
import { signInsOn } from "./accounts.js";
import { openPlayer } from "./player.js";
import { ask, askStarted, available, mine, onAccount } from "./account.js";
import { forgetSync, totals } from "./account-sync.js";
import { checkIn, problem } from "./friends.js";
import { FIGURES, COLOURS } from "./friends-rules.js";
import { picture, COLOUR, faceName, colourName } from "./pictures.js";
import { GAMES } from "./games/index.js";
import { saveFile, saves } from "./save.js";
import { t, tr, msg, onLanguage } from "./i18n.js";

let note = "";   // how the last try went, shown until the next one
onLanguage(renderAccount);
// What the server keeps changed: drawn again only if any of it shows, and never under an open confirmation.
let drawn = "";
onAccount(() => { const now = JSON.stringify([available(), myPid(), (mine() || {}).pic, totals()]); if (now !== drawn) { drawn = now; renderAccount(); } });
export function renderAccount() {
  const box = $("account-box"), btn = $("account-btn"), ways = signInsOn();
  btn.hidden = !ways.length || !myPid();
  if (btn.hidden) return;
  const on = signedInWith(), kept = available();
  btn.classList.toggle("icon", !!on);
  btn.title = on ? t("Signed in with {name}", { name: on.name }) : t("Sign in (optional)");
  btn.setAttribute("aria-label", btn.title);
  btn.innerHTML = PERSON;
  if (!on) btn.append(el("span", null, t("Sign in")));   // a phone shows only the person
  box.replaceChildren(el("label", null, on ? t("Signed in with {name}", { name: on.name }) : t("Account (optional)")),
    el("p", "note", on ? kept ? t("Your ratings, games, tournaments, friends and settings come with you wherever you sign in.") : t("Your ratings, recent games and tournaments come with you wherever you sign in.")
      : kept ? t("Everything works without signing in. Signing in keeps your ratings, games, tournaments, friends and settings when you play on another device. If that account already has a player, you become that one: what this device has isn't added to it.") : t("Everything works without signing in. Signing in only keeps your ratings, recent games and tournaments when you play on another device.")));
  const row = el("div", "seg");
  if (on) row.append(button(t("Sign out"), async () => { note = ""; await signOut(myName()); forgetSync(); renderAccount(); checkIn(); }));
  else for (const [via, a] of ways) row.append(button(t("Sign in with {name}", { name: a.name }), () => { note = ""; startSignIn(via); }));
  row.append(button(t("Your ratings and games"), () => openPlayer(myPid(), myName())));
  if (kept) box.append(...pictureChooser());
  box.append(row, ...(kept ? keptPart(on) : []), el("p", "note", note ? tr(note) : on ? t("Signing out here gives this device a new, unrated player.")
    : t("From the account you sign in with we keep only an id: never its email, name or picture.")));
}
// A head and shoulders, drawn like the other header icons.
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
const button = (text, fn) => { const b = el("button", "ghost small", text); b.type = "button"; b.onclick = () => fn(b); return b; };


// Does what a button asks of the server, and says so when it can't.
async function act(fn, done = "") {
  try { await fn(); note = done; } catch (e) { note = problem(e); }
  renderAccount();
}
// A face over a colour. The first pick starts with the other half's first.
function pictureChooser() {
  const now = (mine() || {}).pic, pic = now || { figure: FIGURES[0], colour: COLOURS[0] };
  const choices = (label, keys, field, draw, name) => {
    const row = el("div", "pick-face");
    row.setAttribute("role", "group"); row.setAttribute("aria-label", label);
    row.append(...keys.map(k => {
      const b = button("", () => act(() => askStarted("set", { pic: { ...pic, [field]: k } }))), on = !!now && now[field] === k;
      b.innerHTML = draw(k); b.title = name(k); b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", on);
      b.classList.toggle("on", on);
      return b;
    }));
    return row;
  };
  return [el("label", null, t("Your picture")),
    choices(t("Picture"), FIGURES, "figure", k => picture({ ...pic, figure: k }), faceName),
    choices(t("Colour"), COLOURS, "colour", k => `<span class="dot" style="background:${COLOUR[k].fill}"></span>`, colourName)];
}
function keptPart(on) {
  const out = [], all = Object.entries(totals()).map(([id, [n]]) => [GAMES.find(g => g.id === id), n]).filter(([g]) => g).sort((a, b) => b[1] - a[1]);
  if (all.length) {
    const box = el("details", "rules-box"), ul = el("ul", "totals");
    ul.append(...all.map(([g, n]) => { const li = el("li"); li.append(gameIcon(g), el("span", null, g.name), el("b", null, String(n))); return li; }));
    box.append(el("summary", null, t("{n} {n|game|games} finished", { n: all.reduce((sum, [, n]) => sum + n, 0) })), ul);
    out.push(box);
  }
  const row = el("div", "seg");
  if (saves("json")) row.append(button(t("Download my data"), () => act(async () => {
    const data = await ask("data");
    if (await saveFile(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "game-hub", "json", "application/json") === false) throw {};
  })));
  if (on) row.append(button(t("Sign out my other devices"), b => confirmTap(b, t("Tap again"), () => act(() => ask("others"), msg("Your other devices are signed out.")))));
  row.append(button(t("Delete everything"), b => confirmTap(b, t("Friends, ratings and settings go for good. Tap again"), () => act(async () => {
    await ask("delete", { sure: true });
    forgetSync();
    await signOut(myName());
    checkIn();
  }, msg("Deleted. This device has a new, unrated player.")))));
  return [...out, row];
}

// Picks up a sign-in signin.html answered. A device with no name yet takes the player's name; otherwise
// the name typed here becomes the player's. -> true when it signed in.
export async function finishAccount() {
  const r = await finishSignIn(myName());
  if (!r) return false;
  note = r.ok ? "" : msg("Couldn't sign in. Try again?");
  if (r.ok && r.name && !$("name").value.trim()) { $("name").value = r.name; store.set("gh-name", r.name); }
  if (r.ok) { signIn(myName()); checkIn(); }
  renderAccount();
  return r.ok;
}
