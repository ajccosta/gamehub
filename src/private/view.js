// A private game on the hub's stage: its page in a frame, on each player's device, once it's open there
// (box.js). The pages play each other through the room. A page is told its part in its address,
// ?room=host (the first seat), guest, or solo when there's no one else, and talks by postMessage:
//   page -> hub  {hub: "send", data}   passed on to the other player's page
//   hub -> page  {hub: "data", data}   what the other page sent
//                {hub: "left"}         the other player left the game for good
// A page on its own also gets what a friend's link sent it (src/invite.js), and every page the address to make
// such links from, as <meta name="address">.
// Messages can be lost while a device reconnects, so a page that can't miss any asks for them again.
import { el } from "../utils.js";
import { t, who } from "../i18n.js";
import { device, didntStart, opensAlone, start } from "./device.js";
import { state } from "../state.js";
import { inviteAddress, takeInvitation } from "../invite.js";
import { giveAddress, loadGame } from "./frame.js";
import { lockBox } from "./box.js";
import { joiner, pieces } from "./pieces.js";

export function roomView(game) {
  let root, ctx, G, frame, tried, alone, heard;
  const me = () => ctx.mine.find(i => !G.players[i].out);
  const others = () => G.players.some((p, i) => !p.out && !ctx.mine.includes(i));
  const post = m => frame?.contentWindow?.postMessage(m, location.origin);

  function onMessage(e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || e.data?.hub !== "send") return;
    for (const p of pieces(e.data.data)) ctx.live(p, me());
  }
  function note(text) { root.replaceChildren(el("p", "private-box note", text)); }

  async function open() {
    const here = root;
    const url = await start(game);
    if (root !== here || !root.isConnected) return;   // another game, or back in the lobby, meanwhile
    if (!url || me() === undefined) return draw();
    alone = !others();
    frame = el("iframe", "private-frame");
    frame.allow = ["fullscreen", "gamepad", "autoplay", "screen-wake-lock"].join(";");
    frame.title = game.name;
    const sent = Object.entries(alone ? takeInvitation(game, state.room.startedAt) : {}).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join("");
    const mine = frame, loading = loadGame(frame, `${url}?room=${alone ? "solo" : me() === 0 ? "host" : "guest"}${sent}`);
    root.replaceChildren(frame);
    frame.focus();
    const loaded = await loading;
    if (loaded && game.invite) giveAddress(mine, inviteAddress(game));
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
    lockBox(box, game, () => {
      const d = device(game);
      if (!d.mine || d.fresh) tried = false;
      else if (!d.busy && !tried && opensAlone(game)) { tried = true; open(); }
    }, open);
  }

  return {
    keep: true,   // a new language mustn't load the game again
    exact: true,  // what the pages say to each other isn't the hub's to change (tidy.js)
    mount(stage, c) {
      ctx = c; frame = null; tried = false; alone = false; heard = new Map();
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
