// A game's own invitations. A game with a page of its own (src/private) can have its own way of playing with
// a friend, by a link. The page makes the link from the address the hub gives it (inviteAddress), adding
// what the friend's page needs as in any address, and the hub hands that to the friend's page:
//   …/?join=CODE#play=<game>   or, all after the #, as the app takes it,   …/#play=<game>&join=CODE
// The game's entry says what its invitations may carry and in what format (`invite: {name: pattern}`, first the
// one an invitation must have), since anyone can write a link: the rest is left out. The hub's own room codes
// (…/#CODE) and shared games (…/#game=, share.js) are neither of these.
//
// An invitation waits in this tab until its game starts here on its own (view.js), however long the password
// takes, and stays that one visit's: a reload gets it again, the next game doesn't.
const KEY = "gh-invitation";
let kept = null;   // when the browser keeps nothing

// A link's invitation in the form that goes after the #, or null when it has none.
export function invitationIn(link) {
  let u; try { u = new URL(link); } catch { return null; }
  const said = new URLSearchParams(u.hash.slice(1));
  if (!said.get("play")) return null;
  for (const [k, v] of u.searchParams) if (!said.has(k)) said.append(k, v);
  return String(said);
}
// That form -> {game: its entry in `games`, with: {name: value}}, or null when no such game takes it.
export function readInvitation(text, games) {
  const said = new URLSearchParams(text || ""), game = games.find(g => g.invite && g.id === said.get("play"));
  if (!game) return null;
  const names = Object.keys(game.invite), sent = names.filter(k => game.invite[k].test(said.get(k) ?? ""));
  return sent.includes(names[0]) ? { game, with: Object.fromEntries(sent.map(k => [k, said.get(k)])) } : null;
}
// The address without the invitation.
export function withoutInvitation(link, { game }) {
  const u = new URL(link);
  for (const k in game.invite) u.searchParams.delete(k);
  u.hash = "";
  return u.href.replace(/#$/, "");
}
// Where a page of `game` invites to.
export const inviteAddress = (game, here = location.href) => `${here.split(/[?#]/)[0]}#play=${encodeURIComponent(game.id)}`;

function keep(it) {
  kept = it;
  try { sessionStorage.setItem(KEY, JSON.stringify(it)); } catch {}
}
function read() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || kept; } catch { return kept; }
}
export const keepInvitation = ({ game, with: sent }) => keep({ game: game.id, with: sent });
// The id of the game an invitation waits for, or null.
export const waiting = () => { const it = read(); return it && !it.visit ? it.game : null; };
// What was sent to `game`, for the visit that takes it ({} when nothing was, or another visit took it).
export function takeInvitation(game, visit) {
  const it = read();
  if (!it || !game.invite || it.game !== game.id || it.visit && it.visit !== visit) return {};
  if (!it.visit) keep({ ...it, visit });
  return it.with;
}
