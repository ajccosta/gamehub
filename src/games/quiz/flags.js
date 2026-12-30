// Every flag as a few flat shapes on a 30×20 grid, whatever its real proportions. Drawn by hand for the hub;
// small emblems are simplified, and where a country has a civil flag without its arms that is the one drawn
// (Peru, Bolivia, Costa Rica, Venezuela, Haiti, Guatemala, El Salvador, the Dominican Republic). A new flag is
// one entry, by the country's id in bank/countries.js.
const f = n => +n.toFixed(2);
const rect = (x, y, w, h, c) => `<path d="M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z" fill="${c}"/>`;
const disc = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const path = (d, c) => `<path d="${d}" fill="${c}"/>`;
const line = (d, w, c, more = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${more}/>`;
// Stripes, each a colour or [colour, how wide].
const stripes = (list, across) => {
  const all = list.map(s => [].concat(s)), sum = all.reduce((n, [, w = 1]) => n + w, 0);
  let at = 0;
  return all.map(([c, w = 1]) => { const from = at; at += w; return across(from / sum, w / sum, c); }).join("");
};
const h = (...list) => stripes(list, (at, w, c) => rect(0, at * 20, 30, w * 20, c));
const v = (...list) => stripes(list, (at, w, c) => rect(at * 30, 0, w * 30, 20, c));
// A star of `n` points round (x, y), its inner corners at `k` of the radius, turned by `turn` degrees.
const star = (x, y, r, c, { n = 5, k = .382, turn = 0 } = {}) => path(Array.from({ length: 2 * n }, (_, i) => {
  const a = (i * 180 / n - 90 + turn) * Math.PI / 180, q = i % 2 ? r * k : r;
  return `${i ? "L" : "M"}${f(x + q * Math.cos(a))} ${f(y + q * Math.sin(a))}`;
}).join("") + "z", c);
// A crescent: a disc with another cut out of it, the horns toward `dir` (1 right, -1 left).
const moon = (x, y, r, c, back, { dx = .25, k = .8 } = {}) => disc(x, y, r, c) + disc(f(x + r * dx), y, f(r * k), back);
const hoist = (w, c) => path(`M0 0L${w} 10L0 20z`, c);
const cross = (x, w, c) => rect(x - w / 2, 0, w, 20, c) + rect(0, 10 - w / 2, 30, w, c);
const nordic = (back, c, inner) => rect(0, 0, 30, 20, back) + cross(10.5, 4, c) + (inner ? cross(10.5, 2, inner) : "");
const all = c => rect(0, 0, 30, 20, c);
const ring = (x, y, r, w, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const around = (n, r, x, y, make) => Array.from({ length: n }, (_, i) => { const a = (i * 360 / n - 90) * Math.PI / 180; return make(x + r * Math.cos(a), y + r * Math.sin(a), i * 360 / n); }).join("");
const inside = (x, y, s, art) => `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`;
// The Union Jack in a box of 30×20, clipped by the flag's own edge or its corner.
const union = `<path d="M0 0h30v20H0z" fill="#012169"/>${line("M0 0L30 20M30 0L0 20", 4, "#fff")}<path d="M0 0L15 10L0 20M30 0L15 10L30 20" fill="none" stroke="#c8102e" stroke-width="1.4"/>${cross(15, 6.4, "#fff")}${cross(15, 3.8, "#c8102e")}`;
const jack = `<svg x="0" y="0" width="15" height="10" viewBox="0 0 30 20">${union}</svg>`;
const southern = (c, edge) => [[22.5, 3.6], [19.6, 8.4], [25.2, 7.4], [22.5, 15.4]].map(([x, y]) => (edge ? star(x, y, 1.75, edge) : "") + star(x, y, edge ? 1.2 : 1.6, c, edge ? {} : { n: 7, k: .5 })).join("");

const R = "#d22630", W = "#fff", B = "#0b3d91", K = "#111", G = "#0b7a3b", Y = "#fcd116", SKY = "#5cb6e4", NAVY = "#0a2463";

export const FLAGS = {
  // Europe
  pt: rect(0, 0, 12, 20, "#066b33") + rect(12, 0, 18, 20, R) + disc(12, 10, 4.2, Y) + ring(12, 10, 2.9, .5, "#b8960c") + path("M9.8 7.4h4.4v3.4a2.2 2.2 0 0 1-4.4 0z", R) + path("M10.6 8.2h2.8v2.5a1.4 1.4 0 0 1-2.8 0z", W) + disc(12, 9.2, .4, B) + disc(12, 10.7, .4, B) + disc(11.2, 9.9, .35, B) + disc(12.8, 9.9, .35, B),
  es: h(["#c60b1e", 1], ["#ffc400", 2], ["#c60b1e", 1]) + rect(6.4, 7.6, 4.2, 4, "#c60b1e") + path("M6.4 11.6h4.2a2.1 2.1 0 0 1-4.2 0z", "#c60b1e") + rect(8.5, 7.6, 2.1, 2.2, W) + rect(6.4, 9.8, 2.1, 1.8, Y) + path("M6.6 7.2l-.2-1.6 1.2.7.9-1.1.9 1.1 1.2-.7-.2 1.6z", "#c8940c") + rect(4.7, 7.4, .9, 5.2, "#c9c9c9") + rect(11.4, 7.4, .9, 5.2, "#c9c9c9"),
  fr: v("#0055a4", W, "#ef4135"),
  ad: v(["#10069f", 8], ["#fedd00", 9], ["#d50032", 8]) + path("M11.8 6.6h6.4v4.6c0 2-1.5 3-3.2 3.6-1.7-.6-3.2-1.6-3.2-3.6z", "#c8940c") + rect(12.4, 7.2, 2.4, 3, "#d50032") + rect(15.2, 7.2, 2.4, 3, Y) + rect(12.4, 10.6, 2.4, 2, Y) + rect(15.2, 10.6, 2.4, 2, "#d50032"),
  mc: h("#ce1126", W),
  it: v("#008c45", W, "#cd212a"),
  sm: h(W, "#5eb6e4") + path("M12.6 7.2h4.8v3.4c0 1.8-1 2.6-2.4 3.2-1.4-.6-2.4-1.4-2.4-3.2z", "#5eb6e4") + path("M13 11.4l1-2.6 1 1.4 1-1.4 1 2.6z", W) + path("M13 6.8l-.4-1.9 1.4.7 1-1.3 1 1.3 1.4-.7-.4 1.9z", "#d9a520") + line("M11.6 8c-1 3 .6 5.6 3.4 6.4 2.8-.8 4.4-3.4 3.4-6.4", .8, "#2f7d3a"),
  mt: v(W, "#cf142b") + `<path d="M4 2.6h1.4v2h2V6h-2v2H4V6H2V4.6h2z" fill="#a9acb0"/>`,
  ch: all("#da291c") + rect(13, 4, 4, 12, W) + rect(9, 8, 12, 4, W),
  li: h("#002b7f", "#ce1126") + path("M5 7.6L4.4 4.8l2 1.2L8 3.6 9.6 6l2-1.2-.6 2.8z", Y) + rect(5, 7.8, 6, .9, Y),
  at: h("#ed2939", W, "#ed2939"),
  de: h(K, "#dd0000", "#ffce00"),
  be: v(K, "#fdda24", "#ef3340"),
  nl: h("#ae1c28", W, "#21468b"),
  lu: h("#ef3340", W, "#00a3e0"),
  gb: union,
  ie: v("#169b62", W, "#ff883e"),
  is: nordic("#02529c", W, "#dc1e35"),
  dk: all("#c8102e") + cross(10.5, 3, W),
  no: nordic("#ba0c2f", W, "#00205b"),
  se: all("#006aa7") + cross(10.5, 3.6, "#fecc02"),
  fi: all(W) + cross(10.5, 4.6, "#003580"),
  ee: h("#0072ce", K, W),
  lv: h(["#9e3039", 2], [W, 1], ["#9e3039", 2]),
  lt: h("#fdb913", "#006a44", "#c1272d"),
  pl: h(W, "#dc143c"),
  cz: h(W, "#d7141a") + hoist(15, "#11457e"),
  sk: h(W, "#0b4ea2", "#ee1c25") + path("M5 4.6h8.4v6c0 3-1.8 4.6-4.2 5.8C6.8 15.2 5 13.6 5 10.6z", W) + path("M5.6 5.2h7.2v5.4c0 2.6-1.5 4-3.6 5.1-2.1-1.1-3.6-2.5-3.6-5.1z", "#ee1c25") + rect(8.7, 6, 1, 6.6, W) + rect(7.4, 7.2, 3.6, .9, W) + rect(6.8, 9.2, 4.8, 1, W) + path("M6 12.7c1-1.5 2-1.2 2.2-.4.5-1.3 1.5-1.3 2 0 .2-.8 1.2-1.1 2.2.4-.6 1.4-1.7 2.2-3.2 3-1.5-.8-2.6-1.6-3.2-3z", "#0b4ea2"),
  hu: h("#cd2a3e", W, "#436f4d"),
  si: h(W, "#005da4", "#ed1c24") + path("M5.4 3.6h5v4.6c0 1.6-1.1 2.5-2.5 3.1-1.4-.6-2.5-1.5-2.5-3.1z", "#ed1c24") + path("M5.8 3.9h4.2v4.3c0 1.3-.9 2.1-2.1 2.6-1.2-.5-2.1-1.3-2.1-2.6z", "#005da4") + path("M5.9 8.6l1.1-1.7.4.5.5-1.3.5 1.3.4-.5 1.1 1.7c-.2 1-1 1.7-2 2.1-1-.4-1.8-1.1-2-2.1z", W) + star(7.9, 5.3, .5, Y),
  hr: h("#ff0000", W, "#171796") + (() => { let s = ""; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) s += rect(11.5 + x * 1.4, 6.4 + y * 1.4, 1.4, 1.4, (x + y) % 2 ? W : "#ff0000"); return s; })() + path("M11.5 6.2l.4-1.9 1.5.5 1.6-.8 1.6.8 1.5-.5.4 1.9z", "#3b8fd1"),
  ba: all("#002395") + path("M9 0h16v20z", "#fecb00") + [0, 1, 2, 3, 4, 5, 6].map(i => star(6.6 + i * 2.65, .4 + i * 3.32, 1.3, W)).join(""),
  mk: all("#d20000") + [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const d = a % 90 ? 18.2 : a % 180 ? 15 : 10, w = a % 90 ? 2 : 1.9; return `<path d="M0 0L${-w} ${-d}h${2 * w}z" fill="#ffe600" transform="translate(15 10) rotate(${a % 90 ? (a % 180 === 45 ? a + 11.3 : a - 11.3) : a})"/>`; }).join("") + disc(15, 10, 3.5, "#d20000") + disc(15, 10, 2.9, "#ffe600"),
  gr: h("#0d5eaf", W, "#0d5eaf", W, "#0d5eaf", W, "#0d5eaf", W, "#0d5eaf") + rect(0, 0, 11.1, 11.11, "#0d5eaf") + rect(4.44, 0, 2.22, 11.11, W) + rect(0, 4.44, 11.1, 2.22, W),
  bg: h(W, "#00966e", "#d62612"),
  ro: v("#002b7f", "#fcd116", "#ce1126"),
  ua: h("#0057b7", "#ffd700"),
  ru: h(W, "#0039a6", "#d52b1e"),
  // Asia
  tr: all("#e30a17") + moon(10.5, 10, 5, W, "#e30a17", { dx: .25, k: .8 }) + star(16.3, 10, 2.5, W, { turn: -90 }),
  ge: all(W) + cross(15, 4, "#ff0000") + [[6.5, 4], [23.5, 4], [6.5, 16], [23.5, 16]].map(([x, y]) => rect(x - .5, y - 2, 1, 4, "#ff0000") + rect(x - 2, y - .5, 4, 1, "#ff0000")).join(""),
  am: h("#d90012", "#0033a0", "#f2a800"),
  az: h("#00b5e2", "#ef3340", "#509e2f") + moon(14, 10, 2.9, W, "#ef3340", { dx: .28, k: .84 }) + star(17.3, 10, 1.5, W, { n: 8, k: .55 }),
  sy: h("#007a3d", W, K) + [7.5, 15, 22.5].map(x => star(x, 10, 2.2, "#ce1126")).join(""),
  lb: h(["#ed1c24", 1], [W, 2], ["#ed1c24", 1]) + path("M15 5.3l2 2.2h-.9l2.4 2.2h-1.2l2.9 2.5h-4.4v2.3h-1.6v-2.3H9.8l2.9-2.5h-1.2l2.4-2.2H13z", "#00a651"),
  jo: h(K, W, "#007a3d") + hoist(15, "#ce1126") + star(5, 10, 1.6, W, { n: 7, k: .5 }),
  ir: h("#239f40", W, "#da0000") + line("M13.2 7.9c-1.5 1.7-1 4 1.1 4.6M16.8 7.9c1.5 1.7 1 4-1.1 4.6M15 7.8v5", .7, "#da0000"),
  kw: h("#007a3d", W, "#ce1126") + path("M0 0l7.5 6.67v6.66L0 20z", K),
  bh: all(W) + path("M30 0H9l5 2-5 2 5 2-5 2 5 2-5 2 5 2-5 2 5 2-5 2h21z", "#ce1126"),
  qa: all(W) + path("M30 0H9l3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11 3 1.11-3 1.11h21z", "#8a1538"),
  ae: h("#00843d", W, K) + rect(0, 0, 7.5, 20, "#ff0000"),
  ye: h("#ce1126", W, K),
  pk: all("#01411c") + rect(0, 0, 7.5, 20, W) + `<g transform="rotate(-40 18.75 10)">${moon(18.75, 10, 5, W, "#01411c", { dx: .3, k: .88 })}</g>` + star(21.3, 7.4, 1.7, W, { turn: 50 }),
  in: h("#ff9933", W, "#138808") + ring(15, 10, 2.6, .5, "#000080") + around(12, 1.3, 15, 10, (x, y, a) => `<path d="M0-2.5V2.5" stroke="#000080" stroke-width=".22" transform="translate(15 10) rotate(${f(a / 2)})"/>`) + disc(15, 10, .5, "#000080"),
  np: all("#e9edf2") + path("M8 1l13.5 9H12.2l9.3 8.5H8z", "#003893") + path("M9 3l9.2 6.2H9.7l9.2 8.3H9z", "#dc143c") + path("M10.2 6.3a2.3 2.3 0 0 0 4.2 0 2.3 2 0 0 1-4.2 0z", W) + star(12.3, 6.3, .9, W, { n: 8, k: .6 }) + star(12.3, 13.7, 2, W, { n: 12, k: .6 }),
  bd: all("#006a4e") + disc(13.5, 10, 6, "#f42a41"),
  mv: all("#d21034") + rect(5, 5, 20, 10, "#007e3a") + `<g transform="translate(30 0) scale(-1 1)">${moon(14.3, 10, 3.3, W, "#007e3a", { dx: .3, k: .92 })}</g>`,
  uz: h(["#0099b5", 6], ["#ce1126", .4], [W, 6], ["#ce1126", .4], ["#1eb53a", 6]) + moon(4.6, 3.2, 2.2, W, "#0099b5", { dx: .3, k: .88 }) + [[12, 1], [9.9, 2], [7.8, 3]].flatMap(([x0, n], row) => Array.from({ length: n + 2 }, (_, i) => star(14 - i * 1.7, 1.3 + row * 1.8, .65, W))).join(""),
  kg: all("#e8112d") + star(15, 10, 6, "#ffef00", { n: 20, k: .74 }) + disc(15, 10, 3.5, "#e8112d") + disc(15, 10, 2.9, "#ffef00") + line("M12.6 8.6q2.6 1.2 4.9 3.1M12.2 9.8q2.4 1 4.3 2.7M17.4 8.6q-2.6 1.2-4.9 3.1M17.8 9.8q-2.4 1-4.3 2.7", .4, "#e8112d"),
  cn: all("#ee1c25") + star(5, 5, 3, "#ffff00") + [[10, 2, 23], [12, 4, 46], [12, 7, 70], [10, 9, 20]].map(([x, y, turn]) => star(x, y, 1, "#ffff00", { turn })).join(""),
  kp: h(["#024fa2", 6], [W, 1], ["#ed1c27", 22], [W, 1], ["#024fa2", 6]) + disc(10, 10, 4.2, W) + star(10, 10, 4.1, "#ed1c27"),
  kr: all(W) + `<g transform="rotate(34 15 10)">${disc(15, 10, 5, "#0047a0")}${path("M10 10a5 5 0 0 1 10 0a2.5 2.5 0 0 1-5 0a2.5 2.5 0 0 0-5 0z", "#cd2e3a")}</g>` + [[6.5, 4.3, -56, [1, 1, 1]], [23.5, 4.3, 56, [0, 1, 0]], [6.5, 15.7, 56, [1, 0, 1]], [23.5, 15.7, -56, [0, 0, 0]]].map(([x, y, a, bars]) => `<g transform="translate(${x} ${y}) rotate(${a})">${bars.map((b, i) => b ? rect(-2.5, -1.7 + i * 1.2, 5, .85, K) : rect(-2.5, -1.7 + i * 1.2, 2.2, .85, K) + rect(.3, -1.7 + i * 1.2, 2.2, .85, K)).join("")}</g>`).join(""),
  jp: all(W) + disc(15, 10, 6, "#bc002d"),
  mm: h("#fecb00", "#34b233", "#ea2839") + star(15, 10.8, 7, W),
  th: h(["#a51931", 1], [W, 1], ["#2d2a4a", 2], [W, 1], ["#a51931", 1]),
  la: h(["#ce1126", 1], ["#002868", 2], ["#ce1126", 1]) + disc(15, 10, 4, W),
  vn: all("#da251d") + star(15, 10.4, 6, "#ffff00"),
  my: h(...Array.from({ length: 14 }, (_, i) => i % 2 ? W : "#cc0001")) + rect(0, 0, 15, 11.43, "#010066") + moon(6.3, 5.7, 4, "#ffcc00", "#010066", { dx: .22, k: .88 }) + star(9.6, 5.7, 2.8, "#ffcc00", { n: 14, k: .55 }),
  sg: h("#ef3340", W) + moon(6, 5, 3.6, W, "#ef3340", { dx: .36, k: .95 }) + around(5, 1.9, 9.2, 5, (x, y) => star(x, y, .75, W)),
  id: h("#ce1126", W),
  tl: all("#dc241f") + path("M0 0l15 10L0 20z", "#ffc726") + path("M0 0l10 10L0 20z", K) + star(3.6, 10, 2.7, W, { turn: -20 }),
  ph: h("#0038a8", "#ce1126") + path("M0 0l17.3 10L0 20z", W) + star(5.8, 10, 3.4, "#fcd116", { n: 8, k: .5 }) + star(1.5, 2.6, 1.1, "#fcd116", { turn: 20 }) + star(1.5, 17.4, 1.1, "#fcd116", { turn: -20 }) + star(14.8, 10, 1.1, "#fcd116", { turn: 90 }),
  // Africa
  ma: all("#c1272d") + `<g fill="none" stroke="#006233" stroke-width=".9" stroke-linejoin="round"><path d="M15 4.8l3.2 9.7-8.3-6h10.2l-8.3 6z"/></g>`,
  dz: v("#006233", W) + moon(14.5, 10, 5, "#d21034", W, { dx: .2, k: .8 }) + star(16.6, 10, 2.4, "#d21034", { turn: -90 }),
  tn: all("#e70013") + disc(15, 10, 5, W) + moon(14.9, 10, 3.7, "#e70013", W, { dx: .28, k: .8 }) + star(16.3, 10, 2.2, "#e70013", { turn: -90 }),
  ly: h(["#e70013", 1], [K, 2], ["#239e46", 1]) + moon(14.3, 10, 2.6, W, K, { dx: .26, k: .8 }) + star(17, 10, 1.3, W, { turn: -90 }),
  sd: h("#d21034", W, K) + hoist(10, "#007229"),
  ss: h([K, 6], [W, 1], ["#da121a", 6], [W, 1], ["#078930", 6]) + hoist(14, "#0f47af") + star(4.9, 10, 3, "#fcdd09", { turn: 18 }),
  dj: h("#6ab2e7", "#12ad2b") + hoist(15, W) + star(5, 10, 2.4, "#d7141a"),
  et: h("#078930", "#fcdd09", "#da121a") + disc(15, 10, 5, "#0f47af") + line("M15 6.3l2.2 6.8-5.8-4.2h7.2l-5.8 4.2z", .6, "#fcdd09"),
  so: all("#4189dd") + star(15, 10.3, 5, W),
  ke: h([K, 6], [W, 1], ["#b00", 6], [W, 1], ["#060", 6]) + line("M11 4l8 12M19 4l-8 12", .7, W) + path("M15 4.5c3.2 2.6 3.2 8.4 0 11-3.2-2.6-3.2-8.4 0-11z", "#b00") + path("M12.8 7.5c.9 1.6.9 3.4 0 5-.7-1.6-.7-3.4 0-5zM17.2 7.5c-.9 1.6-.9 3.4 0 5 .7-1.6.7-3.4 0-5z", K) + `<ellipse cx="15" cy="10" rx=".8" ry="1.6" fill="#fff"/>`,
  rw: h(["#00a1de", 2], ["#fad201", 1], ["#20603d", 1]) + star(24, 4.9, 3, "#fad201", { n: 24, k: .6 }),
  bi: all(W) + path("M0 0h30L15 10z", "#ce1126") + path("M0 20h30L15 10z", "#ce1126") + path("M0 0v20l15-10z", "#1eb53a") + path("M30 0v20L15 10z", "#1eb53a") + line("M0 0L30 20M30 0L0 20", 2.6, W) + disc(15, 10, 5.2, W) + [[15, 7.4], [12.8, 11.6], [17.2, 11.6]].map(([x, y]) => star(x, y, 1.5, "#1eb53a", { n: 6, k: .58 }) + star(x, y, 1.15, "#ce1126", { n: 6, k: .58 })).join(""),
  tz: path("M0 0h30L0 20z", "#1eb53a") + path("M30 0v20H0z", "#00a3dd") + line("M-2 21.3L32-1.3", 7.2, "#fcd116") + line("M-2 21.3L32-1.3", 5, K),
  bw: h(["#75aadb", 9], [W, 1], [K, 4], [W, 1], ["#75aadb", 9]),
  na: path("M0 0h30L0 20z", "#003580") + path("M30 0v20H0z", "#009543") + line("M-2 21.3L32-1.3", 7.4, W) + line("M-2 21.3L32-1.3", 5.4, "#d21034") + star(6, 5.2, 3.5, "#ffce00", { n: 12, k: .66 }) + ring(6, 5.2, 2, .35, "#003580"),
  za: h("#de3831", "#002395") + line("M-1-1L13 10H31M-1 21L13 10", 6.7, W) + line("M-1-1L13 10H31M-1 21L13 10", 4, "#007a4d") + path("M0 3.2L9.2 10L0 16.8z", "#ffb612") + path("M0 5L6.8 10L0 15z", K),
  cd: all("#007fff") + line("M-2 21.3L32-1.3", 5.8, "#f7d618") + line("M-2 21.3L32-1.3", 3.8, "#ce1021") + star(5.2, 5, 3.7, "#f7d618"),
  cg: path("M0 0h20L0 20z", "#009543") + path("M30 0v20H10z", "#dc241f") + path("M20 0h10L10 20H0z", "#fbde4a"),
  ga: h("#009e60", "#fcd116", "#3a75c4"),
  st: h(["#12ad2b", 2], ["#ffce00", 3], ["#12ad2b", 2]) + hoist(7.5, "#d21034") + star(14, 10.2, 2.2, K) + star(22.5, 10.2, 2.2, K),
  cm: v("#007a5e", "#ce1126", "#fcd116") + star(15, 10.2, 2.8, "#fcd116"),
  cf: h("#003082", W, "#289728", "#ffce00") + rect(12.5, 0, 5, 20, "#d21034") + star(5, 2.6, 2, "#ffce00"),
  td: v("#002664", "#fecb00", "#c60c30"),
  ne: h("#e05206", W, "#0db02b") + disc(15, 10, 2.6, "#e05206"),
  ng: v("#008751", W, "#008751"),
  bj: h("#fcd116", "#e8112d") + rect(0, 0, 12, 20, "#008751"),
  tg: h("#006a4e", "#ffce00", "#006a4e", "#ffce00", "#006a4e") + rect(0, 0, 12, 12, "#d21034") + star(6, 6.3, 4, W),
  gh: h("#ce1126", "#fcd116", "#006b3f") + star(15, 10.3, 3.6, K),
  ci: v("#ff8200", W, "#009a44"),
  bf: h("#ef2b2d", "#009e49") + star(15, 10.3, 3.6, "#fcd116"),
  ml: v("#14b53a", "#fcd116", "#ce1126"),
  mr: h(["#d01c1f", 1], ["#00a95c", 3], ["#d01c1f", 1]) + path("M8.5 7.5a6.6 6.6 0 0 0 13 0 7.6 6.2 0 0 1-13 0z", "#ffd700") + star(15, 7.3, 2.2, "#ffd700"),
  sn: v("#00853f", "#fdef42", "#e31b23") + star(15, 10.3, 3.2, "#00853f"),
  gm: h(["#ce1126", 6], [W, 1], ["#0c1c8c", 4], [W, 1], ["#3a7728", 6]),
  gw: rect(0, 0, 10, 20, "#ce1126") + rect(10, 0, 20, 10, "#fcd116") + rect(10, 10, 20, 10, "#009e49") + star(5, 10.3, 3, K),
  gn: v("#ce1126", "#fcd116", "#009460"),
  sl: h("#1eb53a", W, "#0072c6"),
  lr: h(...Array.from({ length: 11 }, (_, i) => i % 2 ? W : "#bf0a30")) + rect(0, 0, 9.09, 9.09, "#002868") + star(4.55, 4.8, 3, W),
  cv: h(["#003893", 6], [W, 1], ["#cf2027", 1], [W, 1], ["#003893", 3]) + around(10, 4, 11.2, 12.5, (x, y) => star(f(x), f(y), 1, "#f7d116")),
  mg: rect(0, 0, 10, 20, W) + rect(10, 0, 20, 10, "#fc3d32") + rect(10, 10, 20, 10, "#007e3a"),
  mu: h("#ea2839", "#1a206d", "#ffd500", "#00a551"),
  sc: all(W) + path("M0 20V0h10z", "#003f87") + path("M0 20L10 0h10z", "#fcd856") + path("M0 20L20 0h10v6.67z", "#d62828") + path("M0 20L30 6.67v6.66z", W) + path("M0 20l30-6.67V20z", "#007a3d"),
  km: h("#ffc61e", W, "#ce1126", "#3a75c4") + hoist(14, "#3d8e33") + moon(4.6, 10, 3.5, W, "#3d8e33", { dx: .35, k: .95 }) + [7.3, 9.1, 10.9, 12.7].map(y => star(6, y, .75, W)).join(""),
  // North and Central America
  ca: v(["#d80621", 1], [W, 2], ["#d80621", 1]) + path("M15 3.3l-1.2 2.3c-.2.3-.4.2-.7.1l-1-.5.7 3.9c.1.6-.3.6-.5.3l-1.7-1.9-.3 1c0 .1-.2.2-.4.2l-2.2-.5.6 2.1c.1.4.2.6-.1.7l-.8.4 3.8 3c.2.1.2.3.2.5l-.4 1.1 3.8-.6c.2 0 .3.1.3.2l-.2 3h.9l-.2-3c0-.1.1-.2.3-.2l3.8.6-.4-1.1c0-.2 0-.4.2-.5l3.8-3-.8-.4c-.3-.1-.2-.3-.1-.7l.6-2.1-2.2.5c-.2 0-.4-.1-.4-.2l-.3-1-1.7 1.9c-.2.3-.6.3-.5-.3l.7-3.9-1 .5c-.3.1-.5.2-.7-.1z", "#d80621"),
  us: h(...Array.from({ length: 13 }, (_, i) => i % 2 ? W : "#b22234")) + rect(0, 0, 12.5, 10.77, "#3c3b6e") + Array.from({ length: 9 }, (_, y) => Array.from({ length: y % 2 ? 5 : 6 }, (_, x) => star(1.1 + x * 2.06 + (y % 2 ? 1.03 : 0), 1.15 + y * 1.07, .55, W)).join("")).join(""),
  mx: v("#006341", W, "#c8102e") + path("M12.6 9.6c.3-2 1.8-3 3.4-2.5l1-.4-.3 1c.8 1.4.6 3-.6 4.1l-2.3.4c-1.3-.4-1.6-1.5-1.2-2.6z", "#8a5a2b") + line("M12 11.6c.8 1.9 5.2 1.9 6 0", .8, "#4f9a3c") + rect(13.6, 12, 2.8, .8, "#3a9ab5"),
  gt: v("#4997d0", W, "#4997d0"),
  sv: h("#0f47af", W, "#0f47af"),
  hn: h("#00bce4", W, "#00bce4") + [[15, 10], [11, 8.5], [11, 11.5], [19, 8.5], [19, 11.5]].map(([x, y]) => star(x, y, 1.1, "#00bce4")).join(""),
  ni: h("#0067c6", W, "#0067c6") + ring(15, 10, 2.6, .4, "#c8a600") + path("M15 8l1.9 3.3h-3.8z", "#7fb8e0") + path("M13.7 10.3h2.6l.6 1h-3.8z", "#2f8f4e"),
  cr: h(["#002b7f", 1], [W, 1], ["#ce1126", 2], [W, 1], ["#002b7f", 1]),
  pa: all(W) + rect(15, 0, 15, 10, "#da121a") + rect(0, 10, 15, 10, "#072357") + star(7.5, 5.2, 2.8, "#072357") + star(22.5, 15.2, 2.8, "#da121a"),
  cu: h("#002a8f", W, "#002a8f", W, "#002a8f") + hoist(15, "#cf142b") + star(5, 10, 3, W),
  jm: all("#009b3a") + path("M0 0v20l15-10zM30 0v20L15 10z", K) + line("M0 0L30 20M30 0L0 20", 3.3, "#fed100"),
  ht: h("#00209f", "#d21034"),
  do: all(W) + rect(0, 0, 13, 8, "#002d62") + rect(17, 0, 13, 8, "#ce1126") + rect(0, 12, 13, 8, "#ce1126") + rect(17, 12, 13, 8, "#002d62"),
  bs: h("#00778b", "#ffc72c", "#00778b") + hoist(13, K),
  bb: v("#00267f", "#ffc726", "#00267f") + path("M15 4.5l1 2.3-.4 0v4.4h2c.5-1.6.6-3.3.2-4.9l2.2-1.3c-.8 1.3-1.2 4-1.1 7h-3.3v3.5h-1.2V12h-3.3c.1-3-.3-5.7-1.1-7l2.2 1.3c-.4 1.6-.3 3.3.2 4.9h2V6.8H14z", K),
  tt: all("#da1a35") + line("M1.5-1.5L28.5 21.5", 6.6, W) + line("M1.5-1.5L28.5 21.5", 4.6, K),
  lc: all("#66ccff") + path("M15 2.5l6.5 15h-13z", W) + path("M15 4.3l5.7 13.2H9.3z", K) + path("M15 10l6.5 7.5h-13z", "#fcd116"),
  vc: v(["#0072c6", 1], ["#fcd116", 2], ["#009e60", 1]) + [[12.3, 7.2], [17.7, 7.2], [15, 12.3]].map(([x, y]) => path(`M${x} ${f(y - 3)}l2 3-2 3-2-3z`, "#009e60")).join(""),
  ag: all("#ce1126") + path("M0 0h30L15 20z", K) + path("M4.8 6.4h20.4L22 10.67H8z", "#0072c6") + path("M8 10.67h14L15 20z", W) + path("M8.8 6.4l1.9-.9-1-1.8 2.1.3.1-2.1 1.7 1.2L15 1.4l1.4 1.7 1.7-1.2.1 2.1 2.1-.3-1 1.8 1.9.9z", "#fcd116"),
  kn: path("M0 0h30L0 20z", "#009e49") + path("M30 0v20H0z", "#ce1126") + line("M-2 21.3L32-1.3", 7.6, "#fcd116") + line("M-2 21.3L32-1.3", 5.6, K) + star(10, 13.5, 2.2, W, { turn: -20 }) + star(20, 6.8, 2.2, W, { turn: -20 }),
  // South America
  co: h(["#fcd116", 2], ["#003893", 1], ["#ce1126", 1]),
  ve: h("#ffcc00", "#00247d", "#cf142b") + [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = (-170 + i * 160 / 7) * Math.PI / 180; return star(f(15 + 5.5 * Math.cos(a)), f(13 + 5.5 * Math.sin(a)), .85, W); }).join(""),
  gy: all("#009e49") + path("M0 0l30 10L0 20z", W) + path("M0 .9L27.3 10L0 19.1z", "#fcd116") + path("M0 0l15 10L0 20z", K) + path("M0 1.2L13.2 10L0 18.8z", "#ce1126"),
  sr: h(["#377e3f", 2], [W, 1], ["#b40a2d", 4], [W, 1], ["#377e3f", 2]) + star(15, 10.3, 3.6, "#ecc81d"),
  pe: v("#d91023", W, "#d91023"),
  bo: h("#d52b1e", "#f9e300", "#007934"),
  br: all("#009739") + path("M15 2l12.5 8L15 18L2.5 10z", "#fedd00") + disc(15, 10, 4.6, "#012169") + `<path d="M10.6 8.7q5.2-.5 8.7 3" fill="none" stroke="#fff" stroke-width=".9"/>` + [[12.5, 11], [14, 12.6], [16, 12.2], [15.3, 13.6], [17.3, 13], [13, 9.9], [16, 8.2]].map(([x, y]) => disc(x, y, .27, W)).join(""),
  py: h("#d52b1e", W, "#0038a8") + ring(15, 10, 2.2, .5, "#3a8f4b") + star(15, 10.1, 1, "#fcd116"),
  uy: h(W, "#0038a8", W, "#0038a8", W, "#0038a8", W, "#0038a8", W) + rect(0, 0, 11.11, 11.11, W) + star(5.5, 5.5, 4.2, "#fcd116", { n: 16, k: .55 }) + disc(5.5, 5.5, 2, "#e0ac12"),
  ar: h("#74acdf", W, "#74acdf") + star(15, 10, 2.9, "#f6b40e", { n: 16, k: .6 }) + disc(15, 10, 1.4, "#e09a10"),
  cl: h(W, "#d52b1e") + rect(0, 0, 10, 10, "#0039a6") + star(5, 5.2, 2.7, W),
  // Oceania
  au: all("#012169") + jack + star(7.5, 15, 2.6, W, { n: 7, k: .5 }) + southern(W) + star(24.3, 10.9, .9, W),
  nz: all("#012169") + jack + southern("#cc142b", W),
  sb: path("M0 0h30L0 20z", "#0051ba") + path("M30 0v20H0z", "#215b33") + line("M-2 21.3L32-1.3", 1.5, "#fcd116") + [[3, 2.7], [9, 2.7], [6, 5.3], [3, 7.9], [9, 7.9]].map(([x, y]) => star(x, y, 1.3, W)).join(""),
  ws: all("#ce1126") + rect(0, 0, 15, 10, "#002b7f") + [[7.5, 2.2, 1.3], [5, 4.4, 1.1], [10.2, 3.9, 1.1], [8.7, 5.8, .7], [7.5, 8, 1.4]].map(([x, y, r]) => star(x, y, r, W)).join(""),
  to: all("#c10000") + rect(0, 0, 13, 9, W) + rect(5.5, 1.5, 2, 6, "#c10000") + rect(3.5, 3.5, 6, 2, "#c10000"),
  fm: all("#75b2dd") + [[15, 4], [15, 16], [7.5, 10], [22.5, 10]].map(([x, y], i) => star(x, y, 1.9, W, { turn: [0, 180, -90, 90][i] })).join(""),
  pw: all("#4aadd6") + disc(13, 10, 5.6, "#ffde00"),
  mh: all("#003893") + path("M0 20L30 2v4z", "#dd7500") + path("M0 20L30 6v4.6z", W) + star(6.6, 6, 4.3, W, { n: 24, k: .55 }),
  nr: all("#002b7f") + rect(0, 9.2, 30, 1.6, "#ffc61e") + star(7.5, 14.8, 2.9, W, { n: 12, k: .55 }),
};
// Flags alike enough to be mistaken for each other, on a small screen or for good: never two of a group in one
// question.
export const ALIKE = [
  "td ro ad", "id mc pl sg", "nl lu hr py", "ru sk si", "ie ci", "ml gn sn", "hn sv ni ar gt", "co ve", "au nz", "no is dk", "it mx ie",
  "qa bh", "ye sy sd", "at lv", "lt bo gh et ml", "us lr my", "cu sd", "gb au nz", "bd pw jp", "be ro td", "in ne", "gn ml cm",
  "am co ve", "bg hu it ir", "ht li", "tz na kn sb", "so vn fm", "tn tr", "cm sn", "mr dz pk", "sl uz", "cr th kp gm", "pe ca", "dz pk",
  "nl ru sk si hr", "za ke", "ae kw jo", "jo sd", "gh bf", "cz ph", "bo ml gn", "fr nl", "lv qa", "se ua", "mc pl at", "bj mg gw", "dk ch to",
].map(s => s.split(" "));
export const lookAlike = (a, b) => a !== b && ALIKE.some(g => g.includes(a) && g.includes(b));

// One flag as markup; `cls` is for the view's stylesheet.
// A thin line round it, so that a white part shows on a white button.
const EDGE = `<rect x=".15" y=".15" width="29.7" height="19.7" fill="none" stroke="#1d2433" stroke-opacity=".3" stroke-width=".3"/>`;
export const flagArt = (id, cls = "qz-flag") => `<svg class="${cls}" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[id] || ""}${EDGE}</svg>`;
