// The matchmaking server end to end: players, results and a tournament. It needs the server's own
// packages (peer, which brings express and ws); without them, e.g. NODE_PATH unset, it's skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(new URL("../relay/matchmaker-server.cjs", import.meta.url));
let WebSocket = null;
try { require.resolve("peer"); WebSocket = require("ws"); } catch {}

test("players, results, ratings and a tournament on the server", { skip: !WebSocket && "the server's packages aren't installed" }, async t => {
  const port = 9300 + Math.floor(Math.random() * 500), data = join(mkdtempSync(join(tmpdir(), "gh-")), "data.json");
  const server = spawn(process.execPath, ["relay/matchmaker-server.cjs"], { env: { ...process.env, PORT: port, DATA: data }, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  await new Promise(r => server.stdout.once("data", r));
  const base = `http://127.0.0.1:${port}/gh`;
  const post = (path, body) => fetch(base + path, { method: "POST", body: JSON.stringify(body) });
  const json = async (path, body) => (await (body ? post(path, body) : fetch(base + path))).json();
  for (let i = 0; i < 50 && (await post("/players", {})).status === 503; i++) await new Promise(r => setTimeout(r, 50));

  const ana = await json("/players", { name: "Ana" }), bo = await json("/players", { name: "Bo" });
  assert.equal((await json("/players", { ...ana, name: "Ana Rita" })).id, ana.id);   // renamed, same player
  assert.equal((await json(`/players/${ana.id}`)).name, "Ana Rita");
  assert.equal((await json(`/players/${ana.id}`)).secret, undefined);
  const auth = p => ({ pid: p.id, secret: p.secret });

  // A tournament: Ana makes it, Bo joins, Ana starts it and hosts their match.
  assert.equal((await post("/tournaments", { ...auth(ana), secret: "wrong", game: "ur", format: "knockout" })).status, 403);
  let tour = await json("/tournaments", { ...auth(ana), name: "Friday", game: "ur", format: "knockout" });
  assert.equal((await post(`/tournaments/${tour.code}`, { ...auth(bo), do: "start" })).status, 409);   // not the owner
  tour = await json(`/tournaments/${tour.code}`, { ...auth(bo), do: "join" });
  tour = await json(`/tournaments/${tour.code}`, { ...auth(ana), do: "start" });
  const match = tour.matches[0], host = match.players[0] === ana.id ? ana : bo;
  tour = await json(`/tournaments/${tour.code}`, { ...auth(host), do: "room", match: match.id, room: "ABCDE" });
  assert.equal(tour.matches[0].room, "ABCDE");
  assert.deepEqual((await json("/tournaments")).map(x => [x.code, x.phase, x.players]), [[tour.code, "play", 2]]);

  // The host's peer, connected to the PeerJS server: only it can report how its room's game ended.
  const id = "gamehub-v1-abcde", token = "tok";
  const ws = new WebSocket(`ws://127.0.0.1:${port}/gh/peerjs?key=peerjs&id=${id}&token=${token}`);
  t.after(() => ws.close());
  await new Promise(r => ws.once("message", r));
  const result = { id, token, ...auth(host), key: "1", game: "ur", seats: [ana.id, "nobody", bo.id], winners: [2], match: { t: tour.code, m: match.id } };
  assert.equal((await post("/results", { ...result, token: "nope" })).status, 403);
  assert.equal((await post("/results", result)).status, 204);
  assert.equal((await post("/results", result)).status, 409);   // once per game
  const board = await json("/ratings?game=ur");
  assert.deepEqual(board.map(r => [r.name, r.r, r.n]), [["Bo", 1216, 1], ["Ana Rita", 1184, 1]]);
  tour = await json(`/tournaments/${tour.code}`);
  assert.equal(tour.phase, "done");
  assert.equal(tour.matches[0].winner, bo.id);

  // It's all in the data file, secrets only as hashes.
  await new Promise(r => setTimeout(r, 2300));
  const saved = JSON.parse(readFileSync(data, "utf8"));
  assert.equal(saved.players[bo.id].ratings.ur.r, 1216);
  assert.notEqual(saved.secrets[bo.id], bo.secret);
});
