// The phone in a player's hand. It reads its sensors, follows the hand with them (hand.js) and runs the
// game along (shared.js), so it sees for itself when the ball gets to the paddle and sends that at once. Some
// thirty times a second it also sends where the paddle is, for the table to draw.
import { net, swung, tossing, stepTo, flight, flightKey, meets, place, reach, helpOf, FOLLOW, ServeSwing, dirOf, holding, thrown, waiting as unready } from "./rules.js";
import { Reader, Facing } from "./sensors.js";
import { Hand, Lift } from "./hand.js";
import { pickSource } from "./source.js";
import { Camera } from "./camera.js";
import { SOUNDS } from "./sounds.js";
import { buzz } from "./buzz.js";
import { minute } from "./record.js";
import { makeRecorder, saveRecording } from "./recorder.js";
import { paddle as picture } from "./art.js";
import { Timeline } from "../../shared.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t } = scope("tabletennis");
const SEND_MS = 33, KEEP_MS = 60000, HOLD_MS = 600, OLD_MS = 100, MAX_FRAME = 50;
const LOOK_MS = 900;       // a made-up player holds the ball this long before serving
const LEAVE_MS = 10000;   // the camera stays on this long after a match, in case another follows
const CARRY_MS = 120;     // a swing that was fastest this long before it met the ball still counts as that fast

// Kept from one game to the next, so a phone is allowed and faced to the screen once.
const hand = { source: null, on: false, reader: new Reader(), facing: new Facing(), log: [], heard: null, rec: null };
hand.track = new Hand(hand.facing); hand.lift = new Lift(); hand.camera = new Camera();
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
  if (r[0] === "p") { hand.track.look(r); return; }
  const now = hand.reader.read(r);
  if (!now) return;
  const at = hand.track.feed(now);
  if (!at) return;
  const lifted = hand.lift.feed(at);
  if (hand.heard) hand.heard(at, lifted);
}
export function makePaddle(stage, seat) {
  const name = new URLSearchParams(location.search).get("sensors");
  hand.source ||= pickSource(name);
  const source = hand.source, camera = hand.camera, line = new Timeline(net);
  let G, ctx, raf = 0, last = 0, sent = 0, found = 0, asked = 0, told = "", heardAt = 0, drawn = 0, felt = 0;
  let path = [], key = "", met = "", planned = "", places = [], serving = new ServeSwing(), since = 0, early = 0;      // the ball now coming, and where the paddle was of late

  const root = el("div", "tt tt-paddle"), top = el("div", "tt-top"), again = el("button", "ghost small"), keep = el("button", "ghost small"), guide = el("button", "ghost small"), eye = el("button", "ghost small");
  const score = el("div", "tt-score"), what = el("div", "tt-what"), face = el("div", "tt-face"), help = el("p", "tt-help"), go = el("button", "tt-go"), bare = el("button", "ghost small"), rate = el("div", "tt-rate");
  face.innerHTML = `<svg viewBox="-12 -11 24 32" aria-hidden="true">${picture()}</svg>`;
  again.textContent = t("Hold to put the paddle back in the middle"); keep.textContent = t("Save the last minute"); guide.textContent = t("Record how you move");
  bare.textContent = t("Without the camera");
  top.append(again, eye, keep, guide);
  root.append(top, score, what, face, help, go, bare, rate);
  stage.append(root);
  sound.ready();

  // Steps: allow -> face -> play.
  const TELL = {
    serve: () => t("Your serve: lift the phone sharply to throw the ball up, or tap the paddle. Hit it as it comes down."),
    play: () => t("Take the paddle to the ring and swing through the ball."),
  };
  let step = "", problem = "", waiting = false;
  function show(next) {
    step = next;
    root.dataset.step = next;
    go.hidden = next === "play"; top.hidden = next !== "play";
    go.disabled = bare.disabled = waiting;
    bare.hidden = next !== "allow" || !camera.can;
    eye.hidden = !camera.can; eye.textContent = camera.on ? t("Without the camera") : t("Use the camera");
    help.textContent = problem ? PROBLEMS[problem]() : next === "allow" ? (camera.can ? t("Your phone is the paddle. It feels its own motion, and its camera tells it where in the room it is. The game only gets the place, never a picture.") : t("Your phone is the paddle. It needs to feel its own motion."))
      : next === "face" ? t("Hold the phone firmly and upright in front of your chest, elbow bent, with its back to the big screen. Keep it still and tap.")
      : TELL.play();
    go.textContent = next === "allow" ? t("Use this phone as the paddle") : t("The screen is behind the phone");
  }
  // From a tap. The camera sees the room anew each time, so the hand has to be put in the middle again.
  async function watch() {
    hand.track.eye.lose();
    if (!await camera.start()) return false;
    camera.to(read); hand.facing.f = null;
    return true;
  }
  async function allow(seeing) {
    waiting = true; show("allow");
    // Both ask in the same breath: a tap may not count for long.
    const saw = seeing && watch();
    problem = await source.start(saw);
    // Better motion alone than a camera that keeps the motion away.
    if (await saw && problem) { camera.stop(); problem = await source.start(); }
    waiting = false; hand.on = !problem;
    if (hand.on) { source.to(read); if (source.load) pickFile(); }
    show(problem ? "allow" : hand.facing.f ? "play" : "face");
  }
  bare.addEventListener("click", () => allow(false));
  eye.addEventListener("click", async () => { if (camera.on) camera.stop(); else show(await watch() ? "face" : "play"); });
  go.addEventListener("click", () => {
    if (step === "allow") allow(camera.can);
    else if (faced()) { buzz("centre"); show("play"); }
    else help.textContent = t("Hold it upright, not flat, and tap again.");
  });
  function pickFile() {
    const input = el("input"); input.type = "file"; input.accept = ".json,application/json";
    input.addEventListener("change", async () => { try { source.load(JSON.parse(await input.files[0].text())); } catch { help.textContent = t("That file isn't a recording."); } });
    help.after(input);
  }
  let held = 0;
  const free = () => { clearTimeout(held); again.classList.remove("on"); };
  again.addEventListener("pointerdown", () => { again.classList.add("on"); held = setTimeout(() => { free(); if (faced()) buzz("centre"); }, HOLD_MS); });
  for (const k of ["pointerup", "pointercancel", "pointerleave"]) again.addEventListener(k, free);
  again.addEventListener("contextmenu", e => e.preventDefault());
  keep.addEventListener("click", () => saveRecording(minute(hand.log, hand.facing.f, G.tally[seat]), "swings"));
  // A made-up phone swings from the keyboard or a tap on the picture.
  const poke = e => { if (source.swing && !source.auto && (e.type === "click" || e.key === " ")) { e.preventDefault(); if (line.present && holding(line.present, seat)) { source.serve(); return; } const to = target(); source.swing(to && to.ms, to && to.stroke); } };
  face.addEventListener("click", poke); addEventListener("keydown", poke);
  // A tap on the paddle throws the ball up too, for a hand whose lift isn't felt.
  face.addEventListener("pointerdown", () => { if (!source.swing && places.length && step === "play") throwUp(places[places.length - 1]); });
  const recorder = makeRecorder(hand, {
    about: () => ({ seat, settings: { target: G.target, help: G.help, rubber: G.rubber, level: G.robot[1 - seat] ? G.level[1 - seat] : null } }),
    tally: () => G.tally[seat], centre: () => faced() && hand.facing.f, closed: () => ctx.redraw(),
  });
  root.append(recorder.root);
  guide.addEventListener("click", () => recorder.open());

  // The ball coming to this side, worked out once for each time it is hit.
  function look(s) { const k = flightKey(s); if (k !== key) { key = k; path = flight(s, seat); } }

  // Where the hand is now, on the host's clock and so in the game. A phone whose events carry another clock
  // counts as just now.
  function tell(action) {
    const now = ctx.now(), hit = line.hit(seat, action, now);
    if (!hit) return false;
    const { seat: _, ...a } = hit;
    ctx.act({ t: "hit", ...a }, seat);
    send(now);
    return true;
  }
  const throwUp = is => { if (line.present && holding(line.present, seat) && tell(tossing(is, is.t))) buzz("toss"); };
  // The hand is at the ball now, the screen shows it FOLLOW later: the phone kicks at once, if the swing counts.
  function kick(at) {
    const e = net.advance(line.present, net.snap(at) + 2 * net.dt).ev.findLast(e => e.k === "hit" && e.seat === seat && Math.abs(e.at - at) <= 3 * net.dt);
    if (e) { buzz("hit", e.v); felt = e.at; }
  }

  hand.heard = (h, lifted) => {
    if (!G || step !== "play" || G.robot[seat] || !line.present) return;
    const now = ctx.now(), wait = performance.now() - h.t, age = wait >= 0 && wait <= OLD_MS ? wait : 0;
    const was = places[places.length - 1], is = { ...h, t: Math.max(now - age + FOLLOW, was ? was.t + 1 : 0), at: null };
    is.at = place(seat, h.p);
    places = [...places.filter(o => o.t > is.t - 400), is];
    if (!was || is.t - was.t > 200) return;
    if (lifted) throwUp(is);
    look(line.present);
    const fastest = (at, v) => places.filter(o => o.t > at - CARRY_MS).reduce((a, o) => o.v[0] > a[0] ? o.v : a, v);
    if (thrown(line.present, seat)) {
      const from = serving.see(path, seat, is, helpOf(G.help).high);
      if (is.v[0] > 1.2 && path.length && is.t < path[0].t) { told = t("Too early: let the ball come down"); early = is.t; }
      if (from && tell(swung({ ...from, v: fastest(from.t, from.v) }, from.t))) { found = Math.round(age); kick(from.t); }
      return;
    }
    if (met === key) return;
    const at = meets(path, seat, { t: was.t, p: was.at }, { t: is.t, p: is.at });
    if (at === null) return;
    const k = Math.max(0, Math.min(1, (at - was.t) / (is.t - was.t))), mix = n => was[n].map((v, i) => v + (is[n][i] - v) * k);
    if (tell(swung({ p: mix("p"), v: fastest(at, mix("v")), n: mix("n") }, at))) { met = key; found = Math.round(age); kick(at); }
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
    if (!to || met === key || thrown(s, seat)) return null;
    const [, side, up] = reach(seat, to);
    return { ms: to.t - FOLLOW - s.t, stroke: { side, up } };
  }
  function plan() {
    if (!holding(line.present, seat)) since = line.present.t;
    else if (line.present.t - since > LOOK_MS) { source.serve(); return; }
    const to = planned === key ? null : target();
    if (to && to.ms > 0 && source.swing(to.ms, to.stroke)) planned = key;
  }

  const SAID = {
    hit: e => t("{cm} cm off centre · {v} m/s", { cm: e.off, v: e.v }),
    whiff: e => Math.abs(e.right) > Math.abs(e.up) ? (e.right > 0 ? t("Missed: reach further right") : t("Missed: reach further left")) : e.up > 0 ? t("Missed: reach higher") : t("Missed: reach lower"),
    air: e => e.up > helpOf(G.help).high ? t("Too early: let the ball come down")
      : e.up < -helpOf(G.help).reach ? t("Too late: hit it before it drops")
      : Math.abs(e.right) > helpOf(G.help).reach ? (e.right > 0 ? t("Missed: reach further right") : t("Missed: reach further left")) : t("Missed: stand further back"),
    caught: (e, s) => Math.max(early, ...s.ev.filter(a => a.k === "air").map(a => a.at)) > e.at - 1500 ? told : t("Caught: throw it again"),
  };
  function news(s) {
    for (const e of s.ev) {
      if (e.at <= heardAt) continue;
      heardAt = e.at;
      if (hand.rec) hand.rec.event(performance.now() - (ctx.now() - e.at), e);
      if (e.seat === seat && SAID[e.k]) { told = SAID[e.k](e, s); if (e.k === "hit") { if (e.at > felt + net.dt) buzz("hit", e.v); sound.play(SOUNDS.hit, Math.min(1, e.v / 12)); } }
      if (e.k === "point") { told = e.seat === seat ? t("Your point") : t("Their point"); if (e.seat === seat) sound.play(SOUNDS.point); }
    }
  }
  // The match waits until this phone is a paddle, also for one whose page was loaded anew, and while the
  // player is shown a move.
  function attend() {
    const want = step === "play" && !recorder.holds, now = ctx.now();
    if (G.done || G.robot[seat] || G.ready[seat] === want || now - asked < 1000) return;
    asked = now; ctx.act({ t: want ? "ready" : "wait" }, seat);
  }
  function frame() {
    raf = 0; drawn = performance.now();
    if (!root.isConnected || !G) return;
    const now = ctx.now(), to = net.snap(now);
    line.open(Math.max(last, to - MAX_FRAME), now);
    last = to;
    stepTo(line.present, to);
    const s = line.show(now, 0);
    attend();
    if (step === "play") {
      const say = TELL[holding(s, seat) || thrown(s, seat) ? "serve" : "play"]();
      if (help.textContent !== say) help.textContent = say;
      look(line.present); if (source.auto) plan(); if (now - sent >= SEND_MS) send(now);
    }
    news(s);
    recorder.frame(G.done);
    if (hand.rec) hand.rec.frame(performance.now(), !s.dead && !s.robot[seat] && s.t > s.serveAt && !unready(s), s.ball, places.findLast(o => o.t <= now) || null);
    score.textContent = `${s.score[seat]} : ${s.score[1 - seat]}`;
    what.textContent = told;
    rate.textContent = hand.on ? t("{n} readings a second", { n: hand.reader.rate }) + (!camera.on ? "" : ` · ${camera.lost ? t("the camera can't tell where it is: more light, or don't cover it") : t("{n} places a second", { n: camera.rate })}`) : "";
    raf = requestAnimationFrame(frame);
  }

  clearTimeout(hand.leaving);
  // The page may not get frames of its own while the camera is on.
  camera.onframe = () => { if (performance.now() - drawn > MAX_FRAME && G) { cancelAnimationFrame(raf); frame(); } };
  camera.onend = () => show(step === "face" && hand.facing.f ? "play" : step);
  // Not for a made-up phone or a recording, which have no place in this room.
  if (source.real) camera.able().then(() => { if (!waiting) show(step); });
  show(!hand.on ? "allow" : hand.facing.f ? "play" : "face");
  return {
    render(g, c) { ctx = c; if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); face.style.setProperty("--own", g.players[seat].color || "#888"); if (!raf) raf = requestAnimationFrame(frame); setTimeout(() => G && attend()); },   // a page out of sight draws no frames
    live(who, data, acts) { if (who !== seat && G && !G.robot[who]) for (const a of acts) line.add(net.hit(who, a), ctx.now()); },
    // The result would cover a recording that is not saved yet.
    busy: () => recorder.shown,
    close() { removeEventListener("keydown", poke); hand.heard = null; camera.onframe = camera.onend = null; hand.leaving = setTimeout(() => camera.stop(), LEAVE_MS); G = null; root.remove(); },
  };
}
