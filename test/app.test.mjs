// The Android app's web side (src/app.js) and what the page, signin.html, the manifest and the build have to agree on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { APP, appLink, inApp, inRoom, offerFor, openOutside, readLink, readRelease, signInMark, stepBack } from "../src/app.js";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const site = "https://ajccosta.github.io/gamehub/";
// What Android makes of an intent:// link: the same link with the app's scheme.
const asOpened = intent => intent.replace("intent://", "gamehub://").replace(/#Intent;.*$/, "");

test("links the app is opened with", () => {
  assert.deepEqual(readLink(site + "#AB12C"), { hash: "AB12C" });
  assert.deepEqual(readLink(site + "#g=abc"), { hash: "g=abc" });
  assert.deepEqual(readLink(site + "?join=AB12C#play=garage"), { hash: "play=garage&join=AB12C" });
  assert.deepEqual(readLink(asOpened(appLink("play=garage&join=AB12C", site))), { hash: "play=garage&join=AB12C" });
  assert.deepEqual(readLink("gamehub://open?go=AB12C"), { hash: "AB12C" });
  assert.deepEqual(readLink(asOpened(appLink("g=a+b/c&d", site))), { hash: "g=a+b/c&d" });
  assert.deepEqual(readLink(site + "signin.html#state=app.x&id_token=t"), { signIn: { token: "t", state: "app.x", error: null } });
  for (const nothing of [site, "gamehub://open", "not a link", ""]) assert.equal(readLink(nothing), null);
});

test("signin.html sends an app's answer back to it, and any other to the page", () => {
  const script = /<script>([\s\S]*)<\/script>/.exec(read("signin.html"))[1];
  const run = hash => {
    const kept = {}, went = [];
    const location = { hash, search: "", pathname: "/gamehub/signin.html", set href(u) { went.push(u); }, replace(u) { went.push(u); } };
    vm.runInNewContext(script, { location, navigator: { language: "pt-PT" }, URLSearchParams, setTimeout() {}, history: { replaceState() {} },
      localStorage: { getItem: () => null, setItem: (k, v) => { kept[k] = v; } },
      document: { documentElement: {}, querySelector: () => ({ replaceChildren() {} }), createElement: () => ({}) } });
    return { kept, went };
  };
  const app = run("#state=app.x1&id_token=a.b-c_d");
  assert.deepEqual(app.kept, {});
  assert.match(app.went[0], new RegExp(`^intent://signin\\?.*;scheme=gamehub;package=${APP.id};end$`));
  assert.deepEqual(readLink(asOpened(app.went[0])), { signIn: { token: "a.b-c_d", state: "app.x1", error: null } });
  assert.equal(readLink(asOpened(run("#state=app.x1&error=access_denied").went[0])).signIn.error, "access_denied");
  const web = run("#state=x1&id_token=t");
  assert.deepEqual(JSON.parse(web.kept["gh-signin-result"]), { token: "t", state: "x1", error: null });
  assert.deepEqual(web.went, ["./"]);
});

const release = (tag, name = APP.file, url = APP.from + tag + "/" + APP.file) => ({ tag_name: tag, assets: [{ name, browser_download_url: url }] });
test("only a release of the app counts", () => {
  assert.deepEqual(readRelease(release("android-70")), { version: 70, url: APP.from + "android-70/gamehub.apk" });
  for (const no of [null, {}, { message: "Not Found" }, release("v70"), release("android-70", "other.zip"), release("android-70", APP.file, "https://example.com/gamehub.apk")])
    assert.equal(readRelease(no), null);
});

test("the site offers the app on Android, the app offers only newer versions", () => {
  const r = { version: 70, url: "u" };
  assert.equal(offerFor({ have: null, android: true, release: null }), null);
  assert.equal(offerFor({ have: null, android: false, release: r }), null);
  assert.equal(offerFor({ have: null, android: true, release: r, room: "AB12C" }).room, "AB12C");
  assert.equal(offerFor({ have: 70, android: true, release: r }), null);
  assert.equal(offerFor({ have: 71, android: true, release: r }), null);
  assert.equal(offerFor({ have: 69, android: true, release: r }).url, "u");
});

test("the back button undoes the nearest thing that's open", () => {
  const did = [], step = (name, open) => [() => open, () => did.push(name)];
  assert.equal(stepBack([step("a", false), step("b", true), step("c", true)]), true);
  assert.deepEqual(did, ["b"]);
  assert.equal(stepBack([step("a", false)]), false);
});

test("outside the app nothing changes", () => {
  assert.equal(inApp, false);
  assert.equal(signInMark, "");
  assert.equal(openOutside(site), false);
  inRoom(true); inRoom(false);
});

test("the page needs nothing from elsewhere, and the app has every file it needs", () => {
  const page = read("index.html"), needs = [...page.matchAll(/<(?:link|script|img)\b[^>]*?(?:href|src)="([^"]+)"/g)].map(m => m[1]);
  assert.ok(needs.length > 4);
  const bundled = /^bundle=\((.*)\)$/m.exec(read("android/build.sh"))[1].split(" ");
  for (const file of needs) {
    assert.doesNotMatch(file, /^(https?:)?\/\//);
    assert.ok(bundled.includes(file.split("/")[0]), file + " isn't in the app");
  }
  for (const file of [...bundled, ...needs]) assert.ok(existsSync(new URL("../" + file, import.meta.url)), file + " is missing");
  for (const [, font] of read("vendor/fonts.css").matchAll(/url\(([^)]+)\)/g)) assert.ok(existsSync(new URL("../vendor/" + font, import.meta.url)), font);
});

test("the app and the page agree on names", () => {
  const manifest = read("android/AndroidManifest.xml"), java = f => read("android/java/com/ajccosta/gamehub/" + f + ".java");
  assert.ok(manifest.includes(`package="${APP.id}"`));
  assert.ok(manifest.includes('android:scheme="gamehub"'));
  assert.ok(java("Site").includes('HOST = "ajccosta.github.io", ROOT = "/gamehub/"'));
  assert.ok(java("MainActivity").includes('"GameHubApp"'));
  const offers = [...java("Bridge").matchAll(/@JavascriptInterface public \w+ (\w+)\(/g)].map(m => m[1]);
  const asks = new Set([...read("src/app.js").matchAll(/native\.(\w+)\(/g)].map(m => m[1]));
  assert.deepEqual([...asks].sort(), offers.sort());
  const service = /<service[^>]*android:name="\.(\w+)"[^>]*foregroundServiceType="specialUse"/.exec(manifest)[1];
  assert.ok(java("MainActivity").includes(service + ".class") && java(service).includes("startForeground("));
  assert.ok(read("icon.svg").includes(/pathData="([^"]+)"/.exec(read("android/res/drawable/room.xml"))[1]));
});

test("the app's icon is drawn from icon.svg", () => {
  const xml = execFileSync("python3", ["android/icon.py", "icon.svg"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  const shapes = s => (s.match(/<(polygon|path|circle)\b/g) || []).length;
  assert.ok(shapes(xml) >= shapes(read("icon.svg")) - 2);
  assert.doesNotMatch(xml, /NaN|nan|undefined/);
});
