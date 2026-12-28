// The box a private game shows on the home screen, in the lobby and on the stage: its password, or that
// it's ready on this device and what opens it there (device.js).
import { el } from "../utils.js";
import { t, tr } from "../i18n.js";
import { asController, calm, canPasskey, device, forget, unlock, usePasskey, watch, works } from "./device.js";
import { PAD, PLAY } from "./roles.js";

const shown = new WeakMap();   // box -> {game, changed, open, guest, become}
let ids = 0;

// Shows `game`'s box in `box`, or hides it (null), and keeps it current while it's in the page.
// `changed` is called each time it's drawn. With `open`, it has a button that calls that to open the game.
// `guest` tells whether somebody else's screen shows the game, so that this device may be only a controller,
// which needs no password; `become` tells the room which of its roles (roles.js) that is.
export function lockBox(box, game, { changed = () => {}, open = null, guest = () => false, become = () => {} } = {}) {
  const first = !shown.has(box);
  shown.set(box, { game, changed, open, guest, become });
  draw(box);
  if (first) watch(() => box.isConnected && (draw(box), true));
}

function draw(box) {
  const { game, changed, open, guest, become } = shown.get(box);
  box.hidden = !game;
  if (!game) return;
  const { mine, busy, said, fresh, stuck, controller } = device(game), pads = !!game?.controller && guest(), typed = box.dataset.game === game.id ? box.querySelector("input")?.value ?? "" : "";
  box.dataset.game = game.id;
  const button = (text, cls, run) => {
    const b = el("button", cls, text);
    b.type = "button"; b.disabled = !!busy; b.onclick = run;
    return b;
  };
  const note = text => {
    const p = el("p", said && !busy && !calm(said) ? "error" : "note", busy || said ? tr(busy || said) : text);
    p.setAttribute("role", "status");
    return p;
  };
  const choose = on => { become(on ? PAD : PLAY); asController(game, on); };
  const row = (...of) => { const r = el("div", "row"); r.append(...of); return r; };
  const password = () => {
    const form = el("form", "field"), label = el("label", null, t("Password")), input = el("input"), submit = button(t("Open"), stuck ? "ghost" : "", null);
    input.id = label.htmlFor = "password-" + ++ids;
    Object.assign(input, { value: typed, autocomplete: "off", autocapitalize: "none", spellcheck: false, disabled: !!busy });
    submit.type = "submit";
    form.onsubmit = e => { e.preventDefault(); unlock(game, input.value); };
    form.append(label, row(input, submit));
    return form;
  };
  if (pads && controller) {
    box.replaceChildren(note(t("This device is a controller. You look at the first player's screen.")));
    if (open) box.append(button(t("Open"), "", open));
    box.append(button(t("Play on this device instead"), "ghost small", () => choose(false)));
    return changed();
  }
  if (!works()) box.replaceChildren(el("p", "error", t("This browser can't open private games. Try a normal window, not a private one, or a newer browser.")));
  else if (mine === undefined) box.replaceChildren();
  else if (!mine) box.replaceChildren(password(), note(t("The game is downloaded to this device once the password is right.")));
  else {
    const { way, asked } = mine.kept, passkey = way === "passkey", small = (text, run) => button(text, "ghost small", run);
    const parts = [];
    if (fresh && asked) parts.push(note(""), button(t("Go on"), "", () => usePasskey(game, false)));
    else if (!passkey && !asked && canPasskey()) parts.push(
      note(t("Open {game} with a passkey from now on? It then asks for your fingerprint, face or device code. Without one, anyone using this browser can open it.", { game: game.name })),
      row(button(t("Use a passkey"), "", () => usePasskey(game, true)), button(t("No, thanks"), "ghost", () => usePasskey(game, false))));
    else {
      parts.push(note(passkey ? t("{game} is ready on this device. Your passkey opens it.", { game: game.name }) : t("{game} is ready on this device. Anyone using this browser can open it.", { game: game.name })));
      if (open) parts.push(button(passkey ? t("Open with your passkey") : t("Open"), "", open));
      if (stuck) parts.push(password());
      if (passkey) parts.push(small(t("Stop using the passkey"), () => usePasskey(game, false)));
      else if (canPasskey()) parts.push(small(t("Use a passkey"), () => usePasskey(game, true)));
    }
    if (!fresh) parts.push(small(t("Forget on this device"), () => forget(game)));
    box.replaceChildren(...parts);
  }
  if (pads) box.append(button(t("Use as a controller"), "ghost", () => choose(true)),
    el("p", "note", t("A controller needs no password and no file: you look at the first player's screen.")));
  changed();
}
