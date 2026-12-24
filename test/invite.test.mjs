// A game's own invitations (src/invite.js): the links, what they may carry, and whose they are.
import test from "node:test";
import assert from "node:assert/strict";
import { invitationIn, inviteAddress, keepInvitation, readInvitation, takeInvitation, waiting, withoutInvitation } from "../src/invite.js";
import { PRIVATE } from "../src/private/games.js";

const site = "https://ajccosta.github.io/gamehub/";
const race = { id: "race", invite: { join: /^[A-Z0-9]{5}$/i, net: /^(relay|pipe)$/ } }, plain = { id: "plain" }, games = [race, plain];
const opened = link => readInvitation(invitationIn(link), games);

test("a page's link brings its invitation to the game", () => {
  const link = new URL(inviteAddress(race, site + "index.html?x=1#AB12C"));
  assert.equal(link.href, site + "index.html#play=race");
  link.searchParams.set("join", "AB12C");
  assert.deepEqual(opened(link.href), { game: race, with: { join: "AB12C" } });
  assert.deepEqual(opened(`${site}#${invitationIn(link.href)}`), { game: race, with: { join: "AB12C" } }, "all after the #");
});

test("room codes, shared games and other links are no invitation", () => {
  for (const link of [site, site + "#AB12C", site + "?join=AB12C", site + "?join=AB12C#AB12C", site + "#game=play", site + "#play=", "no link"])
    assert.equal(invitationIn(link), null, link);
  for (const link of [site + "?join=A#play=nothing", site + "?join=A#play=plain", site + "#play=race", site + "?room=host#play=race"])
    assert.equal(opened(link), null, link);
});

test("a link carries only what the game lets it", () => {
  assert.deepEqual(opened(site + "?join=AB12C&net=relay&room=host&iso=x&replay=y#play=race").with, { join: "AB12C", net: "relay" });
  for (const g of PRIVATE) for (const own of ["room", "game", "play"]) assert.ok(!(own in (g.invite || {})), "the hub's own names");
});

test("what a link carries has the game's format", () => {
  for (const code of ["AB12", "AB12CD", "AB 2C", "AB12C\n", "<b>x<", "\"onx=", "A".repeat(5000), ""])
    assert.equal(opened(`${site}?join=${encodeURIComponent(code)}#play=race`), null, code);
  assert.deepEqual(opened(site + "?join=ab12c&net=<i>#play=race").with, { join: "ab12c" }, "the rest is left out");
  assert.equal(opened(site + "?net=relay#play=race"), null, "nothing to join");
  const garage = PRIVATE.find(g => g.id === "garage");
  assert.deepEqual(readInvitation("play=garage&join=AB12C", PRIVATE), { game: garage, with: { join: "AB12C" } });
  assert.equal(readInvitation("play=garage&join=<img src=x>", PRIVATE), null);
});

test("the address is left without the invitation, and with the rest", () => {
  assert.equal(withoutInvitation(site + "?join=A&net=pipe#play=race", { game: race }), site);
  assert.equal(withoutInvitation(site + "?lang=pt&join=A#play=race", { game: race }), site + "?lang=pt");
});

test("an invitation waits for its game and is one visit's", () => {
  assert.equal(waiting(), null);
  assert.deepEqual(takeInvitation(race, 1), {});
  keepInvitation({ game: race, with: { join: "A" } });
  assert.equal(waiting(), "race");
  assert.deepEqual(takeInvitation(plain, 1), {}, "another game");
  assert.deepEqual(takeInvitation(race, 1), { join: "A" });
  assert.equal(waiting(), null);
  assert.deepEqual(takeInvitation(race, 1), { join: "A" }, "the page loaded again");
  assert.deepEqual(takeInvitation(race, 2), {}, "the next game");
  keepInvitation({ game: race, with: { join: "B" } });
  assert.deepEqual(takeInvitation(race, 2), { join: "B" }, "a new link");
});
