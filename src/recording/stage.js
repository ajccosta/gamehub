// The page inside replay.html: plays a recording on the game's own view, with the time of clock.js. The
// hub (player.js, video.js) drives it through window.stage and draws the buttons around it.
import { gameById, GAMES } from "../games/index.js";
import { loadGame } from "../games/load.js";
import { describeSettings } from "../settings.js";
import { t, setLanguage } from "../i18n.js";
import { swatch, playerChip, showClocks, resultTitle } from "../chips.js";
import { TAIL, tell, endAt, wallAt, posAt, runAt, stepAt, sceneAt } from "./story.js";

const { clock } = window, $ = id => document.getElementById(id);
const LEAD = 1500;        // a real-time view gets going this long before the moment asked for (ms),
const ROLL = 10000;       // and a move this long to play out before it
const LONGEST = 60000;    // or, while its view says it's still moving, this long
const STRIDE = 50;        // time between the frames nobody sees, on the way there
const FRAME = 1000 / 30;  // the longest step while something is drawn

let story, game, ctx, scene, i = 0, run = 0, pos = 0, at = 0, playing = 0, wanted = null, job = Promise.resolve(), broken = null, errors = 0;
clock.onerror = e => { console.warn("replay:", e); if (++errors > 20) broken ||= e; };

const busy = () => !!(game.view.busy && game.view.busy());
// How the game is played back: `recording` in games/index.js.
const how = g => ({ mine: !g.view.live, waits: !!g.view.live, ...(g.recording || {}) });

function mount() {
  const { room } = scene, own = i => room.mine.length === 1 && room.mine[0] === i;
  ctx = {
    mine: how(game).mine ? room.mine : [], from: room.mine[0], seats: room.seats, you: own, viewing: null, quiet: true,
    now: () => Date.now(), act() {}, live() {}, redraw: () => { if (scene) render(); },
  };
  const stage = $("turner");
  stage.dataset.game = game.id;
  game.view.mount(stage, ctx);
}

function render() {
  const { room, state: g } = scene, turn = game.turnOf(g), res = game.result(g);
  const viewing = game.pickPlayer ? turn >= 0 ? turn : room.mine[0] ?? 0 : null;
  Object.assign(ctx, { seats: room.seats, viewing });
  $("chips").replaceChildren(...room.seats.map((s, i) => playerChip(game, g, s, i, { turn, over: !!res, you: ctx.you, viewing })));
  const chip = $("chips").children[turn];
  if (chip) $("chips").scrollLeft = Math.max(0, chip.offsetLeft - 8);
  $("info").textContent = [game.name, describeSettings(game.settings, room.settings, room.seats.length, g)].filter(Boolean).join(" · ");
  if (!res) $("status").replaceChildren(...(turn >= 0 && room.seats[turn] ? [swatch(room.seats[turn].color)] : []), game.status(g, ctx));
  game.view.render(g, ctx);
  // Who won is told once the last move has played out, as in the hub.
  if (res) $("status").replaceChildren(busy() ? t("Game over") : resultTitle(res, room.seats, ctx.you));
}

// What happened at step `k`.
function happen(k) {
  const s = story.steps[k];
  i = k;
  if (s.live) { if (game.view.live && s.live.seat < scene.room.seats.length) game.view.live(s.live.seat, s.live.data, s.live.when); return; }
  scene = { state: s.state || scene.state, room: s.room || scene.room };
  render();
}

// The recording ends when its last move has been seen to its end, however long that takes (a shot in the
// air, then its instant replay): until then the end stays ahead.
function holdEnd() {
  const last = posAt(story, story.steps[story.steps.length - 1].at), end = Math.min(at, last + LONGEST) + TAIL;
  if (end > story.length) endAt(story, end);
}

// Goes `ms` further into the playback, ending with a frame drawn. A move still being animated when its
// wait is cut short gets to finish first, for as long as there really was.
async function advance(ms) {
  for (let left = ms; left > 0;) {
    if (i === story.steps.length - 1 && busy()) holdEnd();
    const now = story.runs[run], next = story.steps[i + 1], after = story.runs[run + 1], end = now.wall + now.ms;
    if (next && clock.wall >= next.at) { happen(i + 1); continue; }
    if (clock.wall >= end) {
      if (!after) break;
      if (clock.wall < after.wall && busy()) { const d = Math.min(left, FRAME); await clock.pass(d); left -= d; continue; }
      clock.wall = after.wall; run++; at = after.pos;
      continue;
    }
    const d = Math.min(left, end - clock.wall, next ? Math.max(0, next.at - clock.wall) : Infinity);
    await clock.pass(d);
    at += d; left -= d;
    if (d < 1e-6) clock.wall += 1e-3;
  }
  pos = Math.min(at, story.length);
  const moving = await clock.frame();
  showClocks($("chips"), game, scene.state, Date.now());
  return moving;
}

// Shows the moment `to` (ms into the playback): the view starts afresh a little earlier and catches up.
async function go(to) {
  to = Math.max(0, Math.min(to, story.length));
  const wall = wallAt(story, to);
  let k = stepAt(story, wall);
  while (k > 0 && !story.steps[k].state) k--;
  // From just before the last change, or a bit back where things are moving.
  let start = Math.min(posAt(story, story.steps[k].at) - 1, to - (how(game).waits ? LEAD : 0));
  if (to >= story.length) start = Math.max(start, posAt(story, story.steps[k].at) - 1);
  start = Math.max(0, start);
  // Let what the old view had going run out, off the page.
  if (scene) {
    $("turner").replaceChildren();
    await clock.frame(); await clock.pass(ROLL); await clock.frame(); await clock.frame();
  }
  run = runAt(story, start); at = start;
  clock.wall = wallAt(story, start);
  i = stepAt(story, clock.wall);
  scene = sceneAt(story, i);
  $("turner").replaceChildren();
  mount();
  render();
  // Where everybody's pieces were.
  const seen = new Set();
  for (let j = i; game.view.live && j > 0 && j > i - 2000 && !seen.has("all"); j--) {
    const l = story.steps[j].live;
    if (!l || seen.has(l.seat)) continue;
    seen.add(l.seat);
    if (l.seat < scene.room.seats.length) game.view.live(l.seat, l.data, l.when);
    if (seen.size >= scene.room.seats.length) seen.add("all");
  }
  await clock.frame();
  for (let rolled = 0; at < to && rolled < (busy() ? LONGEST : ROLL); rolled += STRIDE) await advance(Math.min(STRIDE, to - at));
  if (at < to) {   // too far to play it all: nothing happened in between
    run = runAt(story, to); at = to; clock.wall = wall;
  }
  await advance(1e-3);
}

// How long the last move takes is known once it has been played, unseen.
async function findEnd() {
  await go(story.length - TAIL);
  while (busy()) { const was = at; await advance(STRIDE); if (at === was) break; }
}

const next = f => (job = job.then(async () => {
  if (broken) throw broken;
  try { return await f(); } catch (e) { broken = e; throw e; }
}));

const stage = window.stage = {
  onmove: null,    // (pos, playing) as it goes
  onfail: null,
  // `parts`: the log's texts. `look`: {language, theme, ui}. Throws when it can't be played here.
  async load({ gameId, parts, look }) {
    if (!GAMES.some(g => g.id === gameId)) throw new Error("no such game");
    game = await loadGame(gameId);
    if (look.theme) document.documentElement.dataset.theme = look.theme;
    if (look.ui) document.documentElement.style.setProperty("--ui", look.ui);
    await setLanguage(look.language);
    document.documentElement.lang = look.language;
    // The private games' styles are always in the page (games/load.js); this game's are enough here, and all a video has to carry.
    const others = new Set(GAMES.map(g => g.css).filter(css => css && css !== game.css));
    const links = [...document.querySelectorAll("link[rel=stylesheet]")];
    for (const l of links) l.disabled = others.has(l.href);
    await Promise.all(links.filter(l => !l.disabled).map(l => l.sheet || new Promise(r => { l.onload = l.onerror = r; })));
    await document.fonts.ready;
    story = tell(parts, how(game));
    await next(async () => { if (game.view.busy) await findEnd(); await go(0); });
    return { length: story.length };
  },
  get pos() { return pos; },
  get length() { return story.length; },
  get broken() { return broken; },
  // Only the last of several seeks in a row counts.
  seek(to) {
    wanted = to;
    return next(async () => {
      if (wanted === null) return;
      const p = wanted; wanted = null;
      await go(p);
      stage.onmove?.(pos, !!playing);
    });
  },
  play(speed) {
    const was = playing;
    playing = speed;
    if (!was && speed) loop();
  },
  pause() { playing = 0; },
  // A video's next frame, `ms` later: whether anything may have moved.
  step: ms => next(() => advance(ms)),
};

let looping = 0;
function loop() {
  let last = clock.realNow();
  const me = ++looping;   // paused and played again before the next frame: only the newest goes on
  const tick = async () => {
    if (!playing || me !== looping) return;
    const now = clock.realNow(), ms = Math.min(100, now - last) * playing;
    last = now;
    try {
      if (wanted === null) await next(() => advance(ms));
      else await job;
    } catch (e) { playing = 0; stage.onfail?.(e); return; }
    if (me !== looping) return;
    if (pos >= story.length) playing = 0;
    stage.onmove?.(pos, !!playing);
    clock.realFrame(tick);
  };
  clock.realFrame(tick);
}
parent !== window && parent.postMessage("stage", location.origin);
