// A recording as a story to tell: what happened, in order, and how its time runs when played. Long
// waits (somebody thinking) are cut short, so there are two times: `wall`, the clock during the game,
// and `pos`, ms into the playback. Pure.
import { readPart } from "./log.js";

const LEAD = 400, REST = 2200;   // of a wait that's cut, what's left before and after what happens (ms)
export const TAIL = 2500;        // and after the last thing

// `waits`: keep them (a real-time game, where things move by themselves in between).
export function tell(parts, { waits = false } = {}) {
  const steps = parts.flatMap(readPart).sort((a, b) => a.at - b.at);
  if (!steps.length) throw new Error("empty");
  // Runs of the game with nothing cut out: {wall, pos, ms}.
  const runs = [];
  let run = { wall: steps[0].at, pos: 0, ms: 0 };
  const close = until => { run.ms = until - run.wall; runs.push(run); return run.pos + run.ms; };
  for (let i = 1; i < steps.length; i++) {
    const was = steps[i - 1].at, at = steps[i].at, gap = at - was;
    // A real-time game goes on without anything to log, but not for this long: the page was closed.
    if (gap <= (waits ? 20000 : LEAD + REST)) continue;
    const pos = close(was + REST);
    run = { wall: at - LEAD, pos, ms: 0 };
  }
  const length = close(steps[steps.length - 1].at + TAIL);
  return { steps, runs, length };
}

const last = (list, ok) => { let lo = 0, hi = list.length; while (lo < hi) { const m = lo + hi >> 1; if (ok(list[m])) lo = m + 1; else hi = m; } return lo - 1; };
export const runAt = (story, pos) => Math.max(0, last(story.runs, r => r.pos <= pos));
export function wallAt(story, pos) { const r = story.runs[runAt(story, pos)]; return r.wall + Math.min(r.ms, Math.max(0, pos - r.pos)); }
export function posAt(story, wall) { const r = story.runs[Math.max(0, last(story.runs, r => r.wall <= wall))]; return r.pos + Math.min(r.ms, Math.max(0, wall - r.wall)); }
// The last step that had happened by then (never before the first).
export const stepAt = (story, wall) => Math.max(0, last(story.steps, s => s.at <= wall));
// The room and state after step `i`.
export function sceneAt(story, i) {
  let state, room;
  for (let k = i; k >= 0 && !(state && room); k--) { state ||= story.steps[k].state; room ||= story.steps[k].room; }
  return { state, room };
}
