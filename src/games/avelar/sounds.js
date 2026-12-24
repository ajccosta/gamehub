// Avelar's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js). They tell what
// everybody at the table knows, and nothing of who did what.
import { card, click, bell, chime, sad, buzz, wood, swoosh } from "../noises.js";
import { turned } from "../changed.js";

const ended = ok => (was, is) => is.results.length > was.results.length && !!is.results[is.results.length - 1].ok === ok;
const voted = ok => (was, is) => is.proposals.length > was.proposals.length && !!is.proposals[is.proposals.length - 1].ok === ok;
const size = v => Object.keys(v || {}).length;

export const SOUNDS = {
  success: { make: kit => chime(kit, { len: .35 }), when: ended(true) },
  fail: { make: kit => sad(kit), when: ended(false) },
  assassin: { make: kit => bell(kit, { at: .5, f: 220, gain: .16 }), when: turned(g => g.phase, "assassin") },
  approved: { make: kit => swoosh(kit), when: voted(true) },
  refused: { make: kit => buzz(kit), when: voted(false) },
  team: { make: kit => { for (let i = 0; i < 3; i++) wood(kit, { at: i * .08, f: 360 }); }, when: turned(g => g.phase, "vote") },
  vote: { make: kit => click(kit), when: (was, is) => size(is.votes) > size(was.votes) },
  card: { make: kit => card(kit), when: (was, is) => size(is.cards) > size(was.cards) },
  lady: { make: kit => bell(kit, { f: 990, gain: .06 }), when: turned(g => g.phase, "lady"), after: 500 },
};
