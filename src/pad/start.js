// Game controllers: the browser tells of one when a button on it is first pressed, and only then is the rest
// brought (pad.js). Until then this is all there is. A phone can be one too: phones.js, brought by its button.
import { el } from "../utils.js";
import { msg, tr } from "../i18n.js";
import { notice } from "../ui.js";
import { setLoader } from "../controllers.js";
import { PHONE } from "./icon.js";

let going = null;
export function startPads(back) {
  const bring = () => { going ||= import("./pad.js").then(m => m.run(back), () => { going = null; }); };
  addEventListener("gamepadconnected", bring);
  const phones = () => import("./phones.js").then(m => { if (!going) m.onPhone(bring); return m; });
  setLoader(phones);
  for (const b of document.querySelectorAll("[data-phones]")) {
    const icon = el("span", "phones-icon");
    icon.innerHTML = PHONE;
    b.prepend(icon);
    b.addEventListener("click", () => phones().then(m => m.openPhones(), () => notice(tr(msg("Couldn't load what a phone needs. Check the internet connection and try again.")))));
  }
  // It had phones before it was reloaded.
  try { if (sessionStorage.getItem("gh-phones")) phones().then(m => m.resume(), () => {}); } catch {}
}
