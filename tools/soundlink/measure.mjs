// How well each way of the modem gets through each pretend room.
//   node tools/soundlink/measure.mjs [--ways sure,fast] [--places table,talk] [--bytes 7,40,120] [--times 20] [--rate 48000]
import { makeModem, WAYS } from "../../src/nearby/sound/modem.js";
import { arg, inWorker, isMain, runJobs, serve } from "./jobs.mjs";
import { makePath, makeRandom, PLACES } from "./channel.mjs";

const list = (name, all) => arg(name, Object.keys(all).join()).split(",");
const rate = +arg("rate", 48000), times = +arg("times", 20), sizes = arg("bytes", "7,40,120").split(",").map(Number);

export function tryOnce(modem, place, bytes, seed) {
  const random = makeRandom(seed), path = makePath(place, modem.rate, random), sent = Uint8Array.from({ length: bytes }, () => random() * 256);
  const came = path.carry(modem.encode(sent)), before = Math.round(modem.rate * (.3 + .1 * random())), all = Float32Array.from(path.noise(before + came.length));
  came.forEach((v, i) => all[before + i] = Math.max(-1, Math.min(1, all[before + i] + v)));
  const ear = modem.listen(), got = [];
  for (let i = 0; i < all.length; i += 1024) got.push(...ear.push(all.subarray(i, i + 1024)));
  const whole = got.filter(g => g.bytes), same = whole.filter(g => g.bytes.length === bytes && g.bytes.every((b, i) => b === sent[i]));
  return { right: same.length > 0, wrong: whole.length - same.length, twice: same.length > 1 };
}

// One way in one place is a job for a worker, so that the whole table is quick.
function row({ way, place }) {
  const modem = makeModem(way, rate);
  let wrong = 0;
  const shares = sizes.map(bytes => {
    let n = 0;
    for (let i = 0; i < times; i++) { const r = tryOnce(modem, PLACES[place], bytes, 1000 * i + bytes); n += r.right; wrong += r.wrong; }
    return (Math.round(100 * n / times) + "%").padStart(6);
  });
  return { text: "  " + PLACES[place].name.padEnd(32) + shares.join(""), wrong };
}
export async function measureAll(ways) {
  const places = list("places", PLACES), done = await runJobs(import.meta.url, ways.flatMap(way => places.map(place => ({ way, place }))));
  console.log(`Share of frames that got through (${times} tries each), by bytes in the frame: ${sizes.join(" / ")}\n`);
  ways.forEach((way, i) => {
    const modem = makeModem(way, rate);
    console.log(`${typeof way === "string" ? way : JSON.stringify(way)}: ${sizes.map(b => `${b} bytes take ${modem.seconds(b).toFixed(2)} s (${Math.round(8 * b / modem.seconds(b))} bit/s)`).join(", ")}`);
    places.forEach((_, j) => console.log(done[i * places.length + j].text));
  });
  console.log(`\nWrong bytes taken for right: ${done.reduce((a, d) => a + d.wrong, 0)}`);
}
if (inWorker) serve(row);
else if (isMain(import.meta.url)) await measureAll(list("ways", WAYS));
