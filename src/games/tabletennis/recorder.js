// The guided recording (record.js) as the phone shows it, over the paddle's own screen. While the match is
// played only a strip is left at the top.
import { Recording } from "./record.js";
import { CUES } from "./sounds.js";
import { buzz } from "./buzz.js";
import { offerFile, readyFile } from "../../save.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t, tr } = scope("tabletennis");
const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const stamp = () => new Date().toISOString().slice(0, 19).replace(/:/g, "-");
// A file's name: what it is, the letters that go with the phone (or phones) it is about, and when.
export const named = (what, ids) => [what, ...ids, stamp()].join("-");
// A recording, done: Share and Save for it, and on its way to the big screen at once if `give` finds one (ctx.give).
// `state()` is where that stands, `line` says it; safe: this phone's copy may go. after(): something came of it.
const THERE = {
  waiting: () => t("Waiting to send it to the big screen…"),
  sending: p => t("Sending it to the big screen: {n}%", { n: Math.floor(p.part * 100) }),
  there: () => t("The big screen has it."),
  refused: () => t("The big screen didn't take it. Share it from here."),
  damaged: () => t("It didn't get to the big screen whole. Share it from here, or send it again."),
  stopped: () => "",
};
export function handOver(data, { kind, name, give, after = () => {} }) {
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" }), root = el("div", "tt-hand"), line = el("p", "tt-help"), again = el("button", "ghost small", t("Send it again"));
  const send = () => give(blob, { kind, id: data.id });
  let parcel = send(), shared = false;
  again.addEventListener("click", () => { parcel = send(); draw(); });
  root.append(line, again, offerFile(readyFile(blob, named(name, [data.id]), "json"), what => { shared ||= what !== "closed" && what !== "failed"; after(); }));
  const state = () => parcel ? parcel.state : "";
  function draw() {
    write(line, parcel ? THERE[parcel.state](parcel) : "");
    line.hidden = !line.textContent;
    again.hidden = state() !== "refused" && state() !== "damaged";
  }
  draw();
  return { root, draw, drop() { if (parcel) parcel.drop(); }, get there() { return state() === "there"; }, get safe() { return shared || state() === "there"; }, get going() { return state() === "waiting" || state() === "sending"; } };
}

// hand: where the recording is kept, as `rec`, so it outlives a match. about(): what the file says of the
// match; began(): it has just started; tally(): how it went. centre(): the hand is in the middle now, gives which way the screen is.
// give(blob, about): send it to the big screen. closed(): the player is done with it.
export function makeRecorder(hand, { about, began, tally, centre, give, closed }) {
  const root = el("div", "tt-rec"), bar = el("div", "tt-top"), count = el("div", "tt-count"), name = el("h3"), say = el("p", "tt-help"), big = el("div", "tt-big"), note = el("div", "tt-rate");
  root.append(bar, count, name, say, big, note);
  let sure = false, was = performance.now(), open = !!hand.rec;

  const now = () => performance.now();
  // Done, it hangs on the recording: a paddle made anew shows the same one, still on its way.
  const over = () => hand.rec && hand.rec.over, safe = () => !!over() && over().safe;
  // Between two moves: a thumb on a swinging phone must not end anything.
  const between = r => r && (r.stage === "say" || r.stage === "do" && !!r.move.taps);
  // Each button once: what it says, when it is there, what it does.
  const BUTTONS = [
    { text: () => t("Start"), main: true, on: r => !r || r.stage === "say", do: r => {
      if (r) return r.go(now());
      hand.rec = new Recording(now(), { made: new Date().toISOString(), phone: navigator.userAgent, facing: hand.follow.facing.f, ...about() });
      began();
    } },
    { text: () => t("Finish playing"), on: r => r && r.playing, do: r => { r.finish(now()); cue("end"); } },
    { text: () => t("Do the last one again"), on: r => r && r.canRedo, do: r => r.redo(now()) },
    { text: () => t("Skip this one"), on: between, do: r => r.skip(now()) },
    { text: () => t("Stop here"), on: between, do: r => r.stop(now()) },
    { text: () => safe() ? t("Back to the game") : sure ? t("Tap again to throw it away") : t("Throw it away"), on: r => r && r.stage === "done", do: () => { if (safe() || sure) close(); else sure = true; } },
    { text: () => t("Not now"), on: r => !r, do: close },
  ].map(b => { const node = el("button", b.main ? "" : "ghost small"); node.addEventListener("click", () => { b.do(hand.rec); draw(); }); bar.append(node); return { ...b, node }; });

  function close() { if (over()) { over().drop(); over().root.remove(); } hand.rec = null; open = sure = false; closed(); }
  function cue(k) { sound.play(CUES[k]); buzz(k); }
  // Anywhere on the page: while they play, this is only a strip at the top.
  function tapped(e) {
    const what = open && hand.rec && !(e.target.closest && e.target.closest("button, a, input, select")) && hand.rec.tap(e.timeStamp);
    if (!what) return;
    cue(what);
    // Seen on a film.
    root.classList.remove("flash"); void root.offsetWidth; root.classList.add("flash");
    draw();
  }
  addEventListener("pointerdown", tapped);

  const INTRO = () => t("About eight minutes: nine short moves, then you play. A sound marks the start and the end of each, so you don't have to look at the phone. Done sooner? Tap the screen three times, quickly, and it goes on.");
  const HOLDS = () => t("The file holds what the phone's motion sensors say, what its camera made out if that is on (where the phone was, never a picture), what the game made of it all, which move is which, the ball, the paddle and the hits while you play, and the kind of phone and browser. No sound and no names. When you are done it goes to the big screen, and from there nowhere until someone shares it.");
  function draw() {
    const r = hand.rec;
    root.hidden = !open;
    if (!open) return;
    for (const b of BUTTONS) { b.node.hidden = !b.on(r); write(b.node, b.text()); }
    const left = r && r.left(now()), done = r && r.stage === "done";
    // The file is made once, as soon as there is all of it. A paddle made anew has no match to tell of until it is drawn.
    if (done) r.tally ||= tally();
    if (done && r.tally) r.over ||= handOver(r.file({ tally: r.tally }), { kind: "guided", name: "table-tennis", give, after: () => draw() });
    if (over()) { over().draw(); if (over().root.parentNode !== root) say.after(over().root); } else sure = false;
    root.dataset.stage = !r ? "intro" : r.playing ? "play" : r.stage;
    write(count, r && !done ? `${r.i + 1} / ${r.moves.length}` : "");
    write(name, !r ? t("Record how you move") : done ? t("That's all of it") : tr(r.move.name));
    write(say, !r ? INTRO() : done ? t("It goes to the big screen by itself, to be downloaded there with everything else. You can share or save it here too.") : tr(r.move.say));
    write(big, !r || done ? "" : r.stage === "do" && r.move.taps ? "●".repeat(r.got) + "○".repeat(r.move.taps - r.got)
      : left === null ? "" : r.playing ? `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}` : String(Math.max(1, Math.ceil(left / 1000))));
    write(note, !r || done ? HOLDS() : r.stage === "do" && r.move.taps ? "" : t("Three quick taps on the screen end it early."));
  }
  draw();
  return {
    root,
    leave() { removeEventListener("pointerdown", tapped); },
    open() { open = true; draw(); },
    get shown() { return open; },
    // While moves are being shown the match waits.
    get holds() { return open && !(hand.rec && hand.rec.playing); },
    frame(ended) {
      if (!open) return;
      const r = hand.rec, at = now();
      if (r) {
        if (ended && r.playing) { r.finish(at); cue("end"); }
        const k = r.step(at, was);
        if (k) cue(k);
        if (k === "start" && r.move.centre) { const f = centre(); if (f) r.centre(at, f); }
      }
      was = at;
      draw();
    },
  };
}
