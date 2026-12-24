// Darts' computer players (games/index.js `ai`). Each level is only a steadier or a shakier hand: `sd`,
// how far its darts scatter (mm). It aims where that hand does best: every bed's middle is tried, and
// what the scatter round it would bring is weighed up in the way of the game being played (WORTH).
import { BEDS, centre, bedAt, points } from "./board.js";
import { CRICKET, CLOSED, CLOCK, variantOf } from "./rules.js";

export const LEVELS = [
  { id: "easy", name: "Easy", sd: 38 },
  { id: "medium", name: "Medium", def: true, sd: 23 },
  { id: "hard", name: "Hard", sd: 13 },
  { id: "max", name: "Strongest", sd: 7 },
];

// The same even spread of a normal scatter for everyone: rings of equal chance, turned from one another.
const RINGS = 14, ROUND = 18;
const SPREAD = [...Array(RINGS).keys()].flatMap(i => {
  const r = Math.sqrt(-2 * Math.log(1 - (i + .5) / RINGS));
  return [...Array(ROUND).keys()].map(k => { const a = (k + i * .37) / ROUND * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; });
});
const AIMS = BEDS.filter((b, i) => BEDS.findIndex(o => o.n === b.n && o.m === b.m) === i);

// For a hand, each aim with the beds it hits: [{at, hits: [{n, m, p}…]}…].
const hands = new Map();
function handOf(sd) {
  if (!hands.has(sd)) hands.set(sd, AIMS.map(b => {
    const at = centre(b), hits = new Map();
    for (const [x, y] of SPREAD) {
      const bed = bedAt(at[0] + x * sd, at[1] + y * sd), key = bed.n * 4 + bed.m;
      if (!hits.has(key)) hits.set(key, { ...bed, p: 0 });
      hits.get(key).p += 1 / SPREAD.length;
    }
    return { at, hits: [...hits.values()] };
  }));
  return hands.get(sd);
}
const most = (list, f) => { let best = null, top = -Infinity; for (const a of list) { const v = f(a); if (v > top) { top = v; best = a; } } return best; };

// Counting down: from every score, the aim that needs the fewest darts to the finish.
const plans = new Map();
function planOf(sd, finish) {
  const key = `${sd} ${finish}`;
  if (!plans.has(key)) plans.set(key, { need: [0], aim: [null] });
  const plan = plans.get(key), first = finish === "double" ? 2 : 1;
  return left => {
    for (let s = plan.need.length; s <= left; s++) {
      plan.need[s] = Infinity;
      if (s < first) continue;
      for (const a of handOf(sd)) {
        let need = 1, stay = 0;
        for (const h of a.hits) {
          const rest = s - points(h);
          if (rest === s || rest < 0 || (rest < first && rest > 0) || (rest === 0 && finish === "double" && h.m !== 2)) stay += h.p;
          else need += h.p * plan.need[rest];
        }
        if (stay < 1 - 1e-9 && need / (1 - stay) < plan.need[s]) { plan.need[s] = need / (1 - stay); plan.aim[s] = a.at; }
      }
    }
    return plan.aim[left];
  };
}

// Where to aim, for each way of playing.
const byWorth = worth => (g, seat, sd) => most(handOf(sd), a => a.hits.reduce((v, h) => v + h.p * worth(g, seat, h), 0)).at;
const cricket = byWorth((g, seat, { n, m }) => {
  const k = CRICKET.indexOf(n), me = g.sheets[seat], rest = g.sheets.filter((s, i) => i !== seat && !g.players[i].out);
  if (k < 0) return 0;
  const closing = Math.min(m, CLOSED - me.marks[k]), open = rest.some(o => o.marks[k] < CLOSED);
  const behind = rest.some(o => o.points > me.points), threat = rest.some(o => o.marks[k] === CLOSED && me.marks[k] < CLOSED);
  // A mark is worth what the number is; points matter while someone's ahead, or while they're cheap to add.
  return closing * (n === 25 ? 16 : n) * (threat ? 1.3 : 1) + (open ? (m - closing) * n * (behind ? 1.2 : .35) : 0);
});
const AIM = {
  counted: (g, seat, sd) => planOf(sd, g.finish)(g.sheets[seat].left),
  cricket,
  clock: byWorth((g, seat, { n }) => n === CLOCK[g.sheets[seat].at] ? 1 : 0),
};
export const aimFor = (g, seat, sd) => (variantOf(g).counted ? AIM.counted : AIM[g.variant])(g, seat, sd);

// Two steady numbers 0..1 out of the game's seed and the dart it is.
function dice(seed, n) {
  let s = (seed ^ (n * 0x9e3779b1)) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let v = Math.imul(s ^ s >>> 15, 1 | s); v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v; return ((v ^ v >>> 14) >>> 0) / 4294967296; };
}

// The dart's error is split as a person's is: across, in the wrist, and up or down, in the push.
export function throwAt([x, y], sd, seed, n) {
  const roll = dice(seed, n), r = sd * Math.sqrt(-2 * Math.log(1 - roll() * .9999)), a = roll() * 2 * Math.PI;
  const side = Math.max(-300, Math.min(300, r * Math.cos(a))), up = Math.max(-300, Math.min(180, r * Math.sin(a)));
  const round = (v, k) => Math.round(v * k) / k;
  return { type: "throw", x: round(x, 10), y: round(y, 10), push: round(1 / Math.sqrt(1 - up / 460), 1e4), side: round(side, 10) };
}

export const play = (g, seat, sd) => throwAt(aimFor(g, seat, sd), sd, g.seed, g.n);
export const ai = {
  levels: LEVELS,
  decide: (g, seat, level) => g.done || g.turn !== seat ? null : play(g, seat, (LEVELS.find(l => l.id === (level && level.id || level)) || LEVELS[1]).sd),
};
