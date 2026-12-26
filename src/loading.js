// Waiting for a game's code, on screen: `await needGame(id)` before anything that plays it. A line at the top says so
// when it takes a moment, and offers to try again when it doesn't come.
import { gameById } from "./games/index.js";
import { loadGame, loaded } from "./games/load.js";
import { renew, siteAnswers } from "./version.js";
import { $, el } from "./utils.js";
import { t, onLanguage } from "./i18n.js";

const NOTICE = 300;   // ms before it's worth a line

// What to say when `game` didn't come, and what the button does about it: {text, button, act}. `again` tries again.
let tries = 0;
export const trouble = (game, error, again) => error.outdated
  ? { text: t("GameHub has a new version. Reload the page to play {game}.", { game: game.name }), button: t("Reload"), act: renew }
  : { text: t("Couldn't load {game}. Check your connection.", { game: game.name }), button: t("Try again"),
      // Some browsers remember that a file didn't come and don't ask again: only a new page does.
      act: async () => { if (tries++ && await siteAnswers()) renew(); else again(); } };
// The same in a list or a panel instead of the top line: it says what's going on, and calls `done` with the whole game.
export function gameInto(box, game, done, tag = "p") {
  if (loaded(game)) { done(game); return; }
  const line = el(tag, "", t("Loading {game}…", { game: game.name }));
  box.replaceChildren(line);
  const here = () => line.parentNode === box;
  loadGame(game.id).then(() => { if (here()) done(game); }, e => {
    if (!here()) return;
    const { text, button, act } = trouble(game, e, () => gameInto(box, game, done, tag)), b = el("button", "ghost small", button);
    b.type = "button";
    b.addEventListener("click", act);
    line.replaceChildren(text + " ", b);
  });
}

// One wait for each purpose: one for another game takes the place of the last ("room": the game to play here).
const waits = new Map();   // what -> {game, over, end(ok), late, error?}
export const waitingFor = what => waits.has(what);
export function dropWait(what) { waits.get(what)?.end(false); }
// Whether the game is here now. False when it was given up, or something else took its place. `stay`: giving it up is
// done elsewhere on the screen.
export function needGame(id, what = "room", stay = () => false) {
  const game = gameById(id), was = waits.get(what);
  if (was && was.game === game) return was.over;   // asked again meanwhile
  dropWait(what);
  if (loaded(game)) return Promise.resolve(true);
  const w = { game, stay };
  waits.set(what, w);
  return w.over = new Promise(done => {
    w.end = ok => { if (waits.get(what) !== w) return; waits.delete(what); draw(); done(ok); };
    const go = () => {
      w.error = null; w.late = false;
      setTimeout(() => { w.late = true; draw(); }, NOTICE);
      draw();
      loadGame(game.id).then(() => w.end(true), e => { w.error = e; w.again = go; draw(); });
    };
    go();
  });
}
// Whether it's here already, and then nothing is being waited for: `if (!here(id) && !await needGame(id)) return;`
// goes on in the same breath when it is.
export function here(id, what = "room") {
  if (!loaded(gameById(id))) return false;
  dropWait(what);
  return true;
}
function draw() {
  const box = $("loading"), w = [...waits.values()].find(w => w.error || w.late);
  box.hidden = !w;
  if (!w) return;
  const wrong = w.error && trouble(w.game, w.error, w.again);
  $("loading-text").textContent = wrong ? wrong.text : t("Loading {game}…", { game: w.game.name });
  $("loading-do").hidden = !wrong;
  if (wrong) { $("loading-do").textContent = wrong.button; $("loading-do").onclick = wrong.act; }
  $("loading-stop").hidden = w.stay();
  $("loading-stop").onclick = () => w.end(false);
}
onLanguage(() => { if (waits.size) draw(); });
