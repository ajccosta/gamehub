// The phone in a player's hand. It reads its sensors, follows the hand with them (hand.js) and runs the
// game along (shared.js), so it sees for itself when the ball gets to the paddle and sends that at once. Some
// thirty times a second it also sends where the paddle is, for the table to draw.
import { net, faultOf, spinName, swung, tossing, served, swingOf, stepTo, flight, flightKey, meets, lean, place, reach, helpOf, FOLLOW, ServeSwing, dirOf, holding, thrown, waiting as unready } from "./rules.js";
import { Clock, rounded } from "./sensors.js";
import { Follow } from "./hand.js";
import { pickSource } from "./source.js";
import { Camera } from "./camera.js";
import { SOUNDS } from "./sounds.js";
import { buzz } from "./buzz.js";
import { minute, newId, KINDS } from "./record.js";
import { makeRecorder, handOver, keep, cutLine } from "./recorder.js";
import { paddle as picture } from "./art.js";
import { Timeline } from "../../shared.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t, tr } = scope("tabletennis");
const LINK_MS = 2000;       // the connection is noted this often, for the recordings
const SEND_MS = 15, KEEP_MS = 60000, HOLD_MS = 600, OLD_MS = 100, MAX_FRAME = 50;
const STATE_MS = 10000;   // how often the state of the following goes into the readings
const LOOK_MS = 900;       // a made-up player holds the ball this long before serving
const EARLY_V = 1.5, THROWN = 250;       // a swing this fast (m/s) with the ball still going up is too early, once the throw itself is over (ms)
const LEAVE_MS = 60000;   // the camera stays on this long after a match, in case another follows
const GONE_MS = 60000;    // a whole game is recorded on for this long without the match on the screen
const BACK_MS = 120000;   // a page loaded again this soon goes on recording the match it was recording
const SAY_MS = 1000;      // how often the big screen hears of a phone that isn't a paddle yet and has something for it
const KNOWN = { p: [0, 0, 0], v: [0, 0, 0], n: [1, 0, 0], u: [0, 0, 1] };      // the hand, while nothing is heard of it
const EASY = .05;         // m above the resting paddle a serve made for the player is hit at
const UNTHROWN = 2.5;     // m/s: a swing this fast with the ball still in the hand is a serve without its throw
const CARRY_MS = 120;     // a swing that was fastest this long before it met the ball still counts as that fast

// Kept from one game to the next, so a phone is allowed and faced to the screen once.
const hand = { id: newId(), source: null, on: false, follow: new Follow(), clock: new Clock(), camera: new Camera(), log: [], events: [], heard: null, rec: null, kept: null, going: [], early: "", left: null, looked: false, quiet: () => true, stated: -Infinity };
// hand.going: files on their way, also those whose box was closed. hand.early: the kind to record as soon as this phone is the paddle.
// hand.left: what an earlier page left behind, until there is room to show it.
const lookBack = () => keep.left().then(was => { hand.left = was || null; });
// There is something the big screen should wait for: being recorded, or not there yet.
const owing = () => [hand.rec, hand.kept].some(r => r && !(r.over && r.over.there)) || hand.going.some(o => o.going);
hand.camera.to(read);
// What happened, for a recording and a saved minute.
const jot = (k, more, t = performance.now()) => {
  hand.events = [...hand.events.filter(e => e.t > performance.now() - KEEP_MS), { t, k, ...more }];
  if (hand.rec) hand.rec.event(t, { k, ...more });
};
// The big screen is behind the phone, and the hand in the middle, now.
const faced = () => { const r = hand.follow.centre(performance.now()); if (r) { read(r); jot("centre"); } return !!r; };

const PROBLEMS = {
  secure: () => t("Browsers only give a page the phone's motion over https, and this page isn't."),
  denied: () => t("This page may not read the phone's motion. Allow it in the browser's settings for this site, then reload."),
  none: () => t("No motion sensors here: join with a phone."),
};
// The camera's line, for each of its states (camera.js).
const SIGHT = {
  checking: () => t("Camera: checking whether this phone can use it"),
  insecure: () => t("Camera not in use: this page isn't https"),
  missing: () => t("Camera not in use: this browser can't. Chrome on Android can"),
  unsupported: () => t("Camera not in use: this phone doesn't offer it. It needs Chrome and Google Play Services for AR"),
  ready: () => t("Camera not in use"),
  starting: () => t("Camera: starting"),
  refused: () => t("Camera not in use: it wasn't allowed. Allow it in the browser's settings for this site"),
  failed: c => t("Camera not in use: it didn't start ({why})", { why: c.why }),
  on: c => c.lost ? t("Camera on, but it can't tell where it is: more light, or don't cover it") : t("Camera in use: {n} places a second", { n: c.rate }),
  ended: () => t("Camera not in use: the phone closed it"),
  off: () => t("Camera not in use: you turned it off"),
  motion: () => t("Camera not in use: with it on, this phone hid its motion"),
};

function keepReading(r) {
  hand.log.push(r);
  if (hand.rec) hand.rec.read(r, performance.now());
  if (hand.log.length % 500 === 0) hand.log = hand.log.filter(o => o[1] > r[1] - KEEP_MS);
}
// How the following stands: a recording that begins midway replays from the first of these.
function keepState() { hand.stated = performance.now(); keepReading(hand.follow.state(hand.stated)); }
// All that moves the paddle comes through here, as the file will have it.
function read(raw) {
  const r = rounded(hand.clock.put(raw, performance.now()));
  keepReading(r);
  const { at, lifted, made } = hand.follow.take(r);
  if (made) keepReading(rounded(made));
  if (performance.now() - hand.stated > STATE_MS) keepState();
  if (at && hand.heard) hand.heard(at, lifted);
}
export function makePaddle(stage, seat) {
  const name = new URLSearchParams(location.search).get("sensors");
  hand.source ||= pickSource(name);
  const source = hand.source, camera = hand.camera, line = new Timeline(net);
  let G, ctx, raf = 0, last = 0, sent = 0, linked = 0, found = 0, asked = 0, told = "", heardAt = 0, drawn = 0, felt = 0;
  let path = [], key = "", met = "", planned = "", places = [], serving = new ServeSwing(), since = 0, early = 0, forThem = 0, leant = [0, 0];      // the ball now coming, and where the paddle was of late

  const root = el("div", "tt tt-paddle"), top = el("div", "tt-top"), again = el("button", "ghost small"), eye = el("button", "ghost small");
  const score = el("div", "tt-score"), what = el("div", "tt-what"), face = el("div", "tt-face"), help = el("p", "tt-help"), go = el("button", "tt-go"), bare = el("button", "ghost small"), rate = el("div", "tt-rate"), sight = el("div", "tt-sight"), serve = el("div", "tt-serve"), up = el("button"), easy = el("button", "ghost"), firsts = el("div", "tt-firsts");
  face.innerHTML = `<svg viewBox="-12 -11 24 32" aria-hidden="true">${picture()}</svg>`;
  again.textContent = t("Hold to put the paddle back in the middle");
  bare.textContent = t("Without the camera");
  top.append(again, eye);
  up.textContent = t("Throw the ball up"); easy.textContent = t("Serve for me");
  serve.append(up, easy);
  root.append(top, score, what, face, help, serve, go, bare, firsts, sight, rate);
  stage.append(root);
  sound.ready();

  // Steps: allow -> face -> play.
  const TELL = {
    serve: () => t("Your serve: lift the phone sharply to throw the ball up, or use the button. Swing as it comes down to the ring."),
    play: () => t("Take the paddle to the ring and swing through the ball."),
  };
  let step = "", problem = "", waiting = false;
  function show(next) {
    if (next !== step) jot("step", { step: next });
    step = next;
    root.dataset.step = next;
    go.hidden = next === "play"; serve.hidden = next !== "play"; top.hidden = next !== "play"; firsts.hidden = next !== "face";
    go.disabled = bare.disabled = waiting;
    bare.hidden = next !== "allow" || !camera.can;
    eye.hidden = !camera.can; eye.textContent = camera.on ? t("Without the camera") : t("Use the camera");
    help.textContent = problem ? PROBLEMS[problem]() : next === "allow" ? (camera.can ? t("Your phone is the paddle. It feels its own motion, and its camera tells it where in the room it is. The game only gets the place, never a picture.") : t("Your phone is the paddle. It needs to feel its own motion."))
      : next === "face" ? t("Hold the phone firmly and upright in front of your chest, elbow bent, with its back to the big screen. Keep it still and tap.")
      : TELL.play();
    go.textContent = next === "allow" ? t("Use this phone as the paddle") : t("The screen is behind the phone");
  }
  // From a tap. The hand has to be put in the middle again (hand.js).
  const watch = () => camera.start();
  async function allow(seeing) {
    waiting = true; show("allow");
    // Both ask in the same breath: a tap may not count for long.
    const saw = seeing && watch();
    problem = await source.start(saw);
    // Better motion alone than a camera that keeps the motion away.
    if (await saw && problem) { camera.stop("motion"); problem = await source.start(); }
    waiting = false; hand.on = !problem;
    if (hand.on) { source.to(read); if (source.load) pickFile(); }
    show(problem ? "allow" : hand.follow.facing.f ? "play" : "face");
  }
  bare.addEventListener("click", () => allow(false));
  eye.addEventListener("click", async () => { if (camera.on) camera.stop(); else show(await watch() ? "face" : "play"); });
  go.addEventListener("click", () => {
    if (step === "allow") allow(camera.can);
    else if (faced()) { buzz("centre"); show("play"); }
    else help.textContent = t("Hold it upright, not flat, and tap again.");
  });
  function pickFile() {
    const input = el("input"); input.type = "file"; input.accept = ".json,.txt,application/json,text/plain";
    input.addEventListener("change", async () => { try { source.load(JSON.parse(await input.files[0].text())); } catch { help.textContent = t("That file isn't a recording."); } });
    help.after(input);
  }
  let held = 0;
  const free = () => { clearTimeout(held); again.classList.remove("on"); };
  again.addEventListener("pointerdown", () => { again.classList.add("on"); held = setTimeout(() => { free(); if (faced()) buzz("centre"); }, HOLD_MS); });
  for (const k of ["pointerup", "pointercancel", "pointerleave"]) again.addEventListener(k, free);
  again.addEventListener("contextmenu", e => e.preventDefault());
  // A file in a box of its own while they choose what to do with it. It outlives this match, like a recording;
  // closed, it still goes on its way. says: what it is; away(): there is no other copy, so it can be thrown away.
  const letGo = () => { if (hand.kept) hand.kept.box.remove(); if (hand.kept && hand.kept.brief) lookBack(); hand.kept = null; };
  function hold(parts, { id, kind, says, spare, away = null }) {
    letGo();
    const box = el("div", "tt-kept"), shut = el("button", "ghost small", t("Close")), done = () => { letGo(); ctx.redraw(); };
    shut.addEventListener("click", done);
    // The big screen hears first that there is one: it takes nothing unannounced.
    hand.kept = { box }; send(ctx.now());
    const over = hand.kept.over = handOver(parts, { id, kind, give, spare });
    hand.going.push(over);
    box.append(el("p", "tt-help", says), over.root, shut);
    if (away) {
      const out = el("button", "ghost small", t("Throw it away"));
      let sure = false;
      out.addEventListener("click", () => { if (!sure) { sure = true; out.textContent = t("Tap again to throw it away"); return; } over.drop(); away(); done(); });
      box.append(out);
      hand.kept.brief = true;
    }
    top.after(box);
  }
  // What came before the tap.
  const lastMinute = () => hold([JSON.stringify(minute(hand.log, hand.follow.facing.f, G.tally[seat], story()))], { id: hand.id, kind: "minute", says: t("The last minute is ready.") });
  if (hand.kept) top.after(hand.kept.box);
  // What this phone was recording when its page went away. The match may still be on: then the rest is recorded too.
  function leftBehind(was) {
    hand.id = was.id;
    if (!was.over && KINDS[was.kind].early && Date.now() - was.at < BACK_MS && !G.done) { hand.early = was.kind; drawFirsts(); }
    // Done with it, there may be an older one.
    hold(was.parts, { id: was.id, kind: was.kind, says: was.over ? t("A recording from before is still here.") : cutLine("reload"), spare: was.drop, away: was.drop });
  }
  // Files wait while a ball may be on its way.
  hand.quiet = () => !G || G.done || G.robot[seat] || recorder.holds || !!hand.kept || unready(line.present);
  const give = (blob, what) => ctx.give ? ctx.give(blob, what, seat, () => hand.quiet()) : null;
  // A made-up phone swings from the keyboard or a tap on the picture.
  const poke = e => { if (source.swing && !source.auto && (e.type === "click" || e.key === " ")) { e.preventDefault(); if (line.present && holding(line.present, seat)) { source.serve(); return; } const to = target(); source.swing(to && to.ms, to && to.stroke); } };
  face.addEventListener("click", poke); addEventListener("keydown", poke);
  // A tap on the paddle throws the ball up too, for a hand whose lift isn't felt.
  const press = (by, after) => { if (step === "play" && G && throwUp({ ...(places[places.length - 1] || KNOWN), t: ctx.now() + FOLLOW }, by) && after) after(); };
  face.addEventListener("pointerdown", () => { if (!source.swing) press("paddle"); });
  // The sure ways, for whom that doesn't work out either: throw it from a button, or have it served.
  up.addEventListener("click", () => press("button"));
  easy.addEventListener("click", () => press("easy", () => { forThem = ctx.now(); }));
  const link = () => ctx.link ? ctx.link() : null;
  const about = () => ({ id: hand.id, link: link(), clock: { page: performance.now(), host: ctx.now() }, camera: { state: camera.state, why: camera.why, places: camera.rate, changes: camera.changes }, seat, settings: { target: G.target, help: G.help, rubber: G.rubber, level: G.robot[1 - seat] ? G.level[1 - seat] : null } });
  const story = () => ({
    made: new Date().toISOString(), phone: navigator.userAgent, ...about(),
    now: { t: performance.now(), step, holding: !!line.present && holding(line.present, seat), thrown: !!line.present && thrown(line.present, seat), score: G.score },
    events: hand.events,
  });
  const recorder = makeRecorder(hand, {
    about, began: keepState,
    how: () => G && { tally: G.tally[seat], score: G.score }, centre: () => faced() && hand.follow.facing.f, give, closed: () => ctx.redraw(),
  });
  root.append(recorder.root);
  const whole = [];
  // A button for each kind of recording, and before the phone is the paddle for those that can be asked for then.
  for (const [kind, { button, moves }] of Object.entries(KINDS)) {
    const b = el("button", "ghost small tt-kind", tr(button));
    b.addEventListener("click", () => moves ? recorder.open(kind) : lastMinute());
    if (moves && moves[0].now) whole.push(b);
    top.append(b);
  }
  const drawFirsts = () => firsts.replaceChildren(...Object.entries(KINDS).filter(([, k]) => k.early).map(([kind, { button }]) => {
    const on = hand.early === kind, b = el("button", "ghost small", tr(button));
    b.setAttribute("aria-pressed", on);
    b.addEventListener("click", () => { hand.early = on ? "" : kind; drawFirsts(); });
    return b;
  }));
  drawFirsts();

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
  const throwUp = (is, by) => {
    const ok = !!line.present && holding(line.present, seat) && tell(tossing(is, is.t));
    jot("asked", { by, ok }); if (ok) buzz("toss");
    return ok;
  };
  // The serve they asked for, hit as the ball comes down.
  function serveFor(now) {
    if (!forThem) return;
    const b = thrown(line.present, seat) && path.find(p => p.z < place(seat, KNOWN.p)[2] + EASY);
    if (b && now + FOLLOW >= b.t && tell(served(seat, b))) { jot("swing", { easy: true }); forThem = 0; }
    else if (!b && now - forThem > 1000) forThem = 0;
  }
  // The hand is at the ball now, the screen shows it FOLLOW later: the phone kicks at once, if the swing counts.
  function kick(at) {
    const e = net.advance(line.present, net.snap(at) + 2 * net.dt).ev.findLast(e => e.k === "hit" && e.seat === seat && Math.abs(e.at - at) <= 3 * net.dt);
    if (e) { buzz("hit", e.v); felt = e.at; }
  }

  const NOT_THROWN = () => t("Throw the ball up first");
  hand.heard = (h, lifted) => {
    if (!G || step !== "play" || G.robot[seat] || !line.present) return;
    const now = ctx.now(), wait = performance.now() - h.t, age = wait >= 0 && wait <= OLD_MS ? wait : 0;
    const was = places[places.length - 1], is = { ...h, t: Math.max(now - age + FOLLOW, was ? was.t + 1 : 0), at: null };
    look(line.present);
    is.at = place(seat, h.p);
    leant = lean(leant, met === key || thrown(line.present, seat) ? [] : path, seat, is, was ? is.t - was.t : 0, helpOf(G.help).lean);
    is.p = h.p.map((v, i) => i ? v + leant[i - 1] : v);
    is.at = place(seat, is.p);
    places = [...places.filter(o => o.t > is.t - 400), is];
    if (!was || is.t - was.t > 200) return;
    if (lifted) { jot("lift"); throwUp(is, "lift"); }
    else if (holding(line.present, seat) && swingOf(is.v) > UNTHROWN && told !== NOT_THROWN()) { told = NOT_THROWN(); jot("unthrown"); }
    const fastest = (at, v, of = v => v[0]) => places.filter(o => o.t > at - CARRY_MS).reduce((a, o) => of(o.v) > of(a) ? o.v : a, v);
    if (thrown(line.present, seat)) {
      const from = serving.see(path, seat, is, helpOf(G.help).high);
      if (swingOf(is.v) > EARLY_V && path.length && is.t < path[0].t && is.t > line.present.serveAt + THROWN) { if (is.t - early > 500) jot("early"); told = t("Too early: let the ball come down"); early = is.t; }
      const v = from && fastest(from.t, from.v, swingOf);
      if (from && tell(swung({ ...from, v }, from.t))) { jot("swing", { v: v.map(c => +c.toFixed(1)), at: from.at.map(c => +c.toFixed(2)) }); found = Math.round(age); kick(from.t); }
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
    ctx.live({ ...(is && { at: Math.round(is.t), p: two(is.p), v: two(is.v), n: two(is.n), u: two(is.u) }), id: hand.id, ...(owing() && { k: 1 }), r: hand.follow.reader.rate, f: found, h: net.pack(line.recent(seat, now)) }, seat);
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
    toss: () => "",
    hit: e => t("{cm} cm off centre · {v} m/s, {spin}", { cm: e.off, v: e.v, spin: spinName(e) }),
    whiff: e => Math.abs(e.right) > Math.abs(e.up) ? (e.right > 0 ? t("Missed: reach further right") : t("Missed: reach further left")) : e.up > 0 ? t("Missed: reach higher") : t("Missed: reach lower"),
    air: e => e.up > helpOf(G.help).high ? t("Too early: let the ball come down")
      : e.up < -helpOf(G.help).wide ? t("Too late: hit it before it drops")
      : Math.abs(e.right) > helpOf(G.help).wide ? (e.right > 0 ? t("Missed: reach further right") : t("Missed: reach further left")) : t("Missed: stand further back"),
    caught: (e, s) => Math.max(early, ...s.ev.filter(a => a.k === "air").map(a => a.at)) > e.at - 1500 ? told : t("Caught: throw it again"),
  };
  function news(s) {
    for (const e of s.ev) {
      if (e.at <= heardAt) continue;
      heardAt = e.at;
      const at = performance.now() - (ctx.now() - e.at);
      jot(e.k, e, at);
      if (e.seat === seat && SAID[e.k]) { told = SAID[e.k](e, s); if (e.k === "hit") { if (e.at > felt + net.dt) buzz("hit", e.v); sound.play(SOUNDS.hit, Math.min(1, e.v / 12)); } }
      if (e.k === "point") { const f = e.seat !== seat && faultOf(s, e); told = e.seat === seat ? t("Your point") : f ? tr(f.name) : t("Their point"); if (e.seat === seat) sound.play(SOUNDS.point); }
    }
  }
  // The match waits until this phone is a paddle, also for one whose page was loaded anew, and while the
  // player is shown a move.
  function attend() {
    const want = step === "play" && !recorder.holds && !hand.kept, now = ctx.now();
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
      look(line.present); if (source.auto) plan(); serveFor(now); if (now - sent >= SEND_MS) send(now);
      if (now - linked >= LINK_MS) { linked = now; const l = link(); if (l) jot("link", l); }
    }
    else if (owing() && now - sent >= SAY_MS) send(now);
    if (hand.left && !hand.kept && !hand.rec) { const was = hand.left; hand.left = null; leftBehind(was); }
    if (hand.early && step === "play" && !recorder.shown && !hand.kept && !G.done) { recorder.open(hand.early); hand.early = ""; drawFirsts(); }
    news(s);
    serve.classList.toggle("on", holding(line.present, seat));
    // Nothing is left to record of a match that is over.
    for (const b of whole) b.hidden = !!G.done;
    recorder.frame(G.done);
    for (const o of hand.going) o.draw();
    hand.going = hand.going.filter(o => o.going || hand.kept && hand.kept.over === o);
    // One from before doesn't keep the match waiting once it is there.
    if (hand.kept && hand.kept.brief && hand.kept.over.there) { letGo(); ctx.redraw(); }
    if (hand.rec) hand.rec.frame(performance.now(), !s.dead && !s.robot[seat] && s.t > s.serveAt && !unready(s), s.ball, places.findLast(o => o.t <= now) || null);
    score.textContent = `${s.score[seat]} : ${s.score[1 - seat]}`;
    what.textContent = told;
    rate.textContent = hand.on ? t("{n} readings a second", { n: hand.follow.reader.rate }) : "";
    const seen = source.real ? SIGHT[camera.state](camera) : "";
    if (sight.textContent !== seen) sight.textContent = seen;
    raf = requestAnimationFrame(frame);
  }

  clearTimeout(hand.leaving); clearTimeout(hand.gone);
  if (!hand.looked) { hand.looked = true; lookBack(); }
  // The page may not get frames of its own while the camera is on.
  camera.onframe = () => { if (performance.now() - drawn > MAX_FRAME && G) { cancelAnimationFrame(raf); frame(); } };
  camera.onend = () => show(step === "face" && hand.follow.facing.f ? "play" : step);
  // Not for a made-up phone or a recording, which have no place in this room.
  if (source.real) camera.able().then(() => { if (!waiting) show(step); });
  show(!hand.on ? "allow" : hand.follow.facing.f ? "play" : "face");
  return {
    render(g, c) { ctx = c; if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); face.style.setProperty("--own", g.players[seat].color || "#888"); if (!raf) raf = requestAnimationFrame(frame); setTimeout(() => G && attend()); },   // a page out of sight draws no frames
    live(who, data, acts) { if (who !== seat && G && !G.robot[who]) for (const a of acts) line.add(net.hit(who, a), ctx.now()); },
    // The result would cover a recording that is not saved yet.
    busy: () => recorder.shown || !!hand.kept,
    close() { recorder.leave(); removeEventListener("keydown", poke); hand.heard = null; camera.onframe = camera.onend = null; hand.leaving = setTimeout(() => camera.stop(), LEAVE_MS); hand.gone = setTimeout(() => { const r = hand.rec; if (r && r.playing && r.move.now) r.stop(performance.now(), "left"); }, GONE_MS); G = null; root.remove(); },
  };
}
