// Telhado's pictures: flat shapes in the game's own units, one per thing, used by the fight, the buttons
// and the card icon alike. Each kind of thing is one table, so a new one is one more entry.
import { W, ROOFS, WEAPONS, byId } from "./tables.js";

export const COLORS = {
  ink: "#2b2a33", skin: "#f0c39a", skin2: "#c98d5f", steel: "#5b6472", steel2: "#8f9aa8", wood: "#a86f3d", wood2: "#875530",
  brass: "#f2c14e", tile: "#c8593b", tile2: "#a94630", lime: "#fbf4e6", red: "#d6453c", rope: "#6b6157", tennis: "#d9e84a", cod: "#c9b391", cod2: "#9c8560",
  flash: "#fff2b0", fire: "#f08a24", smoke: "#ffffff", glass: "#7fb0c4", rain: "#cfe4f2",
};
const C = COLORS;

// What's in a hand, seen from the side: the shoulder is at 0,0 and the arm points right, so a grip is about
// x 6 and the end that fires at x 13 (physics.js REACH).
const COD = `<path d="M5 0L2 -2.6L3 0L2 2.6Z" fill="${C.cod2}"/><path d="M4 0Q9 -4.6 16 -.6L16 .8Q9 4.2 4 0Z" fill="${C.cod}"/><path d="M8 -.8L12 -1.4M8 .9L12 1.2" stroke="${C.cod2}" stroke-width=".7"/><circle cx="14" cy="-.6" r=".6" fill="${C.ink}"/>`;
export const HELD = {
  pistol: `<path d="M6 -1h2.6l-.6 4h-2.4Z" fill="${C.wood}"/><path d="M5.4 -2.6h7.6v2.4h-7.6Z" fill="${C.steel}"/>`,
  shotgun: `<path d="M1.5 -.8L6 -2v2.6L2 2.6Z" fill="${C.wood}"/><path d="M5.6 -2.2h8.4v2.8h-8.4Z" fill="${C.steel}"/><path d="M8.4 -.2h3.8v1.8h-3.8Z" fill="${C.wood2}"/>`,
  rifle: `<path d="M.5 -.8L5.6 -1.8v2.4L1 2.6Z" fill="${C.wood}"/><path d="M5 -2h5v2.6h-5Z" fill="${C.wood2}"/><path d="M9 -1.8h8v1.6h-8Z" fill="${C.steel}"/><path d="M6 -4h4.4v1.4h-4.4ZM7.4 -2.8h1.4v1h-1.4Z" fill="${C.ink}"/>`,
  nailer: `<path d="M5.6 0h2.6l-.4 4h-2.6Z" fill="${C.ink}"/><path d="M4.6 -3.4h6.4v4h-6.4Z" fill="${C.brass}"/><path d="M11 -2.4h2.4v2h-2.4Z" fill="${C.steel}"/><path d="M8.6 .6h2.4v3h-2.4Z" fill="${C.steel2}"/>`,
  firework: `<path d="M4 -.5h11v1h-11Z" fill="${C.wood}"/><path d="M8 -2.6h6v3.4h-6Z" fill="${C.red}"/><path d="M10 -2.6h1.6v3.4h-1.6Z" fill="${C.lime}"/><path d="M14 -3.4L17.4 -.9L14 1.6Z" fill="${C.brass}"/>`,
  tennis: `<path d="M3.4 -3h6.6v6h-6.6Z" fill="${C.steel}"/><path d="M10 -3.8h4v7.6h-4Z" fill="${C.steel2}"/><circle cx="6.6" cy="-4.6" r="2.4" fill="${C.tennis}"/>`,
  cod: COD,
};

// What flies, middle at 0,0 and pointing right.
export const SHOTS = {
  bullet: `<path d="M-5 -.7h5v1.4h-5Z" fill="${C.flash}"/><path d="M-1 -1.3h2.2l1.4 1.3l-1.4 1.3h-2.2Z" fill="${C.ink}"/>`,
  pellet: `<circle r="1.3" fill="${C.ink}"/>`,
  nail: `<path d="M-3.4 -1.4h1v2.8h-1ZM-3 -.5h5l1.4 .5l-1.4 .5h-5Z" fill="${C.steel}"/>`,
  firework: `<path d="M-9 -.5h9v1h-9Z" fill="${C.wood}"/><path d="M-4 -2h6v4h-6Z" fill="${C.red}"/><path d="M-2 -2h1.6v4h-1.6Z" fill="${C.lime}"/><path d="M2 -2.7L5.2 0L2 2.7Z" fill="${C.brass}"/><path d="M-9 0l-5 -2l2 2l-2 2Z" fill="${C.fire}"/>`,
  tennis: `<circle r="3.6" fill="${C.tennis}"/><path d="M-2.6 -2.4Q0 0 -2.6 2.4M2.6 -2.4Q0 0 2.6 2.4" fill="none" stroke="${C.lime}" stroke-width=".8"/>`,
  cod: `<g transform="translate(-9.5 0)">${COD}</g>`,
  pot: `<path d="M-1.4 -5Q-4 -9 0 -9.5Q4 -9 1.4 -5Z" fill="#5f9e4a"/><circle cy="-9" r="1.9" fill="${C.red}"/><path d="M-5 -5h10v3h-1l-1 7h-6l-1 -7h-1Z" fill="${C.tile}"/><path d="M-5 -5h10v3h-10Z" fill="${C.tile2}"/>`,
};
export const SPINS = { tennis: 1, cod: 1, pot: 0 };     // drawn turning (1) or upright (0), not pointing where they go

// The outfits, one drawn per round and player: the hat sits on a head of radius 6 round 0,0 looking right.
export const HATS = [
  { id: "cap", skin: C.skin, hat: `<path d="M-6.2 -1.6Q-5.6 -7.4 .4 -7Q5.6 -6.6 6 -2.4L9 -1.4L6 -.8Q0 -2.8 -6.2 -1.6Z" fill="#5d5a52"/><circle cx="-.4" cy="-7" r=".9" fill="${C.ink}"/>` },
  { id: "straw", skin: C.skin2, hat: `<path d="M-4.4 -3Q-4.4 -8.6 0 -8.6Q4.4 -8.6 4.4 -3Z" fill="${C.brass}"/><path d="M-4.5 -4.6h9v1.8h-9Z" fill="${C.red}"/><path d="M-9 -2.9h18v1.7h-18Z" fill="${C.brass}"/>` },
  { id: "bobble", skin: C.skin, hat: `<path d="M-6 -1.8Q-6 -8 0 -8Q6 -8 6 -1.8Z" fill="#3f7f6e"/><path d="M-6.4 -3.2h12.8v2.4h-12.8Z" fill="${C.lime}"/><circle cy="-8.8" r="2.1" fill="${C.lime}"/>` },
  { id: "chef", skin: C.skin, hat: `<path d="M-4.6 -2V-6Q-8 -7.4 -5.6 -10.2Q-3.6 -11.8 -2 -10.6Q0 -13 2.2 -10.6Q4.4 -11.8 5.8 -9.8Q7.4 -7.2 4.6 -6V-2Z" fill="${C.smoke}"/><path d="M-4.6 -4h9.2v2h-9.2Z" fill="#d9dde4"/>` },
  { id: "scarf", skin: C.skin2, hat: `<path d="M5 -3.6Q2 -7.4 -2 -6.6Q-7.4 -5.4 -6.6 1.4Q-7 5 -9.4 6.4L-3.4 5.6Q-4.4 0 5 -3.6Z" fill="#8e4a8f"/><circle cx="-2.4" cy="-4.4" r=".8" fill="${C.lime}"/><circle cx="-5" cy="-.8" r=".8" fill="${C.lime}"/>` },
  { id: "helmet", skin: C.skin, hat: `<path d="M-6.4 -1.4Q-6.4 -7.6 0 -7.6Q6.4 -7.6 6.4 -1.4Z" fill="${C.fire}"/><path d="M-1 -8.4h2v7h-2Z" fill="${C.brass}"/><path d="M-6.8 -2.2h15v1.5h-15Z" fill="${C.fire}"/>` },
];

// A person from the side, looking right, the middle at 0,0, feet at 13 and head round 0,-8. The view moves the
// parts marked with a class; `arm` is where it points (0 straight ahead, up positive).
export const HIP = 4, SOLE = 12.2, HEAD = 6;
export const legs = (a, b, up = 0) => `M-1 ${HIP}L${a} ${SOLE - up}h1.6M1 ${HIP}L${b} ${SOLE}h1.6`;
export function person({ color, hat = 0, weapon = "pistol", head = HEAD, arm = 0 }) {
  const o = HATS[hat] || HATS[0], deg = -arm * 180 / Math.PI;
  return `<path class="tlh-off" d="M0 -2L-5 3" stroke="${color}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    <path class="tlh-legs" d="${legs(-3, 2)}" stroke="${C.ink}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M-3.4 -4.4h6.8l.6 10h-8Z" fill="${color}" stroke="${color}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M-3.9 3.6h7.8v1.6h-7.8Z" fill="${C.ink}"/>
    <g class="tlh-head" transform="translate(0 -8) scale(${head / HEAD})"><circle r="${HEAD}" fill="${o.skin}"/><circle cx="3" cy=".2" r="1" fill="${C.ink}"/><path d="M1.4 -1.9L4.8 -1.1" stroke="${C.ink}" stroke-width=".9"/><path d="M2.4 3.2h2.4" stroke="${C.ink}" stroke-width=".9"/>${o.hat}</g>
    <g class="tlh-arm" transform="translate(0 -2.5) rotate(${deg.toFixed(1)})"><g class="tlh-held">${HELD[weapon]}</g><path d="M0 0H6" stroke="${color}" stroke-width="2.8" stroke-linecap="round"/><circle cx="6.4" r="1.5" fill="${o.skin}"/></g>`;
}

// What the roofs are made of: each draws a box of the rooftop as far as it stands (x..x+w), `b` being its
// entry in tables.js. Windows and stripes keep their places while the ends crumble.
const n1 = v => Math.round(v * 10) / 10;
const DOWN = 900;   // walls go on below the picture, however tall the screen
const rect = (x, y, w, h, fill) => `<path d="M${n1(x)} ${n1(y)}h${n1(w)}v${n1(h)}h${n1(-w)}Z" fill="${fill}"/>`;
function every(b, x, w, step, wide, one) {     // things `wide` wide, a `step` apart, those that fit in x..x+w
  const n = Math.max(1, Math.floor(b.w / step)), gap = b.w / n;
  let out = "";
  for (let i = 0; i < n; i++) { const mid = b.x + gap * (i + .5); if (mid - wide / 2 >= x && mid + wide / 2 <= x + w) out += one(mid, i); }
  return out;
}
export const LOOKS = {
  wall(b, x, w) {
    let out = rect(x, b.y, w, DOWN, b.wall);
    for (let y = b.y + 19; y < b.y + 420; y += 40) out += every(b, x, w, 32, 14, (m, i) => rect(m - 7, y - 1.5, 14, 22, C.lime) + rect(m - 5, y, 10, 18, (i * 7 + y) % 3 < 1 ? C.brass : C.glass) + rect(m - .6, y, 1.2, 18, C.lime));
    return out + rect(x, b.y + 4, w, 3, "#0000001f") + rect(x - 2, b.y, w + 4, 4.5, C.tile);
  },
  tiles(b, x, w) {
    return rect(x, b.y, w, b.h, C.tile) + every(b, x, w, 9, 1.4, m => rect(m - .7, b.y + 3, 1.4, b.h - 3, C.tile2)) + rect(x, b.y, w, 3, C.tile2);
  },
  chimney(b, x, w) {
    return rect(x, b.y, w, b.h, C.lime) + rect(x - 1.5, b.y, w + 3, 3.5, C.tile) + every(b, x, w, 5, 2, m => rect(m - 1, b.y + 7, 2, 7, C.ink)) + rect(x, b.y + 18, w, 2, "#3f78b5");
  },
  plank(b, x, w) {
    const ropes = b.ropes ? [b.x + 8, b.x + b.w - 8].filter(m => m > x && m < x + w).map(m => rect(m - .6, b.y - DOWN, 1.2, DOWN, C.rope) + `<circle cx="${m}" cy="${b.y + 2}" r="2.2" fill="${C.steel}"/>`).join("") : "";
    return ropes + rect(x, b.y, w, b.h, C.wood) + rect(x, b.y + b.h - 2, w, 2, C.wood2) + every(b, x, w, 17, 1.2, m => rect(m - .6, b.y, 1.2, b.h, C.wood2));
  },
  awning(b, x, w) {
    const n = Math.round(b.w / 5.5), k = b.w / n;
    let out = "";
    for (let i = 0; i < n; i++) if (b.x + i * k >= x - .1 && b.x + (i + 1) * k <= x + w + .1) {
      const l = n1(b.x + i * k);
      out += `<path d="M${l} ${b.y}h${n1(k)}v8a${n1(k / 2)} ${n1(k / 2)} 0 0 1 ${n1(-k)} 0Z" fill="${i % 2 ? C.lime : C.red}"/>`;
    }
    return out;
  },
};

// A fixed number from 0 to 1 for each i, with no pattern to the eye.
const scatter = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };

// The skies, one drawn per round: flat bands from the top down, a sun or moon, and the town behind.
export const SKIES = [
  { id: "day", bands: ["#8fcdea", "#a6d8ee", "#c0e4f1"], disc: "#fff3bf", far: "#9fc4d6", near: "#86adc3" },
  { id: "sunset", bands: ["#f0a878", "#f5bc8a", "#fad2a2"], disc: "#fff0c4", far: "#d9907c", near: "#bf7570" },
  { id: "dawn", bands: ["#c9b8e0", "#dcc6e2", "#f0d5de"], disc: "#fdf0e0", far: "#b09cc8", near: "#957fb2" },
  { id: "night", bands: ["#27315c", "#2f3b6b", "#3a487c"], disc: "#f2ecd2", far: "#222b50", near: "#1b2242", stars: true },
];
const SPAN = 700;       // how far the picture goes on either side of the middle, for wide screens
export function sky(n, moon) {
  const s = SKIES[n] || SKIES[0], l = W / 2 - SPAN, w = SPAN * 2;
  const town = (base, step, high, fill, seed) => {
    let out = "";
    for (let i = 0, x = l; x < l + w; i++) {
      const wide = step * (.7 + (i * seed % 7) / 10), y = base - high * ((i * seed * 3 + 2) % 5) / 5;
      out += `M${n1(x)} ${DOWN}V${n1(y)}` + (i * seed % 3 ? `L${n1(x + wide / 2)} ${n1(y - wide * .28)}L${n1(x + wide)} ${n1(y)}` : `H${n1(x + wide)}`) + `V${DOWN}Z`;
      x += wide;
    }
    return `<path d="${out}" fill="${fill}"/>`;
  };
  let stars = "";
  if (s.stars) for (let i = 0; i < 60; i++) stars += `<circle cx="${n1(l + scatter(i) * 1400)}" cy="${n1(-150 + scatter(i + 99) * 240)}" r="${i % 3 ? .7 : 1.1}" fill="${s.disc}"/>`;
  return rect(l, -DOWN, w, DOWN * 2, s.bands[0]) + rect(l, 20, w, DOWN, s.bands[1]) + rect(l, 65, w, DOWN, s.bands[2]) + stars
    + `<circle cx="222" cy="32" r="${moon ? 27 : 12}" fill="${s.disc}"/>` + (moon ? `<circle cx="214" cy="26" r="5" fill="#00000014"/><circle cx="230" cy="40" r="7" fill="#00000014"/><circle cx="232" cy="22" r="3" fill="#00000014"/>` : "")
    + town(112, 34, 34, s.far, 5) + town(146, 44, 30, s.near, 4);
}

// What just happened, by kind (physics.js fx): e is the event, k how far through its show it is, 0..1.
const star = (r, n, fill) => `<path d="${Array.from({ length: n * 2 }, (_, i) => { const a = i * Math.PI / n, d = i % 2 ? r * .45 : r; return `${i ? "L" : "M"}${n1(Math.cos(a) * d)} ${n1(Math.sin(a) * d)}`; }).join("")}Z" fill="${fill}"/>`;
const puffs = (k, n, wide, r, fill) => Array.from({ length: n }, (_, i) => `<circle cx="${n1((i / (n - 1) - .5) * wide * (.5 + k))}" cy="${n1(-k * 4 * (1 + i % 2))}" r="${n1(r * (1 - k))}" fill="${fill}"/>`).join("");
export const EFFECTS = {
  shot: { ms: 110, draw: (k, e) => e.w === "cod" ? "" : `<g transform="rotate(${n1(Math.atan2(e.b, e.a) * 180 / Math.PI)}) translate(3 0)">${star(5.5 * (1 - k * .5), 5, C.flash)}</g>` },
  hit: { ms: 220, draw: (k, e) => star((e.head ? 9 : 7) * (.6 + k * .7), 6, C.smoke) + star((e.head ? 6 : 4.5) * (.6 + k * .5), 6, e.head ? C.red : C.fire) },
  jump: { ms: 260, draw: k => puffs(k, 3, 12, 2.4, C.smoke) },
  land: { ms: 260, draw: k => puffs(k, 4, 18, 2.2, C.smoke) },
  spring: { ms: 260, draw: k => puffs(k, 5, 22, 2, C.lime) },
  chip: { ms: 240, draw: k => puffs(k, 3, 8, 2, C.lime) },
  bounce: { ms: 160, draw: k => `<circle r="${n1(3 + k * 5)}" fill="none" stroke="${C.smoke}" stroke-width="${n1(1.6 * (1 - k))}"/>` },
  blast: { ms: 420, draw: (k, e) => `<circle r="${n1(e.r * (.35 + k * .65))}" fill="none" stroke="${C.fire}" stroke-width="${n1(5 * (1 - k))}"/>` + [C.red, C.brass, C.lime].map((c, j) => Array.from({ length: 6 }, (_, i) => { const a = (i + j / 3) * Math.PI / 3, d = e.r * (.2 + k * (.8 - j * .15)); return `<circle cx="${n1(Math.cos(a) * d)}" cy="${n1(Math.sin(a) * d)}" r="${n1(2.6 * (1 - k))}" fill="${c}"/>`; }).join("")).join("") },
};

// The buttons' pictures: a jump is somebody's legs leaving the ground, shooting is the weapon itself.
export const jumpIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L20 11H15V16H9V11H4Z" fill="currentColor"/><path d="M4 19.5h16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
export const weaponIcon = id => `<svg viewBox="0 -7.4 17.6 12.4" aria-hidden="true">${HELD[id]}</svg>`;

// The rooftop as it stands, for pictures that don't move.
export const roofArt = r => r.boxes.map(b => LOOKS[b.look](b, b.x, b.w)).join("");

const fighter = (x, y, tilt, face, o) => `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${face} 1)">${person(o)}</g>`;
const alley = byId(ROOFS, "alley"), gun = byId(WEAPONS, "pistol");
// The card icon: two people over the alley, one leaping and shooting, the other hit and going over the edge.
export const icon = `<svg viewBox="66 40 128 96" aria-hidden="true"><defs><clipPath id="tlh-card"><rect x="66" y="40" width="128" height="96" rx="8"/></clipPath></defs><g clip-path="url(#tlh-card)">
  ${sky(1)}${roofArt(alley)}
  ${fighter(94, 78, -14, 1, { color: "#2f7de1", hat: 0, weapon: gun.id, arm: 0 })}
  ${fighter(166, 92, 32, -1, { color: "#e8473f", hat: 1, weapon: "cod", arm: 1.1 })}
  <g transform="translate(134 78)">${SHOTS[gun.shot]}</g><g transform="translate(156 84)">${EFFECTS.hit.draw(.4, {})}</g>
</g></svg>`;
