// A page that loads a game long after it opened may get it from a newer version of the site, and files of two
// versions don't always fit together. All the files of a publish are dated within seconds of each other
// (Last-Modified), so the files that came late are compared with one the page started with. With sw.js running
// the same dates are looked at there too, but it has nothing better to give when the site moved on.
import { inApp } from "./app.js";

export const SAME = 30_000;   // as in sw.js
export const dated = r => Date.parse(r.headers.get("last-modified"));
// A page from your own computer is one being worked on: its files change one by one.
export const local = host => /^(localhost|.*\.localhost|[\d.]+|\[.*\])$/.test(host);

const root = new URL("../", import.meta.url).href;
const checks = typeof document !== "undefined" && !inApp && location.protocol === "https:" && !local(location.hostname);
// Dates come from the browser's cache, where the file itself just came from.
const dateOf = url => fetch(url, { cache: "force-cache", priority: "low" }).then(r => { r.body?.cancel(); return r.ok ? dated(r) : NaN; }, () => NaN);
const arrived = () => performance.getEntriesByType("resource").map(e => e.name).filter(u => u.startsWith(root) && !u.startsWith(root + "private/") && /\.(js|css)$/.test(u));
// The page's own date is asked for while its files are fresh in the cache.
if (checks) performance.setResourceTimingBufferSize?.(3000);
const mine = checks ? dateOf(import.meta.url) : null, seen = new Set();

let old = false;
class Outdated extends Error { outdated = true; }
// Looks at what arrived since the last time, and `also`: throws when any of it is of another version than the page,
// and from then on.
export async function checkVersion(also = []) {
  if (!checks) return;
  const urls = [...new Set([...arrived(), ...also.filter(Boolean)])].filter(u => !seen.has(u));
  const time = await mine, dates = await Promise.all(urls.map(dateOf));
  urls.forEach((u, i) => { if (Math.abs(dates[i] - time) > SAME) old = true; else seen.add(u); });
  if (old) throw new Outdated("outdated");
}
// Opens the page again, all of the site's version: the browser may keep files for ten minutes without asking.
export async function renew() {
  if (checks) await Promise.all([...new Set(arrived())].map(u => fetch(u, { cache: "reload" }).then(r => r.blob()).catch(() => {})));
  location.reload();
}
export const siteAnswers = () => fetch(import.meta.url, { cache: "no-store" }).then(r => r.ok, () => false);
