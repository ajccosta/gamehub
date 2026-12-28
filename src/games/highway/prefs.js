// What the race remembers in this browser (Unity's PlayerPrefs: a file in the page's own IndexedDB). A race from the
// hub should start as a race, so the screens the game shows by itself are marked as seen before it starts: the
// tutorial, the hints of a first race, and what's new since a version (never, with the highest there is). The privacy
// notice isn't one of them: that's for each player to read.
export const SEEN = { "tutorial.done": 1, "hints.seen": 1, "whatsnew.seen": 0x7FFFFFFF };

const HEAD = [...new TextEncoder().encode("UnityPrf"), 0, 0, 1, 0, 0, 0, 16, 0];
const INT = 0xFE, FLOAT = 0xFD, LONG = 0x80;   // a value's first byte; below LONG it's the length of a short text

/** What's saved in a file, as name -> where its value starts; null if it isn't one we can read. */
export function entries(file) {
  if (HEAD.some((b, i) => file[i] !== b)) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.length), found = new Map();
  let i = HEAD.length;
  while (i < file.length) {
    const end = i + 1 + file[i];
    if (file[i] >= LONG || end >= file.length) return null;
    found.set(new TextDecoder().decode(file.subarray(i + 1, end)), end);
    const kind = file[end];
    if (kind === INT || kind === FLOAT) i = end + 5;
    else if (kind < LONG) i = end + 1 + kind;
    else if (kind === LONG && end + 5 <= file.length) i = end + 5 + view.getUint32(end + 1, true);
    else return null;
  }
  return i === file.length ? found : null;
}

/** The file with these whole numbers in it and the rest as it was; null if there's nothing to change. */
export function withInts(file, ints) {
  const had = file ? entries(file) : new Map();
  if (!had) return null;
  const out = [...(file ?? HEAD)];
  let changed = false;
  for (const [name, n] of Object.entries(ints)) {
    const value = [INT, n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24], at = had.get(name);
    if (at === undefined) { const key = new TextEncoder().encode(name); out.push(key.length, ...key, ...value); }
    else if (out[at] !== INT || value.every((b, i) => out[at + i] === b)) continue;
    else out.splice(at, value.length, ...value);
    changed = true;
  }
  return changed ? Uint8Array.from(out) : null;
}

/** MD5, which names the folder and which browsers don't offer. */
export function md5(text) {
  const bytes = new TextEncoder().encode(text), n = bytes.length;
  const words = new Uint32Array(((n + 8 >> 6) + 1) * 16);
  bytes.forEach((b, i) => words[i >> 2] |= b << i % 4 * 8);
  words[n >> 2] |= 0x80 << n % 4 * 8;
  words[words.length - 2] = n * 8;
  const TURN = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
  const MIX = [
    [(b, c, d) => b & c | ~b & d, i => i], [(b, c, d) => d & b | ~d & c, i => 5 * i + 1],
    [(b, c, d) => b ^ c ^ d, i => 3 * i + 5], [(b, c, d) => c ^ (b | ~d), i => 7 * i],
  ];
  const sum = Uint32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  for (let at = 0; at < words.length; at += 16) {
    let [a, b, c, d] = sum;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4, [mix, pick] = MIX[round], by = TURN[round][i % 4];
      const x = a + mix(b, c, d) + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + words[at + pick(i) % 16] | 0;
      [a, b, c, d] = [d, b + (x << by | x >>> 32 - by) | 0, b, c];
    }
    [a, b, c, d].forEach((v, i) => sum[i] += v);
  }
  return [...new Uint8Array(sum.buffer)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** The build's folder for a page: named after the address of the page's own folder. */
export const folderOf = href => "/idbfs/" + md5(new URL(".", href).href.replace(/\/$/, ""));

// The store as the build itself makes it (Emscripten's IDBFS), so whichever comes first, the other finds its own.
const DB = "/idbfs", VERSION = 21, STORE = "FILE_DATA", FOLDER_MODE = 0o40755, FILE_MODE = 0o100666;
const done = ask => new Promise((yes, no) => { ask.onsuccess = () => yes(ask.result); ask.onerror = () => no(ask.error); });

/** Marks everything in SEEN as seen. Never fails or keeps the race waiting: at worst the game shows it. */
export async function markSeen(href = location.href, patience = 2000) {
  const work = async () => {
    const ask = indexedDB.open(DB, VERSION);
    ask.onupgradeneeded = () => {
      if (!ask.result.objectStoreNames.contains(STORE)) ask.result.createObjectStore(STORE).createIndex("timestamp", "timestamp", { unique: false });
    };
    const db = await done(ask);
    try {
      const store = db.transaction(STORE, "readwrite").objectStore(STORE), folder = folderOf(href), path = folder + "/PlayerPrefs";
      const old = await done(store.get(path)), contents = withInts(old?.contents, SEEN), timestamp = new Date();
      if (!contents) return;
      if (!await done(store.getKey(folder))) store.put({ timestamp, mode: FOLDER_MODE }, folder);
      await done(store.put({ mode: FILE_MODE, ...old, timestamp, contents }, path));
    } finally { db.close(); }
  };
  try { await Promise.race([work(), new Promise(yes => setTimeout(yes, patience))]); }
  catch (e) { console.warn("The High Way", e); }
}
