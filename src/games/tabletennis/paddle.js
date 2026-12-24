// The phone in a player's hand. It reads its sensors, finds the swings itself and sends each one the moment it's
// clear, with how the paddle is held some thirty times a second for the table to draw. It runs the game
// along (shared.js) only to tell its player what came of a swing.
import { net, swung, stepTo, FOLLOW, dirOf } from "./rules.js";
import { G as GRAVITY } from "./physics.js";
import { Reader, Facing, column } from "./sensors.js";
import { Swings } from "./swing.js";
import { pickSource } from "./source.js";
import { SOUNDS } from "./sounds.js";
import { paddle as picture } from "./art.js";
import { Timeline } from "../../shared.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import * as sound from "../../sound.js";

const { t } = scope("tabletennis");
const SEND_MS = 33, KEEP_MS = 60000, HOLD_MS = 600, OLD_MS = 100, MAX_FRAME = 50;

// Kept from one game to the next, so a phone is allowed and faced to the screen once.
const hand = { source: null, on: false, reader: new Reader(), facing: new Facing(), swings: null, log: [], heard: null };
hand.swings = new Swings(hand.facing);
const PROBLEMS = {
  secure: () => t("Browsers only give a page the phone's motion over https, and this page isn't."),
  denied: () => t("This page may not read the phone's motion. Allow it in the browser's settings for this site, then reload."),
  none: () => t("No motion sensors here: join with a phone."),
};

function read(r) {
  hand.log.push(r);
  if (hand.log.length % 500 === 0) hand.log = hand.log.filter(o => o[1] > r[1] - KEEP_MS);
  const now = hand.reader.read(r);
  if (!now) return;
  const swing = hand.swings.feed(now);
  if (swing && hand.heard) hand.heard(swing);
}
// The last minute, for tools/swings.mjs and `?sensors=file`.
function save(game) {
  const text = JSON.stringify({ v: 1, facing: hand.facing.f, tally: game, readings: hand.log.map(r => r.map(v => typeof v === "number" ? +v.toFixed(3) : v)) });
  const file = new File([text], `swings-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function makePaddle(stage, seat) {
  const name = new URLSearchParams(location.search).get("sensors");
  hand.source ||= pickSource(name);
  const source = hand.source, line = new Timeline(net);
  let G, ctx, raf = 0, last = 0, sent = 0, planned = 0, found = 0, asked = 0, told = "", heardAt = 0;

  const root = el("div", "tt tt-paddle"), top = el("div", "tt-top"), again = el("button", "ghost small"), keep = el("button", "ghost small");
  const score = el("div", "tt-score"), what = el("div", "tt-what"), face = el("div", "tt-face"), help = el("p", "tt-help"), go = el("button", "tt-go"), rate = el("div", "tt-rate");
  face.innerHTML = `<svg viewBox="-12 -11 24 32" aria-hidden="true">${picture()}</svg>`;
  again.textContent = t("Hold to face the screen again"); keep.textContent = t("Save the last minute");
  top.append(again, keep);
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
      : next === "face" ? t("Hold the phone firmly and upright, at arm's length, with its back to the big screen. Keep it still and tap.")
      : t("Swing when the ring closes on the ball.");
    go.textContent = next === "allow" ? t("Use this phone as the paddle") : t("The screen is behind the phone");
  }
  go.addEventListener("click", async () => {
    if (step === "allow") {
      waiting = true; show("allow");
      problem = await source.start();
      waiting = false; hand.on = !problem;
      if (hand.on) { source.to(read); if (source.load) pickFile(); }
      show(problem ? "allow" : hand.facing.f ? "play" : "face");
    } else if (hand.reader.now && hand.facing.set(hand.reader.now.R)) { buzz(30); show("play"); }
    else help.textContent = t("Hold it upright, not flat, and tap again.");
  });
  function pickFile() {
    const input = el("input"); input.type = "file"; input.accept = ".json,application/json";
    input.addEventListener("change", async () => { try { source.load(JSON.parse(await input.files[0].text())); } catch { help.textContent = t("That file isn't a recording."); } });
    help.after(input);
  }
  let held = 0;
  const free = () => { clearTimeout(held); again.classList.remove("on"); };
  again.addEventListener("pointerdown", () => { again.classList.add("on"); held = setTimeout(() => { free(); if (hand.reader.now && hand.facing.set(hand.reader.now.R)) buzz(30); }, HOLD_MS); });
  for (const k of ["pointerup", "pointercancel", "pointerleave"]) again.addEventListener(k, free);
  again.addEventListener("contextmenu", e => e.preventDefault());
  keep.addEventListener("click", () => save(G.tally[seat]));
  // A made-up phone swings from the keyboard or a tap on the picture.
  const poke = e => { if (source.swing && !source.auto && (e.type === "click" || e.key === " ")) { e.preventDefault(); source.swing(); } };
  face.addEventListener("click", poke); addEventListener("keydown", poke);
  const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch {} };

  // When a swing's `at` was, on the host's clock. A phone whose events carry another clock counts as just now.
  hand.heard = s => {
    if (!G || step !== "play" || G.robot[seat]) return;
    const here = performance.now(), wait = here - s.found, age = (wait >= 0 && wait <= OLD_MS ? wait : 0) + s.found - s.at;
    found = Math.round(age);
    const now = ctx.now(), at = Math.round(now - age), h = line.present && line.hit(seat, swung(s, at), now);
    if (!h) return;
    const { seat: _, ...a } = h;
    ctx.act(a, seat);
    send(now);
  };
  function send(now) {
    const R = hand.reader.now && hand.reader.now.R, two = v => +v.toFixed(2);
    sent = now;
    ctx.live({ ...(R && hand.facing.f && { n: hand.facing.see(column(R, 2).map(v => -v)).map(two), u: hand.facing.see(column(R, 1)).map(two) }), r: hand.reader.rate, f: found, h: net.pack(line.recent(seat, now)) }, seat);
  }

  // The player that plays by itself looks ahead for the top of the next bounce on its side.
  function plan(s) {
    if (s.dead || s.by === seat || s.t < planned) return;
    const a = JSON.parse(JSON.stringify(s));
    let top = false;
    for (let i = 0; i < 150 && !top; i++) {
      stepTo(a, a.t + 10);
      if (a.by === seat || a.dead) return;
      top = a.up === 1 && a.ball.x * dirOf(seat) < 0 && a.ball.vz < GRAVITY * .02;
    }
    const ms = a.t - FOLLOW - s.t;
    if (top && ms > 540 && source.swing(ms)) planned = a.t;
  }

  const SAID = {
    hit: e => { const ms = Math.abs(e.off); return ms < 40 ? t("On time · {v} m/s", { v: e.v }) : e.off > 0 ? t("{ms} ms late · {v} m/s", { ms, v: e.v }) : t("{ms} ms early · {v} m/s", { ms, v: e.v }); },
    whiff: () => t("Missed the ball"), idle: () => t("Swung with no ball there"),
  };
  function news(s) {
    for (const e of s.ev) {
      if (e.at <= heardAt) continue;
      heardAt = e.at;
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
      if (!G.ready[seat] && now - asked > 1000) { asked = now; ctx.act({ t: "ready" }, seat); }
      if (source.auto) plan(s); if (now - sent >= SEND_MS) send(now);
    }
    news(s);
    score.textContent = `${s.score[seat]} : ${s.score[1 - seat]}`;
    what.textContent = told;
    rate.textContent = hand.on ? t("{n} readings a second", { n: hand.reader.rate }) : "";
    raf = requestAnimationFrame(frame);
  }

  show(!hand.on ? "allow" : hand.facing.f ? "play" : "face");
  return {
    render(g, c) { ctx = c; if (!G) heardAt = g.t; G = g; line.rebase(g, ctx.now()); face.style.setProperty("--own", g.players[seat].color || "#888"); if (!raf) raf = requestAnimationFrame(frame); },
    live(who, data, acts) { if (who !== seat && G && !G.robot[who]) for (const a of acts) line.add(net.hit(who, a), ctx.now()); },
    close() { removeEventListener("keydown", poke); hand.heard = null; G = null; root.remove(); },
  };
}
