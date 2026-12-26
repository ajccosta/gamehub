import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, zipEntry, zipOf, isZip, readZip } from "../src/zip.js";

const bytes = async blob => new Uint8Array(await blob.arrayBuffer());
const film = Uint8Array.from({ length: 50000 }, (_, i) => (i * 2654435761 >>> 13) & 255), words = JSON.stringify({ a: Array(3000).fill("olá") });
const made = async () => zipOf([await zipEntry("a.json", new Blob([words])), await zipEntry("película.webm", new Blob([film], { type: "video/webm" }))]);

test("a checksum in pieces is the checksum of the whole", () => {
  const b = new TextEncoder().encode("123456789");
  assert.equal(crc32(b), 0xcbf43926);
  assert.equal(crc32(b.subarray(4), crc32(b.subarray(0, 4))), 0xcbf43926);
});

test("what goes into a zip comes out the same, text packed and film as it is", async () => {
  const blob = await made(), b = await bytes(blob), out = await readZip(b);
  assert.ok(isZip(b) && !isZip(film));
  assert.deepEqual(out.map(f => f.name), ["a.json", "película.webm"]);
  assert.equal(new TextDecoder().decode(out[0].bytes), words);
  assert.deepEqual(Buffer.from(out[1].bytes), Buffer.from(film));
  assert.ok(b.length < film.length + 1500 && b.length > film.length, `${b.length}`);
});

test("another program finds nothing wrong with it", async t => {
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    writeFileSync(join(dir, "a.zip"), await bytes(await made()));
    let said;
    try { said = execFileSync("python3", ["-I", "-c", "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), z.namelist())", join(dir, "a.zip")], { encoding: "utf8" }); } catch (e) { if (e.code === "ENOENT") return t.skip("no python3"); throw e; }
    assert.equal(said.trim(), "None ['a.json', 'película.webm']");
  } finally { rmSync(dir, { recursive: true }); }
});

test("a damaged or a swelling zip is refused", async () => {
  const b = await bytes(await made());
  await assert.rejects(readZip(b, { most: 1000 }));
  b[b.length - 40000] ^= 1;
  await assert.rejects(readZip(b));
});
