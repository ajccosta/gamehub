// Entry point: restore the saved name / invite code, then wire up the static buttons.
import { state } from "./state.js";
import { $, store } from "./utils.js";
import { createGame, startGame, backToLobby, addLocalPlayer } from "./host.js";
import { joinGame, reconnect, leave, sendChat } from "./client.js";
import { renderHome, confirmTap, markChatRead } from "./ui.js";

$("name").value = store.get("gh-name") || "";
const hashCode = location.hash.slice(1).toUpperCase();
if (/^[A-Z0-9]{5}$/.test(hashCode)) { $("join-code").value = hashCode; $("name").focus(); }
renderHome();

$("create").addEventListener("click", () => createGame(state.pickedGame));
$("join").addEventListener("click", () => joinGame($("join-code").value));
$("join-code").addEventListener("keydown", e => { if (e.key === "Enter") joinGame($("join-code").value); });
$("add-local").addEventListener("click", () => {
  const name = $("local-name").value;
  $("local-name").value = "";
  addLocalPlayer(name);
});
$("local-name").addEventListener("keydown", e => { if (e.key === "Enter") $("add-local").click(); });
$("start").addEventListener("click", startGame);
$("again").addEventListener("click", backToLobby);
$("close-result").addEventListener("click", () => { state.resultDismissed = true; $("result").hidden = true; });
$("reconnect").addEventListener("click", reconnect);
for (const id of ["leave-lobby", "leave-game"]) $(id).addEventListener("click", () => {
  const risky = state.role === "host" && state.room && state.room.seats.length > 1;
  if (risky) confirmTap($(id), "Leaving ends it for everyone. Tap again", leave);
  else leave();
});
$("copy-link").addEventListener("click", async () => {
  const url = location.href.split("#")[0] + "#" + state.room.code;
  try { await navigator.clipboard.writeText(url); $("copy-link").textContent = "Link copied"; }
  catch { $("copy-link").textContent = url; }
  setTimeout(() => $("copy-link").textContent = "Copy invite link", 2500);
});
$("chat-form").addEventListener("submit", e => {
  e.preventDefault();
  sendChat($("chat-input").value);
  $("chat-input").value = "";
});
$("chat").addEventListener("toggle", () => { if ($("chat").open) markChatRead(); });
addEventListener("beforeunload", e => { if (state.role === "host" && state.room && state.room.seats.some(s => s.ctrl !== "host" && !s.ctrl.startsWith("local-"))) e.preventDefault(); });
