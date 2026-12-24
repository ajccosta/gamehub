// Tries the swing finder of table tennis on a recording from a phone (its "Save the last minute"), so its
// numbers can be tuned without a phone in hand:
//   node tools/swings.mjs swings.json [start=1.6 fall=.85 …]      TUNE in src/games/tabletennis/swing.js
import { readFileSync } from "node:fs";
import { Reader, Facing } from "../src/games/tabletennis/sensors.js";
import { replay, TUNE } from "../src/games/tabletennis/swing.js";

const [file, ...pairs] = process.argv.slice(2);
if (!file) { console.error("node tools/swings.mjs <recording.json> [name=value …]\nnames: " + Object.entries(TUNE).map(([k, v]) => `${k}=${v}`).join(" ")); process.exit(1); }
const tune = Object.fromEntries(pairs.map(p => { const [k, v] = p.split("="); if (!(k in TUNE)) throw new Error(`no such number: ${k}`); return [k, v.includes(",") ? v.split(",").map(Number) : Number(v)]; }));
const data = JSON.parse(readFileSync(file, "utf8")), { swings, rate } = replay(data, { Reader, Facing }, tune), t0 = data.readings[0][1];
const row = v => v.map(c => c.toFixed(2).padStart(6)).join(" ");
console.log(`${data.readings.length} readings over ${((data.readings.at(-1)[1] - t0) / 1000).toFixed(1)} s, ${rate} a second; ${swings.length} swings`);
if (data.tally) console.log("in the game:", JSON.stringify(data.tally));
console.log("   time   found   speed (forward right up)   paddle looks");
for (const s of swings) console.log(`${((s.at - t0) / 1000).toFixed(2).padStart(7)} ${("+" + Math.round(s.found - s.at)).padStart(5)}ms   ${row(s.v)}      ${row(s.n)}`);
