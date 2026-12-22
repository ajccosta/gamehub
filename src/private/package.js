// A private game's package: one gzipped JSON file, {name, start: "page.html", files: {path: base64}}
// (tools/private/pack.mjs). It's unpacked into this browser's cache, and private/sw.js serves it from
// there under private/<id>/, so the game's pages, modules and wasm load as if they were on the site.
import { idbGet, idbSet } from "../idb.js";

const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
export const typeOf = path => TYPES[path.split(".").pop()] || "application/octet-stream";
export const cacheName = id => "private-" + id; // private/sw.js looks here
const kept = id => "private-package-" + id;

export async function unpack(data) {
  const { name, start, files } = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  return { name, start, files: Object.entries(files).map(([path, text]) => ({ path, type: typeOf(path), data: Uint8Array.from(atob(text), c => c.charCodeAt(0)) })) };
}

// What's here of a game: {name, start, etag}, or null.
export const installed = id => idbGet(kept(id), null);

// Gets the newest package -> {name, start}, or {problem}: "refused" (not a token for it, or not any more),
// "busy" (GitHub isn't answering this network for now) or "offline".
export async function install({ id, url }, token, base) {
  const have = await installed(id);
  let res;
  try {
    res = await fetch(url, { cache: "no-cache", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } });
  } catch { return { problem: "offline" }; }
  if (res.status === 401 || res.status === 404) return { problem: "refused" };
  if (res.status === 403 || res.status === 429) return { problem: "busy" };
  if (!res.ok) return { problem: "offline" };
  const etag = res.headers.get("etag");
  if (have && etag && have.etag === etag && await caches.has(cacheName(id))) return have;
  const { name, start, files } = await unpack(await res.arrayBuffer());
  await caches.delete(cacheName(id));
  const cache = await caches.open(cacheName(id));
  await Promise.all(files.map(f => cache.put(new URL(`${id}/${f.path}`, base), new Response(f.data, { headers: { "Content-Type": f.type } }))));
  await idbSet(kept(id), { name, start, etag });
  return { name, start };
}
export async function uninstall(id) {
  await caches.delete(cacheName(id));
  await idbSet(kept(id), null);
}
