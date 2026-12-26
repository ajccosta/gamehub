// Follows the hand of table tennis through a recording from a phone (its "Share the last minute", or
// the guided "Record how you move", whose stretches are listed on their own, or "Record the whole game", which is
// told point by point), so its numbers can be tuned without
// a phone in hand. The file may end in .json or .txt, which is how it is shared, or
// be the big screen's .zip, whose recordings are gone through one by one:
//   node tools/swings.mjs swings.json [pull=.8 rest=400 firm=.6,1.5,1.5 …]      TUNE in src/games/tabletennis/hand.js
import { readFileSync } from "node:fs";
import { replay, TUNE } from "../src/games/tabletennis/hand.js";
import { isZip, readZip } from "../src/zip.js";
import { stretches, sightOf } from "../src/games/tabletennis/record.js";

const [file, ...pairs] = process.argv.slice(2);
if (!file) { console.error("node tools/swings.mjs <recording.json or .zip> [name=value …]\nnames: " + Object.entries(TUNE).map(([k, v]) => `${k}=${v}`).join(" ")); process.exit(1); }
const tune = Object.fromEntries(pairs.map(p => { const [k, v] = p.split("="); if (!(k in TUNE)) throw new Error(`no such number: ${k}`); return [k, v.includes(",") ? v.split(",").map(Number) : Number(v)]; }));
const bytes = readFileSync(file), text = b => JSON.parse(Buffer.from(b).toString("utf8"));
if (isZip(bytes)) {
  const all = (await readZip(bytes)).filter(f => f.name.endsWith(".json"));
  if (!all.length) console.log("no recordings in it");
  for (const f of all) { console.log(`\n===== ${f.name}`); tell(text(f.bytes)); }
} else tell(text(bytes));

function tell(data) {
  const { path, moves, rate, lifts, made, was } = replay(data, tune), t0 = data.readings[0][1];
  // How far motion alone would have strayed from where the camera saw the hand.
  if (data.readings.some(r => r[0] === "p")) {
    const seen = replay(data, tune).path, alone = replay(data, tune, { blind: true }).path;
    const off = seen.map((h, i) => Math.hypot(...h.p.map((v, k) => v - alone[i].p[k]))).sort((a, b) => a - b);
    console.log(`motion alone strays from the camera by ${off[off.length >> 1].toFixed(2)} m usually, ${off.at(-1).toFixed(2)} m at most`);
  }
  const row = v => v.map(c => c.toFixed(2).padStart(6)).join(" ");
  console.log(`${data.readings.length} readings over ${((data.readings.at(-1)[1] - t0) / 1000).toFixed(1)} s, ${rate} a second; ${moves.length} moves from rest to rest`);
  if (data.tally) console.log("in the game:", JSON.stringify(data.tally));
  if (data.settings) console.log("settings:", JSON.stringify(data.settings));
  const sec = t => ((t - t0) / 1000).toFixed(2).padStart(7);
  if (data.taps && data.taps.length) console.log("taps on the screen at", data.taps.map(t => sec(t).trim()).join(" "));
  if (data.play && data.play.rows.length) console.log(`in play: ${data.play.rows.length} frames,`, ["serve", "toss", "caught", "hit", "whiff", "point"].map(k => `${k} ${data.play.events.filter(e => e.k === k).length}`).join(", "));
  if (data.camera) console.log(`camera: ${data.camera.state}${data.camera.why ? ` (${data.camera.why})` : ""}, ${data.camera.places} places a second;`, data.camera.changes.map(c => `${sec(c.t).trim()} ${c.state}`).join(", "));
  const sight = sightOf(data.readings, made);
  if (sight) {
    const { frames, sure, guessed, none, gaps, used, back, moved, far, lag, off } = sight, cm = v => `${(v * 100).toFixed(1)} cm`;
    console.log(`camera frames: ${frames}, ${sight.rate} a second; sure ${sure}, guessed ${guessed}, no place ${none}`);
    console.log(`  without a sure place: ${gaps.length ? gaps.map(([t, ms]) => `${sec(t).trim()} for ${(ms / 1000).toFixed(1)} s`).join(", ") : "never for long"}`);
    if (lag) console.log(`  places eased towards ${used}${far ? ` (${far} of them beyond an arm's reach)` : ""}, taken at once ${back}, the room had jumped ${moved}; the hand was ${cm(off[0])} from them usually, ${cm(off[1])} for 9 in 10; taken to be ${Math.round(lag[0])} ms late at first, ${Math.round(lag[1])} at the end`);
    if (was.length && was.length === made.length) console.log(`  this run puts the hand within ${cm(Math.max(...was.map((r, i) => Math.hypot(...r.slice(7).map((v, k) => v - made[i][7 + k])))))} of where the phone had it`);
  }
  for (const [, t, state, why] of data.readings.filter(r => r[0] === "c")) console.log(`${sec(t)}  camera ${state}${why ? ` (${why})` : ""}`);
  if (data.cut) console.log(`it stopped before its end: ${data.cut}`);
  if (stretches(data).some(m => m.id === "game")) return points(data, { path, made, moves, sight, sec });
  if (data.now) console.log("as it was saved:", JSON.stringify(data.now));
  for (const { t, k, at, ...e } of data.events || []) console.log(`${sec(t)}  ${k} ${Object.keys(e).length ? JSON.stringify(e) : ""}`);
  if (lifts.length) console.log("lifts that would throw the ball up at", lifts.map(t => sec(t).trim()).join(" "));
  const parts = stretches(data), all = [...parts.map(p => ({ ...p, at: p.from })), ...moves.map(m => ({ ...m, at: m.from }))].sort((a, b) => a.at - b.at);
  console.log("   from      to   furthest (forward right up, m)   fastest (m/s)          still claimed at rest (m/s; 0 is right)");
  for (const m of all) console.log(m.id ? `${sec(m.from)} ${sec(m.to)}   == ${m.id}` : `${sec(m.from)} ${sec(m.to)}   ${row(m.far)}             ${row(m.fast)}   ${m.off.toFixed(2)}`);
}

// A whole game: a line for each point, up to where it was won.
function points({ seat, score, play: { events }, marks }, { path, made, moves, sight, sec }) {
  const { from, to } = marks.find(m => m.id === "game"), won = events.filter(e => e.k === "point"), so = [...(score ? score[0] : [0, 0])];
  const mine = events.filter(e => e.seat === seat), within = (list, a, b, at = e => e.t) => list.filter(e => at(e) >= a && at(e) < b);
  console.log(`the game from ${sec(from).trim()} to ${sec(to).trim()}: ${won.length} points${score ? `, ${score.map(s => `${s[seat]}:${s[1 - seat]}`).join(" to ")} (this phone's first)` : ""}`);
  console.log("  score     from    secs  won by  why          hits whiffs serves air caught   no place (s)  room jumped  furthest (m)  fastest (m/s)");
  const col = (v, n) => String(v).padStart(n);
  let a = from;
  for (const p of [...won, { t: to }]) {
    // What came after the last point is one only if something happened in it.
    if (!p.k && !within(mine, a, p.t + 1).length) break;
    const b = p.k ? p.t + 1 : to + 1, many = k => within(mine, a, b).filter(e => e.k === k).length;
    if (p.k) so[p.seat]++;
    const lost = sight ? sight.gaps.reduce((n, [t, ms]) => n + Math.max(0, Math.min(b, t + ms) - Math.max(a, t)), 0) / 1000 : null;
    const far = within(path, a, b).reduce((m, h) => Math.max(m, Math.hypot(...h.p)), 0), fast = within(path, a, b).reduce((m, h) => Math.max(m, Math.hypot(...h.v)), 0);
    console.log(`${col(`${so[seat]}:${so[1 - seat]}`, 7)} ${col(sec(a), 8)} ${col(((b - a) / 1000).toFixed(1), 7)}  ${(p.k ? p.seat === seat ? "me" : "them" : "-").padEnd(6)}  ${(p.why || "").padEnd(11)} ${col(many("hit"), 5)} ${col(many("whiff"), 6)} ${col(many("serve"), 6)} ${col(many("air"), 3)} ${col(many("caught"), 6)} ${col(lost === null ? "-" : lost.toFixed(1), 14)} ${col(sight ? within(made, a, b, r => r[1]).filter(r => r[2] === 3).length : "-", 12)} ${col(far.toFixed(2), 13)} ${col(fast.toFixed(1), 14)}`);
    a = b;
  }
}
