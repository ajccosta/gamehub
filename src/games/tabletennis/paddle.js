// The phone in a player's hand. It reads its sensors, follows the hand with them (hand.js) and runs the
// game along (shared.js), so it sees for itself when the ball gets to the paddle and sends that at once. Some
// thirty times a second it also sends where the paddle is, for the table to draw.
import { net, swung, stepTo, flight, flightKey, meets, place, reach, FOLLOW, dirOf, waiting as unready } from "./rules.js";
import { Reader, Facing } from "./sensors.js";
import { Hand } from "./hand.js";
import { pickSource } from "./source.js";
import { SOUNDS } from "./sounds.js";
import { minute } from "./record.js";
import { makeRecorder, saveRecording } from "./recorder.js";
import { paddle as picture } from "./art.js";
import { Timeline } from "../../shared.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t } = scope("tabletennis");
const SEND_MS = 33, KEEP_MS = 60000, HOLD_MS = 600, OLD_MS = 100, MAX_FRAME = 50;
const CARRY_MS = 120;     // a swing that was fastest this long before it met the ball still counts as that fast

// Kept from one game to the next, so a phone is allowed and faced to the screen once.
const hand = { source: null, on: false, reader: new Reader(), facing: new Facing(), log: [], heard: null, rec: null };
hand.track = new Hand(hand.facing);
// The big screen is behind the phone, and the hand in the middle, now.
const faced = () => { const ok = hand.reader.now && hand.facing.set(hand.reader.now.R); if (ok) hand.track.zero(); return ok; };
const PROBLEMS = {
  secure: () => t("Browsers only give a page the phone's motion over https, and this page isn't."),
  denied: () => t("This page may not read the phone's motion. Allow it in the browser's settings for this site, then reload."),
  none: () => t("No motion sensors here: join with a phone."),
};

function read(r) {
  hand.log.push(r);
  if (hand.rec) hand.rec.read(r, performance.now());
  if (hand.log.length % 500 === 0) hand.log = hand.log.filter(o => o[1] > r[1] - KEEP_MS);
  const now = hand.reader.read(r);
  if (!now) return;
  const at = hand.track.feed(now);
  if (at && hand.heard) hand.heard(at);
}
export function makePaddle(stage, seat) {
  const name = new URLSearchParams(location.search).get("sensors");
  hand.source ||= pickSource(name);
  const source = hand.source, line = new Timeline(net);
  let G, ctx, raf = 0, last = 0, sent = 0, found = 0, asked = 0, told = "", heardAt = 0;
  let path = [], key = "", met = "", planned = "", places = [];      // the ball now coming, and where the paddle was of late

  const root = el("div", "tt tt-paddle"), top = el("div", "tt-top"), again = el("button", "ghost small"), keep = el("button", "ghost small"), guide = el("button", "ghost small");
  const score = el("div", "tt-score"), what = el("div", "tt-what"), face = el("div", "tt-face"), help = el("p", "tt-help"), go = el("button", "tt-go"), rate = el("div", "tt-rate");
  face.innerHTML = `<svg viewBox="-12 -11 24 32" aria-hidden="true">${picture()}</svg>`;
  again.textContent = t("Hold to put the paddle back in the middle"); keep.textContent = t("Save the last minute"); guide.textContent = t("Record how you move");
  top.append(again, keep, guide);
  root.append(top, score, what, face, help, go, rate);
  stage.append(root);
  sound.ready();

  // Steps: allow -> face -> play.
  let step = "", problem = "", waiting = false;
  function show(next) {
    step = next;
    root.dataset.step = next;
    go.hidden = next === "play"; top.hidden = next !== "play";
    go.disabled = waiting;
    help.textContent = problem ? PROBLEMS[problem]() : next === "allow" ? t("Your phone is the paddle. It needs to feel its own motion.")
      : next === "face" ? t("Hold the phone firmly and upright in front of your chest, elbow bent, with its back to the big screen. Keep it still and tap.")
      : t("Take the paddle to the ring and swing through the ball.");
    go.textContent = next === "allow" ? t("Use this phone as the paddle") : t("The screen is behind the phone");
  }
  go.addEventListener("click", async () => {
    if (step === "allow") {
      waiting = true; show("allow");
      problem = await source.start();
      waiting = false; hand.on = !problem;
      if (hand.on) { source.to(read); if (source.load) pickFile(); }
      show(problem ? "allow" : hand.facing.f ? "play" : "face");
    } else if (faced()) { buzz(30); show("play"); }
    else help.textContent = t("Hold it upright, not flat, and tap again.");
  });
  function pickFile() {
    const input = el("input"); input.type = "file"; input.accept = ".json,application/json";
    input.addEventListener("change", async () => { try { source.load(JSON.parse(await input.files[0].text())); } catch { help.textContent = t("That file isn't a recording."); } });
    help.after(input);
  }
  let held = 0;
  const free = () => { clearTimeout(held); again.classList.remove("on"); };
  again.addEventListener("pointerdown", () => { again.classList.add("on"); held = setTimeout(() => { free(); if (faced()) buzz(30); }, HOLD_MS); });
  for (const k of ["pointerup", "pointercancel", "pointerleave"]) again.addEventListener(k, free);
  again.addEventListener("contextmenu", e => e.preventDefault());
  keep.addEventListener("click", () => saveRecording(minute(hand.log, hand.facing.f, G.tally[seat]), "swings"));
  // A made-up phone swings from the keyboard or a tap on the picture.
  const poke = e => { if (source.swing && !source.auto && (e.type === "click" || e.key === " ")) { e.preventDefault(); const to = target(); source.swing(to && to.ms, to && to.stroke); } };
  face.addEventListener("click", poke); addEventListener("keydown", poke);
  const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch {} };
  const recorder = makeRecorder(hand, {
    about: () => ({ seat, settings: { target: G.target, help: G.help, rubber: G.rubber, level: G.robot[1 - seat] ? G.level[1 - seat] : null } }),
    tally: () => G.tally[seat], centre: () => faced() && hand.facing.f, buzz, closed: () => ctx.redraw(),
  });
  root.append(recorder.root);
  guide.addEventListener("click", () => recorder.open());

  // The ball coming to this side, worked out once for each time it is hit.
  function look(s) { const k = flightKey(s); if (k !== key) { key = k; path = flight(s, seat); } }

  // Where the hand is now, on the host's clock and so in the game. A phone whose events carry another clock
  // counts as just now.
  hand.heard = h => {
    if (!G || step !== "play" || G.robot[seat] || !line.present) return;
    const now = ctx.now(), wait = performance.now() - h.t, age = wait >= 0 && wait <= OLD_MS ? wait : 0;
    const was = places[places.length - 1], is = { ...h, t: Math.max(now - age + FOLLOW, was ? was.t + 1 : 0), at: null };
    is.at = place(seat, h.p);
    places = [...places.filter(o => o.t > is.t - 400), is];
    if (!was || is.t - was.t > 200) return;
    look(line.present);
    if (met === key) return;
    const at = meets(path, seat, { t: was.t, p: was.at }, { t: is.t, p: is.at });
    if (at === null) return;
    const k = Math.max(0, Math.min(1, (at - was.t) / (is.t - was.t))), mix = n => was[n].map((v, i) => v + (is[n][i] - v) * k);
    const fast = places.filter(o => o.t > at - CARRY_MS).reduce((a, o) => o.v[0] > a[0] ? o.v : a, mix("v"));
    const hit = line.hit(seat, swung({ p: mix("p"), v: fast, n: mix("n") }, at), now);
    if (!hit) return;
    met = key; found = Math.round(age);
    const { seat: _, ...a } = hit;
    ctx.act({ t: "hit", ...a }, seat);
    send(now);
  };
  function send(now) {
    const two = v => v.map(c => +c.toFixed(2)), is = places[places.length - 1];
    sent = now;
    ctx.live({ ...(is && { at: Math.round(is.t), p: two(is.p), v: two(is.v), n: two(is.n), u: two(is.u) }), r: hand.reader.rate, f: found, h: net.pack(line.recent(seat, now)) }, seat);
  }

  // How a made-up hand gets to the ball that is coming: { ms: until it should be there, stroke }.
  const AHEAD = .08;          // a drive is fastest this far (m) in front of the middle
  function target() {
    const s = line.present, deep = place(seat, [AHEAD, 0, 0])[0], d = dirOf(seat), to = path.find(p => (p.x - deep) * d <= 0);
    if (!to || met === key) return null;
    const [, side, up] = reach(seat, to);
    return { ms: to.t - FOLLOW - s.t, stroke: { side, up } };
  }
  function plan() {
    const to = planned === key ? null : target();
    if (to && to.ms > 0 && source.swing(to.ms, to.stroke)) planned = key;
  }

  const SAID = {
    hit: e => t("{cm} cm off centre · {v} m/s", { cm: e.off, v: e.v }),
    whiff: e => Math.abs(e.right) > Math.abs(e.up) ? (e.right > 0 ? t("Missed: reach further right") : t("Missed: reach further left")) : e.up > 0 ? t("Missed: reach higher") : t("Missed: reach lower"),
  };
  function news(s) {
    for (const e of s.ev) {
      if (e.at <= heardAt) continue;
      heardAt = e.at;
      if (hand.rec) hand.rec.event(performance.now() - (ctx.now() - e.at), e);
      if (e.seat === seat && SAID[e.k]) { told = SAID[e.k](e); if (e.k === "hit") { buzz(25); sound.play(SOUNDS.hit, Math.min(1, e.v / 12)); } }
      if (e.k === "point") { told = e.seat === seat ? t("Your point") : t("Their point"); if (e.seat === seat) sound.play(SOUNDS.point); }
    }
  }
  function frame() {
    raf = 0;
    if (!root.isConnected || !G) return;
    const now = ctx.now(), to = net.snap(now);
    line.open(Math.max(last, to - MAX_FRAME), now);
    last = to;
    stepTo(line.present, to);
    const s = line.show(now, 0);
    if (step === "play") {
      // The match waits while the player is shown a move.
      if (!G.done && G.ready[seat] === recorder.holds && now - asked > 1000) { asked = now; ctx.act({ t: recorder.holds ? "wait" : "ready" }, seat); }
      look(line.present); if (source.auto) plan(); if (now - sent >= SEND_MS) send(now);
    }
    news(s);
    recorder.frame(G.done);
    if (hand.rec) hand.rec.frame(performance.now(), !s.dead && !s.robot[seat] && s.t > s.serveAt && !unready(s), s.ball, places.findLast(o => o.t <= now) || null);
    score.textContent = `${s.score[seat]} : ${s.score[1 - seat]}`;
    what.textContent = told;
    rate.textContent = hand.on ? t("{n} readings a second", { n: hand.reader.rate }) : "";
    raf = requestAnimationFrame(frame);
  }

  show(!hand.on ? "allow" : hand.facing.f ? "play" : "face");
  return {
    render(g, c) { ctx = c; if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); face.style.setProperty("--own", g.players[seat].color || "#888"); if (!raf) raf = requestAnimationFrame(frame); },
    live(who, data, acts) { if (who !== seat && G && !G.robot[who]) for (const a of acts) line.add(net.hit(who, a), ctx.now()); },
    // The result would cover a recording that is not saved yet.
    busy: () => recorder.shown,
    close() { removeEventListener("keydown", poke); hand.heard = null; G = null; root.remove(); },
  };
}
