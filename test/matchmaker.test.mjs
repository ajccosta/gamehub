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
  assert.deepEqual((await json("/ratings?game=all")).map(r => [r.name, r.r]), [["Bo", 1216], ["Ana Rita", 1184]]);
  assert.equal((await post("/results", { ...result, key: "x", game: "all" })).status, 400);
  const prof = await json(`/players/${bo.id}`);
  assert.deepEqual([prof.account, prof.ratings.all.w, prof.history[0].result, prof.history[0].t, prof.history[0].vs], [false, 1, "win", tour.code, [{ id: ana.id, name: "Ana Rita" }]]);
  assert.ok(prof.since > 0);
  tour = await json(`/tournaments/${tour.code}`);
  assert.equal(tour.phase, "done");
  assert.equal(tour.matches[0].winner, bo.id);

  // A mixed tournament: on points only, its owner picks the games, and a match counts only at its own game.
  assert.equal((await post("/tournaments", { ...auth(ana), game: "ur", games: ["ur", "hive"], format: "knockout" })).status, 400);
  let mix = await json("/tournaments", { ...auth(ana), name: "Mix", game: "ur", games: ["ur", "hive", "pool"], format: "roundrobin" });
  assert.deepEqual(mix.games, ["ur", "hive", "pool"]);
  assert.equal((await post(`/tournaments/${mix.code}`, { ...auth(bo), do: "games", games: ["ur", "hive"] })).status, 409);
  assert.equal((await post(`/tournaments/${mix.code}`, { ...auth(ana), do: "games", games: ["ur"] })).status, 409);
  mix = await json(`/tournaments/${mix.code}`, { ...auth(ana), do: "games", games: ["hive", "pool"] });
  assert.deepEqual(mix.games, ["hive", "pool"]);
  assert.equal((await json("/tournaments")).find(x => x.code === mix.code).games, 2);
  await json(`/tournaments/${mix.code}`, { ...auth(bo), do: "join" });
  mix = await json(`/tournaments/${mix.code}`, { ...auth(ana), do: "start" });
  const mm = mix.matches[0], other = mm.game === "hive" ? "pool" : "hive", mhost = mm.players[0] === ana.id ? ana : bo;
  assert.ok(["hive", "pool"].includes(mm.game));
  const mixed = { id, token, ...auth(mhost), seats: [ana.id, bo.id], winners: [0], match: { t: mix.code, m: mm.id } };
  assert.equal((await post("/results", { ...mixed, key: "2", game: other })).status, 204);
  assert.equal((await json(`/tournaments/${mix.code}`)).matches[0].winner, null);
  assert.equal((await post("/results", { ...mixed, key: "3", game: mm.game })).status, 204);
  assert.equal((await json(`/tournaments/${mix.code}`)).matches[0].winner, ana.id);

  // It's all in the data file, secrets only as hashes.
  await new Promise(r => setTimeout(r, 2300));
  const saved = JSON.parse(readFileSync(data, "utf8"));
  assert.equal(saved.players[bo.id].ratings.ur.r, 1216);
  assert.ok(saved.secrets[bo.id].length && !JSON.stringify(saved).includes(bo.secret));
});

// Signing in with Google: the server checks the token against the keys it fetches, here from a little
// server of our own with a key made for the test, and keeps only the account's id.
test("signing in links a player to an account, on any browser", { skip: !WebSocket && "the server's packages aren't installed" }, async t => {
  const { generateKeyPairSync, sign } = await import("node:crypto"), http = await import("node:http");
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 }), other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const certs = http.createServer((req, res) => res.end(JSON.stringify({ keys: [{ ...key.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256" }] })));
  await new Promise(r => certs.listen(0, "127.0.0.1", r));
  t.after(() => certs.close());
  const port = 9800 + Math.floor(Math.random() * 500), data = join(mkdtempSync(join(tmpdir(), "gh-")), "data.json");
  const server = spawn(process.execPath, ["relay/matchmaker-server.cjs"], { stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, PORT: port, DATA: data, GOOGLE_CLIENT_ID: "hub", GOOGLE_KEYS_URL: `http://127.0.0.1:${certs.address().port}/certs` } });
  t.after(() => server.kill());
  await new Promise(r => server.stdout.once("data", r));
  const base = `http://127.0.0.1:${port}/gh`;
  const post = (path, body) => fetch(base + path, { method: "POST", body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  for (let i = 0; i < 50 && (await post("/players", {})).status === 503; i++) await new Promise(r => setTimeout(r, 50));

  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const token = (claims = {}, k = key.privateKey) => {
    const body = b64({ alg: "RS256", kid: "k1" }) + "." + b64({ iss: "https://accounts.google.com", aud: "hub", sub: "s1", nonce: "n1",
      iat: now, exp: now + 3600, email: "ana@example.com", ...claims });
    return body + "." + sign("sha256", Buffer.from(body), k).toString("base64url");
  };
  const signin = (body, claims, k) => post("/players/signin", { via: "google", token: token(claims, k), nonce: "n1", ...body });

  // Ana played unsigned on her laptop; signing in keeps that player, and both secrets work.
  const ana = await json("/players", { name: "Ana" });
  for (const [claims, k, nonce] of [[{ aud: "else" }], [{ exp: now - 3600 }], [{ iss: "https://evil.example" }], [{}, other.privateKey], [{}, undefined, "n2"]])
    assert.equal((await post("/players/signin", { via: "google", token: token(claims, k), nonce: nonce || "n1", ...ana })).status, 403);
  const once = token({ jti: 1 });
  const laptop = await json("/players/signin", { via: "google", token: once, nonce: "n1", id: ana.id, secret: ana.secret, name: "Ana" });
  assert.equal(laptop.id, ana.id);
  assert.equal((await (await fetch(`${base}/players/${ana.id}`)).json()).account, true);
  assert.equal((await post("/players/signin", { via: "google", token: once, nonce: "n1", name: "Ana" })).status, 403);   // used
  assert.equal((await json("/players", { ...ana, name: "Ana" })).id, ana.id);
  assert.equal((await json("/players", { ...laptop, name: "Ana" })).id, ana.id);

  // On her phone, which had its own unsigned player, signing in makes it Ana again.
  const phone0 = await json("/players", { name: "Player" });
  const phone = await json("/players/signin", { via: "google", token: token({ jti: 2 }), nonce: "n1", id: phone0.id, secret: phone0.secret, name: "Player" });
  assert.deepEqual([phone.id, phone.name], [ana.id, "Ana"]);
  // Someone else's account doesn't take a player that's already linked to Ana's.
  const bo = await json("/players/signin", { via: "google", token: token({ sub: "s2" }), nonce: "n1", ...laptop, name: "Bo" });
  assert.notEqual(bo.id, ana.id);

  // Signing out on the phone forgets only the phone's secret.
  assert.equal((await post("/players/signout", { pid: phone.id, secret: phone.secret })).status, 204);
  assert.notEqual((await json("/players", { ...phone, name: "Ana" })).id, ana.id);
  assert.equal((await json("/players", { ...laptop, name: "Ana" })).id, ana.id);

  // Only the account's id is kept, never its email.
  await new Promise(r => setTimeout(r, 2300));
  const saved = readFileSync(data, "utf8");
  assert.deepEqual(JSON.parse(saved).accounts, { "google:s1": ana.id, "google:s2": bo.id });
  assert.ok(!saved.includes("example.com"));
});
