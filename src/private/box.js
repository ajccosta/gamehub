// The box a private game shows on the home screen, in the lobby and on the stage: its password, or that
// it's ready on this device (device.js).
import { el } from "../utils.js";
import { t, tr } from "../i18n.js";
import { device, forget, unlock, watch, works } from "./device.js";

const shown = new WeakMap();   // box -> {game, changed}
let ids = 0;

// Shows `game`'s box in `box`, or hides it (null), and keeps it current while it's in the page.
// `changed` is called each time it's drawn.
export function lockBox(box, game, changed = () => {}) {
  const first = !shown.has(box);
  shown.set(box, { game, changed });
  draw(box);
  if (first) watch(() => box.isConnected && (draw(box), true));
}

function draw(box) {
  const { game, changed } = shown.get(box);
  box.hidden = !game;
  if (!game) return;
  const { mine, busy, said } = device(game), typed = box.dataset.game === game.id ? box.querySelector("input")?.value ?? "" : "";
  box.dataset.game = game.id;
  const button = (text, cls, run) => {
    const b = el("button", cls, text);
    b.type = "button"; b.disabled = !!busy; b.onclick = run;
    return b;
  };
  const note = text => {
    const p = el("p", said && !busy ? "error" : "note", busy || said ? tr(busy || said) : text);
    p.setAttribute("role", "status");
    return p;
  };
  if (!works()) box.replaceChildren(el("p", "error", t("This browser can't open private games. Try a normal window, not a private one, or a newer browser.")));
  else if (mine === undefined) box.replaceChildren();
  else if (mine) box.replaceChildren(note(t("{game} is ready on this device.", { game: game.name })), button(t("Forget on this device"), "ghost small", () => forget(game)));
  else {
    const form = el("form", "field"), label = el("label", null, t("Password")), input = el("input"), row = el("div", "row"), submit = button(t("Open"), "", null);
    input.id = label.htmlFor = "password-" + ++ids;
    Object.assign(input, { value: typed, autocomplete: "off", autocapitalize: "none", spellcheck: false, disabled: !!busy });
    submit.type = "submit";
    form.onsubmit = e => { e.preventDefault(); unlock(game, input.value); };
    row.append(input, submit); form.append(label, row);
    box.replaceChildren(form, note(t("The game is downloaded to this device once the password is right.")));
  }
  changed();
}
