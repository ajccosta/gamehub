// A private game's package: one gzipped JSON file, {name, start: "page.html", files: {path: base64}}
// (tools/private/pack.mjs). It's unpacked into this browser's cache (versions.js), and private/sw.js serves it from
// there under private/<id>/, so the game's pages, modules and wasm load as if they were on the site.
import { idbGet, idbSet } from "../idb.js";
import "./versions.js";

export const BASE = new URL("../../private/", import.meta.url).href;   // the games are served under it
const versions = privateVersions(BASE);

const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
export const typeOf = path => TYPES[path.split(".").pop()] || "application/octet-stream";
const before = id => "private-package-" + id;   // {name, start}: that it was put here, and until December 2026 what was

export async function unpack(data) {
  const { name, start, files } = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  return { name, start, files: Object.entries(files).map(([path, text]) => ({ path, type: typeOf(path), data: Uint8Array.from(atob(text), c => c.charCodeAt(0)) })) };
}

// What's here of a game and can be opened: {name, start, etag}, or null.
export async function installed(id) {
  const v = await versions.newest(id);
  if (v) return v;
  // One from before versions had caches of their own: it may lack files, which nothing tells, so it's only for when no
  // package can be had. Without an etag it's always replaced.
  const was = await idbGet(before(id), null);
  return was && await caches.has(versions.old(id)) ? { name: was.name, start: was.start, etag: null } : null;
}
// Whether a game was ever put here, even if its files are gone.
export const known = async id => !!(await installed(id) || await idbGet(before(id), null));

// Gets the newest package -> {name, start}, or {problem}: "refused" (not a token for it, or not any more),
// "busy" (GitHub isn't answering this network for now), "offline" or "space" (it doesn't fit in this browser).
export async function install({ id, url }, token) {
  const have = await installed(id);
  let res;
  try {
    res = await fetch(url, { cache: "no-cache", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } });
  } catch { return { problem: "offline" }; }
  if (res.status === 401 || res.status === 404) return { problem: "refused" };
  if (res.status === 403 || res.status === 429) return { problem: "busy" };
  if (!res.ok) return { problem: "offline" };
  const etag = res.headers.get("etag");
  if (have && etag && have.etag === etag) return have;
  const { name, start, files } = await unpack(await res.arrayBuffer());
  try { await versions.add(id, { name, start, etag, files }); }
  catch (e) { if (e?.name === "QuotaExceededError") return { problem: "space" }; throw e; }
  await idbSet(before(id), { name, start, etag: null });   // known() goes by it
  return { name, start };
}
export async function uninstall(id) {
  await versions.remove(id);
  await idbSet(before(id), null);
}
