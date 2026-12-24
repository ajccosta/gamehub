// Aldeia's automatic player for the hover preview: one thing at a time, by whoever could do it now, and
// then the clock is moved on. Only the preview may do that: it holds the whole game, seed and all.
import { living } from "./village.js";
import { nightTargets, canVote, powerOf, NOBODY } from "./rules.js";

const any = items => items[Math.floor(Math.random() * items.length)];

export function demo(g) {
  if (g.done) return null;
  const next = { seat: 0, action: { t: "next", seed: g.seed } }, all = living(g);
  switch (g.phase) {
    case "night": {
      const seat = all.find(i => g.night.picks[i] === undefined && nightTargets(g, i).length);
      if (seat === undefined || Math.random() < .15) return next;
      return { seat, action: { t: "pick", to: any(nightTargets(g, seat)) } };
    }
    case "vote": {
      const seat = all.find(i => canVote(g, i) && !g.voted[i]);
      // Two favourites, so that a vote usually ends with somebody.
      return { seat, action: { t: "vote", to: any([...all.slice(0, 2), ...all, NOBODY].filter(i => i !== seat)) } };
    }
    case "doomed": {
      const seat = all.find(i => powerOf(g, i) && !powerOf(g, i).targets);
      return seat === undefined || Math.random() < .5 ? next : { seat, action: { t: "power" } };
    }
    case "shot": return { seat: g.queue[0], action: { t: "shoot", to: any(all) } };
    default: return next;
  }
}
