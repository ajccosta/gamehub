// Several pretend phones in one pretend room, each with its own link, hearing each other and themselves.
//   node tools/soundlink/air.mjs [--ways sure,bulk] [--place table] [--times 6]     how long the hub's kinds of message take, and what happens when all speak at once
import { makeLink, MOST } from "../../soundlink/link.js";
import { makeModem } from "../../src/nearby/sound/modem.js";
import { arg, inWorker, isMain, runJobs, serve } from "./jobs.mjs";
import { makePath, makeRandom, PLACES } from "./channel.mjs";

const BLOCK = 1024, OWN = .1;            // metres from a phone's speaker to its own microphone
export function makeRoom({ way, place = "table", phones = 2, seed = 1, seconds = 120, rate = 48000 }) {
  const random = makeRandom(seed), all = Array.from({ length: phones }, (_, i) => i + 1), length = Math.round(seconds * rate / BLOCK) * BLOCK;
  const modem = makeModem(way, rate), got = [], said = [];
  const devices = all.map(me => {
    const noise = makePath(PLACES[place], rate, random).noise(5 * rate), d = {
      me, ear: modem.listen(), air: Float32Array.from({ length }, (_, i) => noise[i % noise.length]),
      late: .06 + .14 * random(),        // seconds from asking for a sound to hearing it back: phones differ a lot
      paths: all.map(other => makePath({ ...PLACES[place], ...(other === me ? { away: OWN } : {}) }, rate, random)),
    };
    d.link = makeLink({ me, all, modem, random, onMessage: m => got.push({ ...m, at: me, t: now / rate }) });
    return d;
  });
  let now = 0;
  return {
    devices, modem, got, said,
    // Runs until everything has been said or given up; -> seconds it took.
    run() {
      const from = now;
      while (now + BLOCK < length && devices.some(d => d.link.waiting)) {
        for (const d of devices) {
          d.link.hear(d.ear.push(d.air.subarray(now, now + BLOCK)), d.ear.busy);
          const sound = d.link.tick((now + BLOCK) / rate);
          if (!sound) continue;
          said.push({ me: d.me, t: now / rate });
          for (const o of devices) {
            const at = now + BLOCK + Math.round(d.late * rate), came = d.paths[o.me - 1].carry(sound);
            for (let i = 0; i < came.length && at + i < length; i++) o.air[at + i] += came[i];
          }
        }
        now += BLOCK;
      }
      return (now - from) / rate;
    },
  };
}

// [what, phones, bytes, who sends, to whom]
const KINDS = [
  ["A code (7 bytes) to one phone", 2, 7, [1], 2],
  ["A move (51 bytes) to the host", 2, 51, [2], 1],
  ["A room's change (79 bytes) to 3 phones", 4, 79, [1], 0],
  ["A whole room, squeezed (581 bytes) to 3", 4, 581, [1], 0],
  ["4 phones, 10 bytes each, all at once", 4, 10, [1, 2, 3, 4], 0],
];
function once({ way, kind, seed }) {
  const [, phones, bytes, who, to] = KINDS[kind], room = makeRoom({ way, phones, seed, place: arg("place", "table") }), tries = [];
  let lost = 0;
  for (const me of who) for (let left = bytes; left > 0; left -= MOST)
    room.devices[me - 1].link.send(to, new Uint8Array(Math.min(left, MOST)).fill(me), r => { tries.push(r.tries); if (!r.ok) lost++; });
  return { took: room.run(), tries, lost };
}
if (inWorker) serve(once);
else if (isMain(import.meta.url)) {
  const ways = arg("ways", "sure,bulk,high").split(","), times = +arg("times", 6), mid = list => [...list].sort((a, b) => a - b)[list.length >> 1];
  const jobs = ways.flatMap(way => KINDS.flatMap((_, kind) => Array.from({ length: times }, (_, i) => ({ way, kind, seed: i + 1 }))));
  const done = await runJobs(import.meta.url, jobs);
  console.log(`Seconds until everyone has it and has said so (middle, longest), tries a frame, frames given up (${times} runs)`);
  for (const way of ways) {
    console.log(way);
    KINDS.forEach(([what], kind) => {
      const runs = done.filter((_, i) => jobs[i].way === way && jobs[i].kind === kind), took = runs.map(r => r.took), tries = runs.flatMap(r => r.tries);
      console.log("  " + what.padEnd(42) + [mid(took), Math.max(...took), tries.reduce((a, b) => a + b, 0) / tries.length].map(v => v.toFixed(1).padStart(6)).join("") + String(runs.reduce((a, r) => a + r.lost, 0)).padStart(4));
    });
  }
}
