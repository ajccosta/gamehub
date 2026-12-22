// Rabisco's automatic players for the hover preview: the drawer draws one of a few prepared doodles, a
// stroke at a time, while the others guess, wrongly at first. A doodle is one entry in DOODLES: its
// word in each language (in the order of LANGS) and its ops, on the paper's 800×600 grid.
import { LANGS } from "./words.js";
import { PALETTE, penOp, fillOp, point } from "./ink.js";
import { guessing } from "./rules.js";

const [, INK, GREY, BROWN, RED, ORANGE, YELLOW, LIME, GREEN, SKY, BLUE] = PALETTE.map((_, i) => i);
const line = (color, width, ...xy) => { let op = penOp(color, width); for (let i = 0; i < xy.length; i += 2) op += point(xy[i], xy[i + 1]); return op; };
// An arc of an ellipse, from one angle to another in turns.
const arc = (color, width, x, y, rx, ry, from = 0, to = 1) => {
  const n = Math.ceil(28 * Math.abs(to - from)), xy = [];
  for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * (from + (to - from) * i / n); xy.push(x + rx * Math.cos(a), y + ry * Math.sin(a)); }
  return line(color, width, ...xy);
};
const fill = fillOp;

export const DOODLES = [
  { words: ["house", "casa"], ops: [
    line(INK, 1, 250, 300, 250, 510, 550, 510, 550, 300), line(RED, 1, 210, 310, 400, 150, 590, 310, 210, 310), fill(RED, 400, 250),
    line(BROWN, 1, 370, 505, 370, 400, 430, 400, 430, 505), fill(YELLOW, 300, 360), arc(ORANGE, 1, 680, 110, 45, 45), fill(YELLOW, 680, 110),
    line(GREEN, 2, 60, 520, 740, 520),
  ] },
  { words: ["cat", "gato"], ops: [
    arc(INK, 1, 400, 320, 150, 130), line(INK, 1, 275, 245, 270, 130, 350, 205), line(INK, 1, 450, 205, 530, 130, 525, 245), fill(ORANGE, 400, 330), fill(ORANGE, 285, 190), fill(ORANGE, 515, 190),
    arc(INK, 2, 345, 300, 6, 12), arc(INK, 2, 455, 300, 6, 12), line(INK, 1, 385, 350, 415, 350, 400, 367, 385, 350),
    arc(INK, 0, 375, 370, 25, 22, 0, .5), arc(INK, 0, 425, 370, 25, 22, 0, .5), line(INK, 0, 330, 350, 200, 330), line(INK, 0, 470, 350, 600, 330),
  ] },
  { words: ["flower", "flor"], ops: [
    line(GREEN, 2, 400, 290, 395, 420, 400, 560), ...[0, 1, 2, 3, 4].map(k => arc(RED, 2, 400 + 75 * Math.sin(k * 1.2566), 215 - 75 * Math.cos(k * 1.2566), 38, 38)),
    arc(ORANGE, 1, 400, 215, 36, 36), fill(YELLOW, 400, 215), arc(LIME, 2, 455, 470, 50, 22), line(BROWN, 3, 200, 580, 600, 580),
  ] },
  { words: ["boat", "barco"], ops: [
    line(BROWN, 1, 200, 390, 600, 390, 530, 480, 270, 480, 200, 390), fill(BROWN, 400, 440), line(INK, 1, 400, 385, 400, 120),
    line(RED, 1, 415, 140, 570, 350, 415, 350, 415, 140), fill(RED, 450, 300), line(GREY, 1, 385, 180, 270, 350, 385, 350, 385, 180),
    line(BLUE, 2, -40, 485, 40, 500, 120, 485, 200, 500, 280, 485, 360, 500, 440, 485, 520, 500, 600, 485, 680, 500, 760, 485, 840, 500), fill(SKY, 400, 560),
  ] },
  { words: ["snowman", "boneco de neve"], ops: [
    fill(SKY, 20, 20), ...[[430, 120], [260, 85], [135, 58]].map(([y, r]) => arc(PALETTE.indexOf("#ffffff"), 3, 400, y, r - 20, r - 20)),
    ...[430, 260, 135].map(y => fill(0, 400, y)), line(INK, 2, 340, 85, 460, 85), line(INK, 3, 375, 55, 425, 55),
    arc(INK, 1, 380, 125, 3, 3), arc(INK, 1, 420, 125, 3, 3), line(ORANGE, 1, 400, 140, 450, 150), line(BROWN, 1, 325, 250, 210, 190), line(BROWN, 1, 475, 250, 590, 190),
  ] },
];

export function demo(g, rand) {
  if (g.done) return null;
  const by = (seat, action) => ({ seat, action: { ...action, turn: g.turn } }), { lang } = g.set;
  if (g.phase === "pick") return by(g.drawer, { t: "show", word: DOODLES[(g.seed + g.turn) % DOODLES.length].words[lang] });
  if (g.phase === "reveal") return by(g.drawer, { t: "next" });
  const doodle = DOODLES.find(d => d.words[lang] === g.word), ops = doodle ? doodle.ops : [], k = g.ops.length;
  if (k < ops.length && (k < 2 || rand() < .7)) return by(g.drawer, { t: "draw", rev: g.rev, keep: k, ops: [ops[k]] });
  const who = guessing(g), words = LANGS[lang].words.filter(w => w !== g.word);
  const right = k > ops.length * .6 && rand() < .6;
  return by(who[Math.floor(rand() * who.length)], { t: "guess", x: right ? g.word : words[Math.floor(rand() * words.length)] });
}
