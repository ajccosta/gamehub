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
// Share and Save for a recording, with its file made now.
export const offerRecording = (data, name, after) => offerFile(readyFile(new Blob([JSON.stringify(data)]), named(name, [data.id]), "json"), after);

// hand: where the recording is kept, as `rec`, so it outlives a match. about(): what the file says of the
// match; began(): it has just started; tally(): how it went. centre(): the hand is in the middle now, gives which way the screen is.
// closed(): the player is done with it.
export function makeRecorder(hand, { about, began, tally, centre, closed }) {
  const root = el("div", "tt-rec"), bar = el("div", "tt-top"), count = el("div", "tt-count"), name = el("h3"), say = el("p", "tt-help"), big = el("div", "tt-big"), note = el("div", "tt-rate");
  root.append(bar, count, name, say, big, note);
  let sure = false, was = performance.now(), safe = false, offer = null, open = !!hand.rec;

  const now = () => performance.now();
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
    { text: () => safe ? t("Back to the game") : sure ? t("Tap again to throw it away") : t("Throw it away"), on: r => r && r.stage === "done", do: () => { if (safe || sure) close(); else sure = true; } },
    { text: () => t("Not now"), on: r => !r, do: close },
  ].map(b => { const node = el("button", b.main ? "" : "ghost small"); node.addEventListener("click", () => { b.do(hand.rec); draw(); }); bar.append(node); return { ...b, node }; });

  function close() { hand.rec = null; open = sure = safe = false; closed(); }
  function cue(k) { sound.play(CUES[k]); buzz(k); }
  root.addEventListener("pointerdown", e => {
    if (e.target.closest("button") || !hand.rec || !hand.rec.tap(e.timeStamp)) return;
    cue("tap");
    // Seen on a film.
    root.classList.remove("flash"); void root.offsetWidth; root.classList.add("flash");
    draw();
  });

  const INTRO = () => t("About eight minutes: nine short moves, then you play. A sound marks the start and the end of each, so you don't have to look at the phone.");
  const HOLDS = () => t("The file holds what the phone's motion sensors say, what its camera made out if that is on (where the phone was, never a picture), what the game made of it all, which move is which, the ball, the paddle and the hits while you play, and the kind of phone and browser. No sound and no names. It stays on this phone until you share it.");
  function draw() {
    const r = hand.rec;
    root.hidden = !open;
    if (!open) return;
    for (const b of BUTTONS) { b.node.hidden = !b.on(r); write(b.node, b.text()); }
    const left = r && r.left(now()), done = r && r.stage === "done";
    // The file is made once, as soon as there is all of it. A paddle made anew has no match to tell of until it is drawn.
    if (done) r.tally ||= tally();
    if (done && r.tally && !offer) say.after(offer = offerRecording(r.file({ tally: r.tally }), "table-tennis", what => { safe ||= what !== "closed" && what !== "failed"; draw(); }));
    else if (!done && offer) { offer.remove(); offer = null; safe = sure = false; }
    root.dataset.stage = !r ? "intro" : r.playing ? "play" : r.stage;
    write(count, r && !done ? `${r.i + 1} / ${r.moves.length}` : "");
    write(name, !r ? t("Record how you move") : done ? t("That's all of it") : tr(r.move.name));
    write(say, !r ? INTRO() : done ? t("Send it with Share, or save it on this phone for later. If the big screen filmed you, its film goes with it: both names have {id}.", { id: hand.id }) : tr(r.move.say));
    write(big, !r || done ? "" : r.stage === "do" && r.move.taps ? "●".repeat(r.got) + "○".repeat(r.move.taps - r.got)
      : left === null ? "" : r.playing ? `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}` : String(Math.max(1, Math.ceil(left / 1000))));
    write(note, !r ? HOLDS() : done ? HOLDS() : "");
  }
  draw();
  return {
    root,
    open() { open = true; draw(); },
    get shown() { return open; },
    // While moves are being shown the match waits.
    get holds() { return open && !(hand.rec && hand.rec.playing); },
    frame(over) {
      if (!open) return;
      const r = hand.rec, at = now();
      if (r) {
        if (over && r.playing) { r.finish(at); cue("end"); }
        const k = r.step(at, was);
        if (k) cue(k);
        if (k === "start" && r.move.centre) { const f = centre(); if (f) r.centre(at, f); }
      }
      was = at;
      draw();
    },
  };
}
