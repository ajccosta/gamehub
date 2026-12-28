// How big the hub's messages really are, for judging what sound could carry.
//
//   node tools/soundlink/sizes.mjs [--only hive,ur] [--steps 400]
//
// Plays each game once with its home-screen player, and weighs what host.js and client.js would send, in bytes:
//   act     a player's move, as JSON
//   room    the whole room after a move, as JSON and squeezed (deflate)
//   change  the room squeezed against the one before, which is about the least a smarter protocol would send
// then a phone controller's messages and the tickets of a direct link.
import "../../test/page-stub.mjs";
import { deflateRawSync } from "node:zlib";
import { parseArgs } from "node:util";
import { LOADERS } from "../../src/games/index.js";
import { makeHands, hello, newWho } from "../../src/pad/wire.js";
import { pack } from "../../src/nearby/ticket.js";

const { values: opt } = parseArgs({ options: { only: { type: "string" }, steps: { type: "string", default: "400" } } });
const at = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
const json = v => Buffer.from(JSON.stringify(v));
const room = (id, game, players, settings) => ({ t: "room", mine: [1], now: 1767000000000, room: {
  code: "ABCDE", gameId: id, phase: "game", settings, chat: [], parked: [], game,
  seats: players.map((p, i) => ({ name: p.name, ctrl: i ? "k3j9x0q2m5v8" + i : "host", color: p.color })) } });

function weigh(id, m) {
  const n = Math.max(m.minPlayers, Math.min(m.maxPlayers, 3)), start = 1767000000000;
  const players = Array.from({ length: n }, (_, i) => ({ name: "Player" + i, color: "#3a86ff" }));
  const settings = Object.fromEntries((m.settings || []).map(s => [s.key, s.def]));
  let g = m.newGame(players, settings, start), last = null, stuck = 0;
  const out = { act: [], room: [], squeezed: [], change: [] }, until = Date.now() + 8000;
  for (let i = 1; i < Number(opt.steps) && !m.result(g) && stuck < 50 && Date.now() < until; i++) {
    const mv = m.demo(g, Math.random), next = mv ? m.act(g, mv.seat, mv.action, start + i * 1000) : m.tick && m.tick(g, start + i * 1000);
    if (!next) { stuck++; continue; }
    stuck = 0; g = next;
    const now = json(room(id, m.redact ? m.redact(g, [1]) : g, players, settings));
    if (mv) out.act.push(json({ t: "act", seat: mv.seat, action: mv.action }).length);
    out.room.push(now.length);
    out.squeezed.push(deflateRawSync(now, { level: 9 }).length);
    if (last) out.change.push(deflateRawSync(now, { level: 9, dictionary: last.subarray(-32768) }).length);
    last = now;
  }
  return out;
}

const row = (name, ...cells) => console.log(name.padEnd(14), ...cells.map(c => String(c).padStart(9)));
row("game", "moves", "act", "act 95%", "room", "room max", "squeezed", "change", "chg 95%");
const all = [];
for (const [id, load] of Object.entries(LOADERS)) {
  if (opt.only && !opt.only.split(",").includes(id)) continue;
  try {
    const m = (await load()).default, w = m.demo && weigh(id, m);
    if (!w || !w.act.length || !w.change.length) { row(id, "-"); continue; }
    const c = [w.act.length, at(w.act, .5), at(w.act, .95), at(w.room, .5), Math.max(...w.room), at(w.squeezed, .5), at(w.change, .5), at(w.change, .95)];
    all.push(c); row(id, ...c);
  } catch (e) { row(id, "error: " + e.message.slice(0, 60)); }
}
if (all.length) row("middle game", ...all[0].map((_, k) => at(all.map(c => c[k]), .5)));

const hands = makeHands();
hands.press("a"); hands.lean(0, .71, -.33);
for (let i = 0; i < 2000; i++) hands.pack();
console.log("\nphone controller: state", json(hands.pack()).length, "bytes as JSON, up to 83 a second while a stick moves; hello", json(hello(newWho(), "ABCDEF")).length);
const PRINT = Array.from({ length: 32 }, (_, i) => i * 7 & 255), v4 = { kind: 0, address: "192.168.1.20", port: 54321 };
const name = { kind: 1, address: "0f0e0d0c-1111-4222-8333-444455556666.local", port: 54321 }, v6 = { kind: 2, address: "2001:db8:0:1:2:3:4:5", port: 54321 };
const chrome = { ufrag: "aB3d", pwd: "x".repeat(24), print: PRINT }, bytes = t => Math.floor(t.length * 3 / 4);
for (const [what, addresses] of [["one IPv4 address", [v4]], ["one .local name", [name]], ["IPv4 and two IPv6", [v4, v6, v6]], ["five addresses, four IPv6", [v4, v6, v6, v6, v6]]]) {
  const offer = pack({ ...chrome, at: addresses });
  console.log("ticket,", what + ":", "offer", bytes(offer), "bytes, reply", bytes(pack({ ...chrome, at: addresses }, offer)));
}
