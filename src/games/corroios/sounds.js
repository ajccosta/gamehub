// Corroios's sounds, one entry each, made with the hub's kit (src/sound.js) and heard by the view as the
// round runs (../noisy.js). `heard` is what they need of a state to compare two frames.
import { bell, buzz, chime, click, sad, swoosh, thud } from "../noises.js";

export const heard = s => ({ t: s.t, round: s.round, p: s.p.map(p => ({ g: p.g, on: p.on, fast: p.fast > s.t, out: !!p.out })) });

// Whether some runner still in went from one thing to another between two frames of a round.
const someone = test => (was, is) => was.round === is.round && is.p.some((p, i) => !p.out && test(was.p[i], p));

export const SOUNDS = {
  won: { make: kit => chime(kit, { len: .3 }), each: s => s.end && s.players.length > 1 ? [s.round] : [] },
  out: { make: kit => sad(kit, { gap: .08 }), each: s => s.p.flatMap((p, i) => p.out && !s.gone[i] ? [`${s.round}:${i}`] : []) },
  go: { make: kit => bell(kit, { f: 780 }), each: s => s.t >= s.startAt ? [s.round] : [] },
  count: { make: kit => click(kit, { f: 520, gain: .12 }), each: s => s.t < s.startAt ? [`${s.round}:${Math.min(3, Math.ceil((s.startAt - s.t) / 600))}`] : [] },
  flip: { make: ({ tone }) => tone({ len: .12, type: "triangle", f: [[0, 300], [1, 620]], gain: .11, attack: .004 }), frame: someone((a, b) => a.g !== b.g) },
  boost: { make: kit => { swoosh(kit, { len: .35 }); buzz(kit, { f: 260, len: .16, gain: .04 }); }, frame: someone((a, b) => !a.fast && b.fast) },
  land: { make: kit => thud(kit, { f: 170, gain: .1 }), frame: someone((a, b) => !a.on && b.on) },
};
