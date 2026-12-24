// Follows the hand of table tennis through a recording from a phone (its "Save the last minute"), so its
// numbers can be tuned without a phone in hand:
//   node tools/swings.mjs swings.json [home=10 rest=60 …]      TUNE in src/games/tabletennis/hand.js
import { readFileSync } from "node:fs";
import { Reader, Facing } from "../src/games/tabletennis/sensors.js";
import { replay, TUNE } from "../src/games/tabletennis/hand.js";

const [file, ...pairs] = process.argv.slice(2);
if (!file) { console.error("node tools/swings.mjs <recording.json> [name=value …]\nnames: " + Object.entries(TUNE).map(([k, v]) => `${k}=${v}`).join(" ")); process.exit(1); }
const tune = Object.fromEntries(pairs.map(p => { const [k, v] = p.split("="); if (!(k in TUNE)) throw new Error(`no such number: ${k}`); return [k, v.includes(",") ? v.split(",").map(Number) : Number(v)]; }));
const data = JSON.parse(readFileSync(file, "utf8")), { moves, rate } = replay(data, { Reader, Facing }, tune), t0 = data.readings[0][1];
const row = v => v.map(c => c.toFixed(2).padStart(6)).join(" ");
console.log(`${data.readings.length} readings over ${((data.readings.at(-1)[1] - t0) / 1000).toFixed(1)} s, ${rate} a second; ${moves.length} moves from rest to rest`);
if (data.tally) console.log("in the game:", JSON.stringify(data.tally));
console.log("   from      to   furthest (forward right up, m)   fastest (m/s)          still claimed at rest (m/s; 0 is right)");
for (const m of moves) console.log(`${((m.from - t0) / 1000).toFixed(2).padStart(7)} ${((m.to - t0) / 1000).toFixed(2).padStart(7)}   ${row(m.far)}             ${row(m.fast)}   ${m.off.toFixed(2)}`);
