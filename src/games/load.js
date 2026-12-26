// Brings a game's code when it's needed. Until then its entry in GAMES has only what's on its card (cards.js); the
// rest of its module goes into that same object, so whoever holds it sees it whole from then on.
import { GAMES, LOADERS, gameById, gameIn } from "./index.js";
import { PRIVATE } from "../private/games.js";
import { loadText } from "../i18n.js";
import { checkVersion } from "../version.js";

export const loaded = game => !!game.newGame;

const styles = new Map();   // address -> when it's there; two games may share one
function style(href) {
  if (!href || typeof document === "undefined") return;
  if (!styles.has(href)) styles.set(href, new Promise((done, fail) => {
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = href;
    link.onload = () => done();
    link.onerror = () => { link.remove(); styles.delete(href); fail(new Error("no " + href)); };
    document.head.append(link);
  }));
  return styles.get(href);
}
for (const g of PRIVATE) style(g.css)?.catch(() => {});   // these are always here

async function bring(game, dress = true) {
  let module, error;
  try {
    [module] = await Promise.all([LOADERS[game.id](), dress && style(game.css), loadText(game)]);
    await loadText();   // of the folders its files asked for
  } catch (e) { error = e; }
  await checkVersion([game.css]);   // it may also be why it failed
  if (error) throw error;
  Object.defineProperties(game, Object.getOwnPropertyDescriptors(gameIn(module, game.id)));
  return game;
}
const coming = new Map();
// The whole game, once it's here. Throws when it can't be had now (asking again tries again), or when the site has
// another version by now (`outdated`, version.js).
export function loadGame(id) {
  const game = gameById(id);
  if (loaded(game)) return Promise.resolve(game);
  if (!coming.has(game.id)) coming.set(game.id, bring(game).finally(() => coming.delete(game.id)));
  return coming.get(game.id);
}
// For the tests and tools, which have no use for style sheets.
export const loadAll = () => Promise.all(Object.keys(LOADERS).map(id => bring(gameById(id), false)));

// Whether to leave out what isn't asked for: someone counting their data, or a connection with no room for it.
export const sparing = (c = globalThis.navigator && navigator.connection) => !!c && (!!c.saveData || /2g$/.test(c.effectiveType || ""));

// The other games, one at a time while nothing else is going on, so that they open at once later. `busy()`: leave
// it for later. Stops at the first that doesn't come: it's asked for again when someone wants it.
export async function loadRest(busy) {
  const quiet = () => new Promise(done => (globalThis.requestIdleCallback || (f => setTimeout(f, 50)))(done, { timeout: 2000 }));
  try {
    for (const g of GAMES) {
      while (busy() || coming.size) await new Promise(r => setTimeout(r, 500));
      if (loaded(g)) continue;
      await quiet();
      await loadGame(g.id);
    }
  } catch { /* offline, or a new version */ }
}
