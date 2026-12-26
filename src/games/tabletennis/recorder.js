// A recording (record.js KINDS) as the phone shows it, over the paddle's own screen. While the match is
// played only a strip is left at the top.
import { Recording, KINDS } from "./record.js";
import { Keep } from "./keep.js";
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
// parts: the file, as pieces of text; kind: one of KINDS; id: its phone's letters. spare(): called once it is safe.
const THERE = {
  waiting: () => t("Waiting to send it to the big screen…"),
  sending: p => t("Sending it to the big screen: {n}%", { n: Math.floor(p.part * 100) }),
  there: () => t("The big screen has it."),
  refused: () => t("The big screen didn't take it. Share it from here."),
  damaged: () => t("It didn't get to the big screen whole. Share it from here, or send it again."),
  stopped: () => "",
};
export function handOver(parts, { id, kind, give, after = () => {}, spare = () => {} }) {
  const blob = new Blob(parts, { type: "application/json" }), root = el("div", "tt-hand"), line = el("p", "tt-help"), again = el("button", "ghost small", t("Send it again"));
  const send = () => give(blob, { kind, id });
  let parcel = send(), shared = false, spared = false;
  again.addEventListener("click", () => { parcel = send(); draw(); });
  root.append(line, again, offerFile(readyFile(blob, named(KINDS[kind].file, [id]), "json"), what => { shared ||= what !== "closed" && what !== "failed"; after(); }));
  const state = () => parcel ? parcel.state : "";
  function draw() {
    write(line, parcel ? THERE[parcel.state](parcel) : "");
    line.hidden = !line.textContent;
    again.hidden = state() !== "refused" && state() !== "damaged";
    if (!spared && (shared || state() === "there")) { spared = true; spare(); }
  }
  draw();
  return { root, draw, drop() { if (parcel) parcel.drop(); }, get there() { return state() === "there"; }, get safe() { return shared || state() === "there"; }, get going() { return state() === "waiting" || state() === "sending"; } };
}

export const keep = new Keep();
// Why a recording ended by itself.
const CUT = {
  long: () => t("It stopped by itself: it had become as long as a recording can be. Everything up to then is kept."),
  big: () => t("It stopped by itself: the file had become as big as it can be. Everything up to then is kept."),
  left: () => t("It stopped by itself: the match was gone from this phone. Everything up to then is kept."),
  reload: () => t("The page was closed or loaded again while it recorded. Everything up to a few seconds before is here."),
};
export const cutLine = cut => CUT[cut] ? CUT[cut]() : "";
const clockOf = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const SURE_MS = 4000;       // a button that asks to be tapped again forgets it after this long
const played = score => score[0] + score[1];

// hand: where the recording is kept, as `rec`, so it outlives a match. about(): what the file says of the
// match; began(): it has just started; how(): { tally, score } so far, or null while there is no match.
// centre(): the hand is in the middle now, gives which way the screen is.
// give(blob, about): send it to the big screen. closed(): the player is done with it.
export function makeRecorder(hand, { about, began, how, centre, give, closed }) {
  const root = el("div", "tt-rec"), bar = el("div", "tt-top"), count = el("div", "tt-count"), name = el("h3"), say = el("p", "tt-help"), big = el("div", "tt-big"), note = el("div", "tt-rate");
  root.append(bar, count, name, say, big, note);
  let sure = -Infinity, was = performance.now(), open = !!hand.rec, on = !!hand.rec && hand.rec.playing, ended = false;

  const now = () => performance.now();
  // Done, it hangs on the recording: a paddle made anew shows the same one, still on its way.
  const over = () => hand.rec && hand.rec.over, safe = () => !!over() && over().safe;
  // Between two moves: a thumb on a swinging phone must not end anything.
  const between = r => r && (r.stage === "say" || r.stage === "do" && !!r.move.taps);
  const isSure = () => now() - sure < SURE_MS;
  // It ended by itself in the middle of the match, which goes on: only a line says so until that is over.
  const early = r => !!r && r.stage === "done" && (r.cut === "long" || r.cut === "big") && !r.shown && !ended;
  function start(kind) {
    const rec = hand.rec = new Recording(now(), { made: new Date().toISOString(), phone: navigator.userAgent, facing: hand.follow.facing.f, ...about() }, kind);
    noted(rec);
    rec.drop = keep.follow(rec, () => rec.how);
    began();
    on = rec.playing;
    if (on) cue("start");
  }
  // How the match stands, all along: the recording may outlive it.
  function noted(r) {
    const h = how();
    if (h && r.stage !== "done" || h && !r.how) r.how = { tally: { ...h.tally }, score: [r.how ? r.how.score[0] : [...h.score], [...h.score]] };
  }
  // Each button once: what it says, when it is there, what it does.
  const BUTTONS = [
    { text: () => t("Start"), main: true, on: r => !r || r.stage === "say", do: r => {
      if (r) return r.go(now());
      start("guided");
    } },
    // What stops at once is asked twice: it would stop the match too.
    { text: r => !r || !r.playing || !r.move.stop ? t("Finish playing") : isSure() ? t("Tap again to stop recording") : tr(r.move.stop), on: r => r && r.playing, do: r => {
      if (r.move.stop && !isSure()) { sure = now(); return; }
      sure = -Infinity; r.finish(now()); on = false; cue("end");
    } },
    { text: () => t("Do the last one again"), on: r => r && r.canRedo, do: r => r.redo(now()) },
    { text: () => t("Skip this one"), on: between, do: r => r.skip(now()) },
    { text: () => t("Stop here"), on: between, do: r => r.stop(now()) },
    { text: () => safe() ? t("Back to the game") : isSure() ? t("Tap again to throw it away") : t("Throw it away"), on: r => r && r.stage === "done" && !early(r), do: () => { if (safe() || isSure()) close(); else sure = now(); } },
    { text: () => t("Not now"), on: r => !r, do: close },
  ].map(b => { const node = el("button", b.main ? "" : "ghost small"); node.addEventListener("click", () => { b.do(hand.rec); draw(); }); bar.append(node); return { ...b, node }; });

  function close() { if (over()) { over().drop(); over().root.remove(); } if (hand.rec) hand.rec.drop(); hand.rec = null; open = false; sure = -Infinity; closed(); }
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
    for (const b of BUTTONS) { b.node.hidden = !b.on(r); write(b.node, b.text(r)); }
    const left = r && r.left(now()), done = r && r.stage === "done", cut = early(r), going = r && r.playing && !!r.move.now;
    // The file is made once, as soon as there is all of it. A paddle made anew has no match to tell of until it is drawn.
    if (done && !cut) { r.shown = true; noted(r); }
    if (done && !cut && r.how) r.over ||= handOver(r.text(r.how), { id: r.about.id, kind: r.kind, give, after: () => draw(), spare: r.drop });
    if (over()) { over().draw(); if (over().root.parentNode !== root) say.after(over().root); }
    root.dataset.stage = !r ? "intro" : cut ? "cut" : going ? "game" : r.playing ? "play" : r.stage;
    write(count, going ? t("Recording") : r && !done ? `${r.i + 1} / ${r.moves.length}` : "");
    write(name, !r ? t("Record how you move") : done ? t("That's all of it") : tr(r.move.name));
    write(say, !r ? INTRO() : cut ? `${cutLine(r.cut)} ${t("It is sent when the match is over.")}` : done ? (r.cut ? `${cutLine(r.cut)} ` : "") + t("It goes to the big screen by itself, to be downloaded there with everything else. You can share or save it here too.") : tr(r.move.say));
    write(big, !r || done ? "" : r.stage === "do" && r.move.taps ? "●".repeat(r.got) + "○".repeat(r.move.taps - r.got)
      : going ? clockOf(now() - r.since) : left === null ? "" : r.playing ? clockOf(left) : String(Math.max(1, Math.ceil(left / 1000))));
    write(note, cut || going ? "" : !r || done ? HOLDS() : r.stage === "do" && r.move.taps ? "" : t("Three quick taps on the screen end it early."));
  }
  draw();
  return {
    root,
    leave() { removeEventListener("pointerdown", tapped); },
    // A kind that starts at once does; the others tell first what they are.
    open(kind) { open = true; if (KINDS[kind].moves[0].now) start(kind); draw(); },
    get shown() { return open; },
    // While moves are being shown the match waits.
    get holds() { return open && !(hand.rec && hand.rec.playing) && !early(hand.rec); },
    frame(matchOver) {
      ended = matchOver;
      if (!open) return;
      const r = hand.rec, at = now();
      if (r) {
        const h = how();
        // Another match began while this phone was away.
        if (h && r.how && r.moves[0].now && played(h.score) < played(r.how.score[1])) { r.stop(at, "left"); r.shown = true; }
        noted(r);
        if (ended && r.playing) r.finish(at, "match");
        const k = r.step(at, was) || (on && !r.playing ? "end" : "");
        on = r.playing;
        if (k) cue(k);
        if (k === "start" && r.move.centre) { const f = centre(); if (f) r.centre(at, f); }
      }
      was = at;
      draw();
    },
  };
}
