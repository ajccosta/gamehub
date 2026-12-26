// QR codes: written by src/qr/encode.js, read back from their modules and from pictures of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, qrSvg } from "../src/qr/encode.js";
import { decode, readImage } from "../src/qr/decode.js";
import { capacity, LEVELS, MAX_VERSION, dataOrder, blocksOf } from "../src/qr/code.js";

const LINK = "https://ajccosta.github.io/gamehub/#K7MPQ";
let seed = 1;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const letters = n => Array.from({ length: n }, () => "ABCDEFGHabcdefgh0123456789-_"[Math.floor(rnd() * 28)]).join("");

// A picture of a code as a camera might take it: turned, leaning away, shaded, blurred and noisy.
function photo(text, { size = 480, scale = .7, turn = 0, lean = 0, shade = 0, noise = 0, blur = 0, level = "M" } = {}) {
  const { size: n, dark } = encode(text, level), all = n + 8, grey = new Float64Array(size * size);
  const cos = Math.cos(turn), sin = Math.sin(turn), SUB = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = 0; k < SUB * SUB; k++) {
      const X = ((x + (k % SUB + .5) / SUB) / size - .5) / scale, Y = ((y + (Math.floor(k / SUB) + .5) / SUB) / size - .5) / scale;
      const z = 1 + lean * Y, px = (X * cos + Y * sin) / z, py = (Y * cos - X * sin) / z;
      const i = Math.floor((px + .5) * all) - 4, j = Math.floor((py + .5) * all) - 4;
      sum += i < -4 || j < -4 || i >= n + 4 || j >= n + 4 ? 110 : i >= 0 && j >= 0 && i < n && j < n && dark[j * n + i] ? 40 : 225;
    }
    grey[y * size + x] = sum / (SUB * SUB) * (1 - shade * x / size) + (rnd() - .5) * noise;
  }
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0, c = 0;
    for (let j = -blur; j <= blur; j++) for (let i = -blur; i <= blur; i++) if (x + i >= 0 && y + j >= 0 && x + i < size && y + j < size) { sum += grey[(y + j) * size + x + i]; c++; }
    data.fill(sum / c, 4 * (y * size + x), 4 * (y * size + x) + 3);
  }
  return { data, width: size, height: size };
}

test("a code reads back in every version and level", () => {
  for (const level of Object.keys(LEVELS)) for (let v = 1; v <= MAX_VERSION; v++) {
    const text = letters(capacity(v, level) - (v < 10 ? 2 : 3)), code = encode(text, level);
    assert.equal(code.size, 17 + 4 * v);
    assert.equal(decode(code), text, `${v}${level}`);
  }
  assert.equal(decode(encode("Olá, João ✓")), "Olá, João ✓");
  assert.throws(() => encode(letters(2000)));
});

test("a damaged code is put right up to its limit, and never read wrong past it", () => {
  const text = letters(80), code = encode(text, "M"), version = (code.size - 17) / 4, order = dataOrder(version);
  const { ecc } = blocksOf(version, "M")[0], count = blocksOf(version, "M").length;
  const spoil = bytes => {
    const dark = code.dark.slice();
    for (let b = 0; b < bytes; b++) for (let i = 0; i < 8; i++) dark[order[b * 8 + i]] ^= 1;
    return { ...code, dark };
  };
  assert.equal(decode(spoil(count * Math.floor(ecc / 2))), text);
  for (let more = 1; more < 12; more++) assert.equal(decode(spoil(count * (Math.floor(ecc / 2) + more))), null);
});

test("numbers and capitals written the short way read too", () => {
  // "HELLO WORLD" at 1-M, the worked example of many a tutorial, made here from its known bytes.
  const words = [0x20, 0x5B, 0x0B, 0x78, 0xD1, 0x72, 0xDC, 0x4D, 0x43, 0x40, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 196, 35, 39, 119, 235, 215, 231, 226, 93, 23];
  const code = encode("x", "M"), order = dataOrder(1), blank = encode("y", "M");
  assert.equal(blank.size, 21);
  // Try the masks until the format of `code` fits the bytes laid under it.
  let read = null;
  for (let mask = 0; mask < 8 && !read; mask++) {
    const dark = code.dark.slice();
    const flips = [(y, x) => (y + x) % 2 === 0, y => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0,
      (y, x) => (y * x) % 2 + (y * x) % 3 === 0, (y, x) => ((y * x) % 2 + (y * x) % 3) % 2 === 0, (y, x) => ((y + x) % 2 + (y * x) % 3) % 2 === 0][mask];
    order.forEach((at, i) => { dark[at] = (words[i >> 3] >> (7 - (i & 7)) & 1) ^ (flips(Math.floor(at / 21), at % 21) ? 1 : 0); });
    read = decode({ size: 21, dark });
  }
  assert.equal(read, "HELLO WORLD");
});

test("pictures: straight, turned, leaning, shaded, blurred, noisy", () => {
  const long = LINK + "." + letters(170);
  for (const text of [LINK, long]) {
    assert.equal(readImage(photo(text)), text, "straight");
    for (let turn = 0; turn < 6.28; turn += .37) assert.equal(readImage(photo(text, { turn, noise: 20 })), text, `turned ${turn}`);
    for (const lean of [-.4, -.2, .2, .4]) for (const turn of [0, .5, 2, 3.9]) assert.equal(readImage(photo(text, { lean, turn, scale: .58, size: 560 })), text, `leaning ${lean}, turned ${turn}`);
    assert.equal(readImage(photo(text, { shade: .6, noise: 15 })), text, "shaded");
    assert.equal(readImage(photo(text, { blur: 1, noise: 30, scale: .8 })), text, "blurred");
  }
  assert.equal(readImage(photo(LINK, { scale: .22, turn: .3 })), LINK, "far away");
  assert.equal(readImage(photo(LINK, { scale: .97 })), LINK, "filling the picture");
});

test("a picture without a code gives nothing", () => {
  const size = 320, data = new Uint8ClampedArray(size * size * 4).map(() => rnd() * 255);
  assert.equal(readImage({ data, width: size, height: size }), null);
  assert.equal(readImage({ data: data.fill(255), width: size, height: size }), null);
  assert.equal(decode({ size: 22, dark: new Uint8Array(484) }), null);
  assert.equal(decode({ size: 21, dark: new Uint8Array(441) }), null);
});

test("the code is drawn dark on light with a border, whatever the theme", () => {
  const svg = qrSvg(LINK);
  assert.match(svg, /^<svg viewBox="-4 -4 (\d+) \1"/);
  assert.ok(svg.includes('fill="#fff"') && !svg.includes(LINK));
});
