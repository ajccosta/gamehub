// The ways to steer a race on a phone, for the phone's page and Kart's. A new one is one more entry in KINDS: the
// picker, the page and the tests all read it.
import { el } from "../utils.js";
import { leanOf, past, runSteer } from "./steer.js";
import { RIM, WHEEL, makeRim, makeSpin, makeStick, makeWheel } from "./parts.js";
import { runTilt } from "./tilt.js";
import { tick } from "./buzz.js";

const msg = text => text;                // marks a text for translation; the page's own `t` shows it
const ROUND = 80;                        // degrees a thumb turns the wheel for all the way
const store = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, v) { try { localStorage.setItem(key, v); } catch {} } };

// One of a few, remembered on this phone.
const setting = (key, name, first, options) => ({ name, options, now: () => { const v = store.get(key); return Object.hasOwn(options, v) ? v : first; }, set: v => store.set(key, v) });
// How far the phone is turned for all the way.
export const FEEL = setting("gh-phone-tilt", msg("How much to turn the phone"), "normal", {
  much: { name: msg("A lot"), lock: 50 }, normal: { name: msg("Normal"), lock: 34 }, little: { name: msg("A little"), lock: 22 },
});

// name, picture: on the picker (24x24). here(): whether this phone can. help: said on the picker while it's the one.
// feeds: "stick" is a stick's own two ways as they are, "turn" only left and right, and exact from its very middle on.
// setting: what can be chosen about it.
// make({lean(x, y), busy(), t, failed(why)}) -> {box: what is drawn, letGo(), and where it has them:
//   keys: {name: box} with press(name, on), for press.js; run(on): it's the one in use now, or not; say(): its words again}
export const KINDS = {
  keys: {
    name: msg("Arrows"), picture: `<path d="M10 5v14L2 12zM14 5v14l8-7z"/>`, feeds: "stick",
    make({ lean }) {
      const { box, keys } = makeWheel(), wheel = runSteer(x => lean(x, 0));
      return { box, keys, press: (name, on) => wheel[on ? "press" : "release"](WHEEL[name]), letGo: wheel.letGo };
    },
  },
  stick: {
    name: msg("Stick"), picture: `<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5"/>`, feeds: "stick",
    make: ({ lean }) => makeStick(lean),
  },
  wheel: {
    name: msg("Wheel"), picture: RIM, feeds: "turn", help: msg("Put your thumb on the wheel and turn it. It goes back by itself."),
    make: ({ lean }) => makeSpin(deg => lean(leanOf(deg, ROUND, 2), 0), ROUND),
  },
  tilt: {
    name: msg("Tilt"), feeds: "turn", setting: FEEL, help: msg("Hold the phone sideways or upright and turn it like a wheel. Tap the wheel to say that straight is how you hold it now."),
    picture: `<g transform="rotate(20 12 12)"><rect x="2" y="7" width="20" height="10" rx="2"/></g><path d="M15 2q5 .5 7 5M9 22q-5-.5-7-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    here: () => !!(globalThis.isSecureContext && globalThis.DeviceOrientationEvent && globalThis.DeviceMotionEvent),
    make({ lean, busy, t, failed }) {
      const { box, turned } = makeRim(), says = el("span", "says"), lock = () => FEEL.options[FEEL.now()].lock;
      box.classList.add("cap", "tilts"); box.append(says);
      let is = "off";
      const say = () => { const now = is === "tap" ? t("Tap to allow") : t("Set straight"); if (says.textContent !== now) says.textContent = now; };
      const tilt = runTilt({ lock, busy, failed, turn: x => { turned(x * lock()); lean(x, 0); }, state(s) { is = s; box.classList.toggle("asks", s === "tap"); say(); } });
      // Straight is set as the finger lands: with another on the pedal there's no click. Only a click may ask, though.
      box.setAttribute("role", "button");
      box.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });
      box.addEventListener("pointerdown", () => { box.classList.add("held"); tilt.centre(); tick(true); });
      for (const type of ["pointerup", "pointercancel", "pointerleave"]) box.addEventListener(type, () => box.classList.remove("held"));
      box.addEventListener("click", tilt.ask);
      return { box, letGo: tilt.letGo, run: tilt.run, say };
    },
  },
};
const FIRST = "keys";
export const canUse = kind => Object.hasOwn(KINDS, kind) && (!KINDS[kind].here || KINDS[kind].here());

// Which one this phone's owner likes. A phone from before there were more says "stick" or "keys" too.
const KEY = "gh-phone-steer";
export const kindNow = () => { const kind = store.get(KEY); return canUse(kind) ? kind : FIRST; };
export const likeKind = kind => store.set(KEY, kind);

// What to say when tilting can't be (askMotion).
export const WHY = {
  denied: msg("This phone didn't allow its motion sensors, so here are the arrows. To change that, close this page, open it again and allow them."),
  none: msg("This phone gives no motion readings, so here are the arrows."),
  secure: msg("Motion sensors only work on a secure page (https), so here are the arrows."),
};

// The part to steer with, and the button that picks which. `how`: that button; `over`: where its list opens.
// lean(x, y) hears it, y down. `dead`: the dead middle the other side has for a stick, if any. busy(): a key is held.
// -> {box: always the same one, keys(): {name: box} for press.js, press(name, on), letGo(), use(on): it's needed now, or
// not, draw(): after a change of language}
export function makeSteering({ how, over, lean, t, dead = 0, busy = () => false }) {
  const box = el("div", "steering"), list = el("div", "kinds"), made = {};
  list.hidden = true; over.append(list);
  how.type = "button";
  let kind = null, on = false, why = "", drawn = "";
  const part = () => made[kind];
  const makeOne = k => {
    const feeds = KINDS[k].feeds === "turn" ? (x, y) => lean(past(x, dead), y) : lean;
    // One that has just been left has nothing more to say.
    const one = KINDS[k].make({ busy, t, lean: (x, y) => { if (kind === k) feeds(x, y); }, failed(w) { if (kind !== k) return; why = WHY[w] || WHY.none; likeKind(FIRST); pick(FIRST); open(true); } });
    one.box.classList.add("by-" + k);
    box.append(one.box);
    return one;
  };
  function pick(next) {
    if (next === kind) return;
    if (kind) { part().letGo(); part().run?.(false); part().box.hidden = true; }
    kind = next;
    made[kind] ||= makeOne(kind);
    part().box.hidden = false;
    part().run?.(on);
    draw();
  }
  const face = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${KINDS[k].picture}</svg>`;
  const button = (html, text, chosen, act) => {
    const b = el("button"), name = el("span");
    b.type = "button"; b.innerHTML = html; name.textContent = t(text); b.append(name);
    if (chosen !== null) b.setAttribute("aria-pressed", chosen);
    b.addEventListener("click", act);
    return b;
  };
  const line = (tag, text) => { const e = el(tag); e.textContent = t(text); return e; };
  function draw() {
    part().say?.();
    // Only what's new: a finger may be on one of the buttons.
    const now = [kind, list.hidden, why, KINDS[kind].setting?.now(), t("Done"), t(KINDS[kind].name)].join();
    if (now === drawn) return;
    drawn = now;
    how.innerHTML = face(kind);
    how.append(Object.assign(el("span"), { textContent: t(KINDS[kind].name) }));
    how.setAttribute("aria-label", t("Steer with: {name}", { name: t(KINDS[kind].name) }));
    how.setAttribute("aria-expanded", !list.hidden);
    if (list.hidden) return;
    const row = el("div", "row"), { setting, help } = KINDS[kind];
    row.append(...Object.keys(KINDS).filter(canUse).map(k => button(face(k), KINDS[k].name, k === kind, () => {
      why = ""; likeKind(k); pick(k);
      // What there's nothing more to say about is ready to play.
      open(!!KINDS[k].help);
    })));
    list.replaceChildren(...why ? [line("p", why)] : [], row, ...!why && help ? [line("p", help)] : []);
    if (setting) {
      const some = el("div", "row small");
      some.append(...Object.entries(setting.options).map(([v, o]) => button("", o.name, v === setting.now(), () => { setting.set(v); draw(); })));
      list.append(line("b", setting.name), some);
    }
    list.append(Object.assign(button("", msg("Done"), null, () => open(false)), { className: "done" }));
  }
  function open(yes) { list.hidden = !yes; if (!yes) why = ""; draw(); }
  how.addEventListener("click", () => { open(list.hidden); how.blur(); });
  // A tap beside it closes it, and may be the first of the race.
  over.addEventListener("pointerdown", e => { if (!list.hidden && !list.contains(e.target) && !how.contains(e.target)) open(false); }, true);
  pick(kindNow());
  return {
    box, draw, letGo: () => part().letGo(),
    press(name, down) { part().keys[name].classList.toggle("held", down); part().press(name, down); },
    keys: () => part().keys || {},
    use(yes) { if (yes === on) return; on = yes; if (!on) { open(false); part().letGo(); } part().run?.(on); },
  };
}
