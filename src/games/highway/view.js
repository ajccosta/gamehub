// The High Way on the hub's stage: the web build in a frame (race.html), in the lobby the speaker's device (see
// rules.js) asks the race server for. Devices without a player (spectators, the home screen's preview) see the
// picture and how the race stands instead.
import { HIGHWAY } from "./config.js";
import { scene } from "./art.js";
import { speaker } from "./rules.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t, tr, msg: say } = scope("highway");

const PAGE = new URL("../../../race.html", import.meta.url).href;
let root, frame, msg, ctx, G, asked = null, shown = null;

// Asks the race server for a lobby for this game, once per game (keyed by its id).
async function askRoom(g) {
  asked = g.id;
  try {
    const r = await fetch(`${HIGHWAY.api}/lobbies`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...race(g), seats: g.players.length, seed: g.seed }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) return ctx.act({ t: "failed", why: say("The race server said {n}.", { n: r.status }) }, speaker(G || g));
    const { room, a } = await r.json();
    ctx.act({ t: "room", room, a }, speaker(G || g));
  } catch (e) {
    ctx.act({ t: "failed", why: e.name === "TimeoutError" ? say("The race server didn't answer.")
      : e instanceof TypeError ? say("Couldn't reach the race server. The High Way needs the internet.") : e.message }, speaker(G || g));
  }
}

// What the race server's lobby takes: the race but the car (a game from before the settings has none).
function race(g) {
  const { car, ...track } = g.race || {};
  return track;
}

// The build posts {highway: "result", places} when the race ends; the speaker's device passes it on.
function onMessage(e) {
  if (!G || !frame || e.source !== frame.contentWindow || !e.data || e.data.highway !== "result") return;
  if (ctx.mine.includes(speaker(G)) && !G.done) ctx.act({ t: "result", places: e.data.places }, speaker(G));
}

function picture(text, list) {
  root.replaceChildren();
  frame = null; shown = null;
  const pic = el("div", "hw-pic");
  pic.innerHTML = `<svg viewBox="0 0 32 32">${scene()}</svg>`;
  msg = el("div", "hw-msg", text);
  root.append(pic, msg);
  if (list) {
    const ol = el("ol", "hw-places");
    for (const n of list) ol.append(el("li", "", who(n)));
    msg.append(ol);
  }
}

export const view = {
  keep: true,            // a new language mustn't load the race again: render sets the text around it
  mount(stage, c) {
    ctx = c; G = null; asked = null; shown = null; frame = null;
    root = el("div", "hw");
    stage.append(root);
    removeEventListener("message", onMessage);
    addEventListener("message", onMessage);
  },
  render(g, c) {
    ctx = c; G = g;
    if (g.done) return picture(g.error ? tr(g.error) : t("The race is over."), g.places);
    if (g.room === null) {
      if (ctx.mine.includes(speaker(g)) && asked !== g.id) askRoom(g);
      return picture(t("Setting up the race…"));
    }
    const me = ctx.mine.find(i => !g.players[i].out);
    if (me === undefined || g.a === "demo") return picture(t("{n} {n|driver is|drivers are} racing.", { n: g.players.filter(p => !p.out).length }));
    const url = `${PAGE}?a=${encodeURIComponent(g.a)}&room=${g.room}&name=${encodeURIComponent(g.players[me].name)}&seed=${g.seed}${g.race?.car ? `&car=${g.race.car}` : ""}`;
    if (shown === url) return;
    root.replaceChildren();
    frame = el("iframe", "hw-frame");
    frame.allow = "fullscreen; gamepad; autoplay";
    frame.src = shown = url;
    root.append(frame);
  },
};

// ---- Controller (src/pad) -------------------------------------------------------------------------

// The build reads the controller itself. These are the buttons it starts with (PadBindings.cs there), which its
// CONTROLLER screen can change.
view.pad = {
  own: () => frame,
  when: () => !!frame,
  controls: [
    { on: "lstick", steer: true, name: say("Steer") },
    { on: ["r2", "a"], name: say("Accelerate") },
    { on: ["l2", "x"], name: say("Brake and reverse") },
    { on: "y", name: say("Back on the road") },
    { on: "r3", name: say("Change camera") },
    { on: "start", name: say("Pause") },
  ],
  note: say("The game's own menus have a screen where you can change its buttons."),
};
