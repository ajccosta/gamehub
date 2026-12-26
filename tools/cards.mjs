// Writes src/games/cards.js, what the home page shows of each game, from the games themselves:
//
//   node tools/cards.mjs            write it
//   node tools/cards.mjs --check    only say whether it's out of date
//
// Run it after adding a game to src/games/index.js, or changing its name, icon, tagline (or its
// translation), players or anything else in FIELDS. test/cards.test.mjs fails when it wasn't.
import { readFile, writeFile } from "node:fs/promises";
import { LANGUAGES, catalogue } from "../src/i18n.js";
import { LOADERS, gameIn, cssOf } from "../src/games/index.js";

const FILE = new URL("../src/games/cards.js", import.meta.url), GAMES_DIR = new URL("../src/games/", import.meta.url).href;
// Copied as they are, when the game has them.
const FIELDS = ["id", "name", "category", "sub", "added", "lang", "icon", "emoji", "tagline", "minPlayers", "maxPlayers", "bigScreen", "watch", "recording"];
// Too big for a card: what's in them that the lists ask about (ai/levels.js `reviewable`).
const PARTS = {
  ai: ai => ai && { ...(ai.encode && { encode: true }) },
  demo: demo => demo && true,
  css: css => css && css.slice(GAMES_DIR.length),
};
export async function cardOf(id) {
  const game = gameIn(await LOADERS[id](), id), card = {};
  for (const f of FIELDS) if (game[f] !== undefined) card[f] = game[f];
  for (const [f, of] of Object.entries(PARTS)) if (of(game[f])) card[f] = of(game[f]);
  if (card.css && cssOf(card) !== game.css) throw new Error(`${id}: its stylesheet isn't under src/games/`);
  for (const l of LANGUAGES.slice(1)) {
    const path = new URL(catalogue(game.lang ?? id, l.id), new URL("../src/", import.meta.url));
    const text = (await import(path).then(m => m.default, () => ({})))[game.tagline];
    if (text) (card.taglines ||= {})[l.id] = text;
  }
  return card;
}
export async function cardsFile() {
  const cards = await Promise.all(Object.keys(LOADERS).map(cardOf));
  return `// What the home page shows of each game before its code is here. Written by tools/cards.mjs from the games
// themselves: change the game and run \`node tools/cards.mjs\`, not this file.
export const CARDS = {
${cards.map(c => `${JSON.stringify(c.id)}: ${JSON.stringify(c)},`).join("\n")}
};
`;
}

if (import.meta.url === new URL(process.argv[1], "file://").href) {
  const now = await cardsFile(), was = await readFile(FILE, "utf8").catch(() => "");
  if (now === was) console.log("cards.js is up to date");
  else if (process.argv.includes("--check")) { console.error("cards.js is out of date: run node tools/cards.mjs"); process.exit(1); }
  else { await writeFile(FILE, now); console.log("wrote src/games/cards.js"); }
}
