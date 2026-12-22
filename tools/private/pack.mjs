// Packs a page into one file for a private repository (src/private/package.js says what's inside):
//   node tools/private/pack.mjs <folder> <page.html> <out.bin> <name players see> [files or folders to add...]
// It follows the page's links, stylesheets and imports, so only what the game loads goes in. What code
// loads by a computed name has to be named. The packed page lives two folders below the hub's: its link to
// "./" is pointed at the hub, and <meta name="address"> tells it the address to hand out, since its own only
// works on a device that has the game.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, posix } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const LINKS = {
  html: [/\b(?:src|href)="([^"]+)"/g],
  css: [/url\(\s*["']?([^"')]+)["']?\s*\)/g, /@import\s+["']([^"']+)["']/g],
  js: [/\bfrom\s*["'](\.[^"']+)["']/g, /\bimport\s*\(?\s*["'](\.[^"']+)["']/g, /\bnew URL\(\s*["'](\.[^"']+)["']\s*,\s*import\.meta\.url/g],
};
LINKS.mjs = LINKS.js;

export function pack(root, page, name, extra = []) {
  const files = {}, isFile = p => existsSync(join(root, p)) && statSync(join(root, p)).isFile();
  const add = path => {
    if (path.startsWith("..") || path in files || !isFile(path)) return;
    let data = readFileSync(join(root, path));
    files[path] = data;
    const patterns = LINKS[path.split(".").pop()] || [], text = patterns.length ? data.toString("utf8") : "";
    for (const pattern of patterns) for (const [, link] of text.matchAll(pattern))
      if (!/^([a-z]+:|\/|#)/i.test(link)) add(posix.join(posix.dirname(path), link.split(/[?#]/)[0]));
  };
  const addAll = path => statSync(join(root, path)).isDirectory()
    ? readdirSync(join(root, path)).filter(f => !f.startsWith(".")).forEach(f => addAll(posix.join(path, f))) : add(path);
  add(page);
  if (!files[page]) throw new Error(`no ${page} in ${root}`);
  extra.forEach(addAll);
  files[page] = Buffer.from(files[page].toString("utf8").replaceAll('href="./"', 'href="../../"').replace("<head>", '<head>\n<meta name="address" content="../">'));
  return { name, start: page, files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1).map(([p, d]) => [p, d.toString("base64")])) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, page, out, name, ...extra] = process.argv.slice(2);
  if (!name) { console.error("node tools/private/pack.mjs <folder> <page.html> <out.bin> <name players see> [files or folders to add...]"); process.exit(1); }
  const packed = pack(root, page, name, extra), data = gzipSync(JSON.stringify(packed), { level: 9 });
  writeFileSync(out, data);
  console.log(Object.keys(packed.files).join("\n") + `\n${Object.keys(packed.files).length} files, ${Math.round(data.length / 1024)} kB`);
}
