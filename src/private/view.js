// A private game on the hub's stage: its page in a frame, on each player's device, once it's open there
// (box.js). The pages play each other through the room. A page is told its part in its address,
// ?room=host (the first seat; with &plays=0 when it only shows the game to controllers), guest, or solo when
// there's no one else, and talks by postMessage:
//   page -> hub  {hub: "send", data}   passed on to the other player's page
//                {hub: "again", opened}  its files aren't whole here any more (private/sw.js): it's got anew and opened
//                {hub: "as", controller}  this device goes on as only a controller (true), or with the game
//   hub -> page  {hub: "data", data}   what the other page sent
//                {hub: "left"}         the other player left the game for good
// A page on its own also gets what a friend's link sent it (src/invite.js), and every page the address to make
// such links from, as <meta name="address">.
// A game with a page that is only a controller (`controller` in games.js) opens that instead, without the password,
// for players who choose it and look at the first player's screen.
// Messages can be lost while a device reconnects, so a page that can't miss any asks for them again.
import { el } from "../utils.js";
import { t, who } from "../i18n.js";
import { asController, device, didntStart, opensAlone, start } from "./device.js";
import { PAD, PLAY, SCREEN } from "./roles.js";
import { roleOf } from "../roles.js";
import { state } from "../state.js";
import { inviteAddress, takeInvitation } from "../invite.js";
import { giveAddress, loadGame } from "./frame.js";
import { lockBox } from "./box.js";
import { joiner, pieces } from "./pieces.js";

export function roomView(game) {
  let root, ctx, G, frame, tried, alone, heard, only = false;   // only: the frame is just a controller
  const me = () => ctx.mine.find(i => !G.players[i].out);
  const others = () => G.players.some((p, i) => !p.out && !ctx.mine.includes(i));
  const guest = () => others() && me() > 0, pads = () => !!game.controller && guest() && device(game).controller;
  const post = m => frame?.contentWindow?.postMessage(m, location.origin);

  function onMessage(e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
    if (e.data.hub === "as" && game.controller && guest()) {
      frame = null; tried = null;
      root.replaceChildren();
      ctx.role(e.data.controller ? PAD : PLAY);
      asController(game, !!e.data.controller);
      return draw();
    }
    // While it's still being opened, open() sees for itself that this isn't the game. But a page that lacks files may
    // never count as loaded (Firefox), so one that was there before (`opened`) is taken at its word.
    if (e.data.hub === "again" && (e.data.opened || !frame.classList.contains("loading"))) {
      frame = null; tried = null;
      root.replaceChildren();
      return draw();
    }
    if (e.data.hub !== "send") return;
    for (const p of pieces(e.data.data)) ctx.live(p, me());
  }
  function note(text) { root.replaceChildren(el("p", "private-box note", text)); }

  async function open() {
    const here = root, controller = pads();
    const url = controller ? game.controller : await start(game);
    if (root !== here || !root.isConnected || frame) return;   // another game, or back in the lobby, meanwhile
    if (!url || me() === undefined || controller !== pads()) return draw();
    alone = !others(); only = controller;
    frame = el("iframe", "private-frame");
    frame.allow = ["fullscreen", "gamepad", "autoplay", "screen-wake-lock", "gyroscope", "accelerometer"].join(";");
    frame.title = game.name;
    const sent = Object.entries(alone ? takeInvitation(game, state.room.startedAt) : {}).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join("");
    const shows = !alone && me() === 0 && roleOf(game, state.room.seats, 0)?.id === SCREEN;
    const mine = frame, loading = loadGame(frame, `${url}?room=${alone ? "solo" : me() === 0 ? "host" : "guest"}${shows ? "&plays=0" : ""}${sent}`);
    root.replaceChildren(frame);
    frame.focus();
    const loaded = await loading;
    if (loaded && !controller && game.invite) giveAddress(mine, inviteAddress(game));
    if (loaded || frame !== mine) return;
    frame = null;
    didntStart(game);
    root.replaceChildren();
    draw();
  }
  function draw() {
    if (frame) {
      if (!alone && !others()) { alone = true; post({ hub: "left" }); }
      return;
    }
    if (me() === undefined) return note(t("{names} {n|is|are} playing.", { n: G.players.filter(p => !p.out).length, names: G.players.filter(p => !p.out).map(p => who(p.name)).join(", ") }));
    if (root.querySelector(".private-box:not(.note)")) return;
    const box = el("div", "private-box field");
    root.replaceChildren(box);
    // Once it's open here it starts by itself, after the offer of a passkey. With one, it may take a press.
    lockBox(box, game, { open, guest, become: id => ctx.role(id), changed() {
      const d = device(game), what = pads() ? "controller" : "game";
      if (what === "game" && (!d.mine || d.fresh)) tried = null;
      else if (!d.busy && tried !== what && (what === "controller" || opensAlone(game))) { tried = what; open(); }
    } });
  }

  return {
    keep: true,   // a new language mustn't load the game again
    // The game reads controllers itself; `pad` in games.js says what they do there.
    pad: { own: () => frame, when: () => !!frame && !only, controls: game.pad },
    exact: true,  // what the pages say to each other isn't the hub's to change (tidy.js)
    mount(stage, c) {
      ctx = c; frame = null; tried = null; alone = false; heard = new Map();
      root = el("div", "private-stage");
      stage.append(root);
      removeEventListener("message", onMessage);
      addEventListener("message", onMessage);
    },
    render(g, c) { ctx = c; G = g; draw(); },
    live(seat, data) {
      if (!frame || ctx.mine.includes(seat)) return;
      if (!heard.has(seat)) heard.set(seat, joiner());
      const whole = heard.get(seat)(data);
      if (whole) post({ hub: "data", data: whole.data });
    },
  };
}
