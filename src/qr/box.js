// The boxes over the page that show a QR code or look for one.
import { el } from "../utils.js";
import { t, tr } from "../i18n.js";
import { qrSvg } from "./encode.js";
import { watchCodes } from "./camera.js";

// An open box with a title and a Close button: {box, say(line), close()}. `closed` runs once it's gone, however
// that happened (the button, Escape, a click beside the box, the app's back button). `stays` keeps it open
// at a click beside it, for a box with something half done in it.
export function openBox(title, closed, { stays = false } = {}) {
  const box = el("dialog", "qr-box"), note = el("p", "note"), close = el("button", "ghost", t("Close"));
  note.setAttribute("role", "status");
  close.addEventListener("click", () => box.close());
  box.append(el("h2", "", title), note, close);
  box.addEventListener("close", () => { box.remove(); closed(); });
  if (!stays) closeBeside(box);
  document.body.append(box);
  box.showModal();
  return { box, note, say: line => { note.textContent = tr(line); }, close: () => box.close() };
}
// Closes `box` at a click beside it. The press has to start there too: a drag out of the box is no click beside it.
function closeBeside(box) {
  const beside = e => {
    const r = box.getBoundingClientRect();
    return e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let pressed = false;
  box.addEventListener("pointerdown", e => { pressed = beside(e); });
  box.addEventListener("click", e => { if (pressed && beside(e)) box.close(); });
}
// A QR code of `text`, as an element.
export function qrPicture(text, cls = "") {
  const picture = el("div", "qr " + cls);
  picture.innerHTML = qrSvg(text);
  return picture;
}
// Where the camera's picture goes in a box, with a frame to aim with.
export function cameraView() {
  const view = el("div", "qr-camera"), video = el("video");
  video.muted = true;
  video.playsInline = true;
  view.append(video);
  view.hidden = true;
  return { view, video };
}

export function showCode({ title, text, hint }) {
  const b = openBox(title, () => {});
  b.box.insertBefore(qrPicture(text), b.note);
  b.say(hint);
}

// Looks for a code that `read` makes something of (anything but null), and resolves with that, or with null if
// the player closes it first. A code it makes nothing of only shows `wrong`.
export function scan({ title, hint, wrong, read }) {
  return new Promise(done => {
    let got = null;
    const { view, video } = cameraView();
    const b = openBox(title, () => { stop(); done(got); });
    b.box.insertBefore(view, b.note);
    b.say(hint);
    const stop = watchCodes(video, text => {
      got = read(text);
      if (got === null) { b.say(wrong); return false; }
      b.close();
      return true;
    }, { ready: () => { view.hidden = false; }, problem: b.say });
  });
}
