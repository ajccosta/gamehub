// What the translations (src/i18n.js) lack: every text the code asks for, against the catalogues.
// test/i18n.test.mjs runs it over everything; to work on one part, list what's left:
//
//   node tools/i18n.mjs                  a line per part (the hub, then each game's folder) and language
//   node tools/i18n.mjs sueca [pt-PT]    that part's missing keys, unused keys, and text in the code
//                                        that doesn't go through t(), with where it is
//
// It reads the source: a key is a string literal given straight to t("..."), msg("...") or whatever name
// a file imported them under, plus the texts of the games' tables. So keep keys literal (no t(cond ? a : b)
// or t("a" + b); write cond ? t("a") : t("b")).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LANGUAGES } from "../src/i18n.js";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
export const TRANSLATED = LANGUAGES.slice(1).map(l => l.id);
const lineAt = (src, i) => src.slice(0, i).split("\n").length;

// The string and template literals of a JavaScript source, comments and regular expressions left out:
// [{at, text, before}], `before` being the code just ahead of it. A template's text has ${} for each value.
export function literals(src) {
  const out = [];
  let i = 0, code = "";
  const unescape = s => s.replace(/\\(u\{([0-9a-f]+)\}|u([0-9a-f]{4})|x([0-9a-f]{2})|\n|[^])/gi, (all, e, a, b, c) =>
    a || b || c ? String.fromCodePoint(parseInt(a || b || c, 16)) : ({ n: "\n", t: "\t", "\n": "" })[e] ?? e);
  const template = () => {   // at the character after the opening `
    const at = i - 1, before = code.slice(-60);
    let text = "";
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") { text += src.slice(i, i + 2); i += 2; }
      else if (src[i] === "$" && src[i + 1] === "{") { i += 2; text += "${}"; code += " "; scan(true); }
      else text += src[i++];
    }
    i++;
    out.push({ at, text: unescape(text), before, template: true });
  };
  const scan = inner => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "/" && d === "*") { i = src.indexOf("*/", i) + 2; continue; }
      if (c === '"' || c === "'") {
        const at = i++;
        while (src[i] !== c) i += src[i] === "\\" ? 2 : 1;
        out.push({ at, text: unescape(src.slice(at + 1, i++)), before: code.slice(-60) });
        code += '""';
        continue;
      }
      if (c === "`") { i++; template(); code += '""'; continue; }
      if (c === "/" && /(^|[(,=:[!&|?{};+\-*%<>~^]|\breturn|=>)\s*$/.test(code.slice(-12))) {
        let set = false;
        for (i++; src[i] !== "/" || set; i++) { if (src[i] === "\\") i++; else if (src[i] === "[") set = true; else if (src[i] === "]") set = false; }
        i++; code += "0";
        continue;
      }
      if (inner && c === "{") depth++;
      if (inner && c === "}" && !depth--) { i++; return; }
      code += c; i++;
    }
  };
  scan(false);
  return out;
}

// The names a file gives the translating functions: t and msg, and any alias in its import from i18n.js.
const callNames = src => {
  const names = new Set(["t", "msg"]);
  for (const m of src.matchAll(/\b(?:t|msg)(?: as |: )(\w+)/g)) names.add(m[1]);
  return [...names].join("|");
};
const files = dir => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === "lang" ? [] : files(p)) : /\.js$/.test(f) && !/\.wasm\.js$/.test(f) ? [p] : [];
});
const GAMES_DIR = join(SRC, "games");
export const folders = () => readdirSync(GAMES_DIR).filter(f => statSync(join(GAMES_DIR, f)).isDirectory());
// The source files of a part: "" the hub (with the modules games share), else a game's folder.
export const sources = dir => dir ? files(join(GAMES_DIR, dir))
  : files(SRC).filter(p => !p.startsWith(GAMES_DIR) || !relative(GAMES_DIR, p).includes("/")).filter(p => p !== join(SRC, "i18n.js") && p !== join(GAMES_DIR, "cards.js"));   // what's on the cards comes from the games, and is looked for there

// Every key the code of a part asks for: Map(key -> where).
export function askedFor(dir) {
  const keys = new Map();
  for (const p of sources(dir)) {
    const src = readFileSync(p, "utf8"), call = new RegExp(`(^|[^\\w$.])(${callNames(src)})\\($`);
    for (const l of literals(src)) if (call.test(l.before)) keys.set(l.text, `${relative(ROOT, p)}:${lineAt(src, l.at)}`);
  }
  return keys;
}
// The texts of the tables, which stay in English there and are translated where they're shown.
export async function tableText(dir) {
  const { GAMES, PROTOTYPES, CATEGORIES } = await import("../src/games/index.js");
  await (await import("../src/games/load.js")).loadAll();
  if (dir) return [...GAMES, ...PROTOTYPES].filter(g => (g.lang || g.id) === dir).flatMap(g => [g.tagline, ...g.rules,
    ...g.settings.flatMap(s => [s.label, s.hint, s.group]), ...((g.ai && g.ai.levels) || []).map(l => l.name), ...((g.ai && g.ai.nets) || []).map(b => b.name)]).filter(Boolean);
  const { LEVELS, brainsOf } = await import("../src/ai/levels.js"), { CLASSES, FORCED } = await import("../src/ai/review.js");
  const { PRIVATE } = await import("../src/private/games.js");
  const { KINDS } = await import("../src/feedback-rules.js"), { FORMATS } = await import("../src/league.js"), { SIDES, PLACES } = await import("../src/table.js"), { SPEEDS } = await import("../src/watch.js");
  return [{ name: "Player" }, { name: "Computer" }, ...brainsOf({}), ...CATEGORIES, ...CATEGORIES.flatMap(c => c.subs || []), ...LEVELS, ...SPEEDS, ...CLASSES, FORCED, ...Object.values(FORMATS), ...KINDS].map(x => x.name)
    .concat(SIDES.map(s => s.faces), PLACES.flatMap(p => [p.label, p.sits]), prefText(), ["index.html", "controller.html", "hand.html"].flatMap(f => htmlText(join(ROOT, f))), PRIVATE.filter(g => g.controller).flatMap(g => htmlText(fileURLToPath(g.controller))), PRIVATE.flatMap(g => [g.tagline, ...g.rules, ...(g.pad || []).map(c => c.name.k).filter(Boolean)]));
}
// prefs.js needs a page, so its table is read from the source.
const prefText = () => {
  const src = readFileSync(join(SRC, "prefs.js"), "utf8");
  return literals(src).filter(l => /(\b(label|hint|group|title):|, ?)\s*$/.test(l.before) && /^[A-Z].*[a-z]/.test(l.text) && !/^(Arrow|Key)/.test(l.text)).map(l => l.text);
};
// What a page (index.html, a private game's controller) marks with data-t, as translatePage (i18n.js) reads it.
function htmlText(page) {
  const html = readFileSync(page, "utf8"), out = [];
  for (const m of html.matchAll(/<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)) {
    const mark = m[2].match(/\sdata-t(?:="([^"]*)")?(?=\s|$)/);
    if (!mark) continue;
    const [what, context] = (mark[1] || "").split("##"), key = s => s.replace(/&amp;/g, "&") + (context ? "##" + context : "");
    for (const a of ["title", "aria-label", "placeholder", "data-empty"]) { const v = m[2].match(new RegExp(`\\s${a}="([^"]+)"`)); if (v) out.push(key(v[1])); }
    if (what === "attrs") continue;
    const from = m.index + m[0].length, body = html.slice(from, html.indexOf(`</${m[1]}>`, from)).replace(/\s+/g, " ").trim();
    if (body) out.push(body + (context ? "##" + context : ""));
  }
  return out;
}

export async function catalogue(dir, lang) {
  const p = join(dir ? join(GAMES_DIR, dir) : SRC, "lang", lang + ".js");
  return existsSync(p) ? (await import(pathToFileURL(p))).default : {};
}

// Text in the code that reads like something for a player and isn't a key: [{where, text}].
// It can't be sure, so what is left on purpose is listed in `NOT_TEXT` with why.
const words = s => s.replace(/<style[^]*?<\/style>/g, " ").replace(/<[^>]*>?/g, " ").replace(/\$\{\}/g, " ").replace(/&\w+;/g, " ");
const reads = s => { const w = words(s); return /(^|[\s(])[A-Z]?[a-z']{2,}[,.:;!?…]? +[A-Za-z(][a-z']*/.test(w) || /^\s*[A-Z][a-z]{2,}[.!?…]?\s*$/.test(w); };
const code = (s, before) =>
  /(import|from|querySelector(All)?\(|closest\(|matches\(|classList\.\w+\(|addEventListener\(|getContext\(|Error\(|console\.\w+\(|\.font ?=|className ?=|style\.\w+ ?=|cssText ?=|key ===?|\.key ===|case|id:|css:|===|!==|emoji:)\s*$/.test(before)
  || /^(\s*[MLHVCSQTAZmlhvcsqtaz][\d\s.,-]|#|\.|\/|https?:)/.test(s) || /[{};]\s*$|^\s*[\w-]+:\s*[\w#$]|var\(--|=>|\$\{\}(px|deg|%)/.test(s);
const className = (s, before) => /\b(el|h|svg|make|div|span)\([^()]*,\s*$/.test(before) && /^[a-z][\w -]*$/.test(s);
export async function stray(dir) {
  const { PRIVATE } = await import("../src/private/games.js");
  const { GAMES, PROTOTYPES } = await import("../src/games/index.js");
  await (await import("../src/games/load.js")).loadAll();
  const known = new Set([...askedFor(dir).keys(), ...await tableText(dir), ...GAMES.map(g => g.name), ...PROTOTYPES.map(g => g.name), ...PRIVATE.map(g => g.name)]), out = [];
  for (const p of sources(dir)) {
    const src = readFileSync(p, "utf8"), file = relative(SRC, p);
    for (const l of literals(src)) {
      if (!reads(l.text) || known.has(l.text) || pieceOf(l.text, known) || code(l.text, l.before) || className(l.text, l.before)) continue;
      const allowed = NOT_TEXT.some(([f, rule]) => (f === "" || file === f || file.startsWith(f + "/")) && (rule instanceof RegExp ? rule.test(l.text) : rule === l.text));
      if (!allowed) out.push({ where: `${relative(ROOT, p)}:${lineAt(src, l.at)}`, text: l.text.replace(/\s+/g, " ").slice(0, 90) });
    }
  }
  return out;
}
// A long template or part of a sentence whose finished text is known: a rules line built from the game's numbers.
const pieceOf = (text, known) => {
  if (text.replace(/\$\{\}/g, "").trim().length < 12 || !text.includes(" ")) return false;
  const re = new RegExp(text.split("${}").map(p => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^]*"));
  return [...known].some(k => re.test(k));
};
// [file or folder under src ("" for any), the text or a pattern of it]: names, English kept on purpose, code.
export const NOT_TEXT = [
  ["accounts.js", "Google"],
  ["ai/levels.js", /^[A-Z]\w+$/],                  // the computer players' names
  ["controllers.js", "fullscreen; screen-wake-lock; gyroscope; accelerometer"],
  ["early.js", "Enter"],                           // a key
  ["main.js", "(pointer: fine)"],
  ["pad/pad.js", "Escape"],                        // a key
  ["feedback.js", "(pointer: fine)"],
  ["facing.js", "(pointer: coarse)"],
  ["private/kart/pads.js", "Enter"],               // a key
  ["private/package.js", "Bearer "],               // a request header
  ["tournaments.js", "${}'s ${} cup"],             // what the server keeps, shown by cupName
  ["tournaments.js", "ghost small"],
  ["", /^(ghost|small|danger|dev)( (ghost|small|danger|rj-pay))+$/],   // button classes
  ["games/airhockey/rules.js", "Computer"],        // a seat's name, shown by who()
  ["games/touchhockey/rules.js", "Computer"],
  ["games/azulem/art.js", "first player"],         // a tile's key
  ["games/snakes/index.js", ", on unless switched off"],
  ["games/canasta/rules.js", /^(bad meld|no canasta)$/],
  ["games/chainpop/view.js", "burst boom"],
  ["games/cinfaes/view.js", "input, textarea, select, [contenteditable]"],
  ["games/settlers/rules.js", /^(Forest|Hills|Pasture|Fields|Mountains)$/],   // shown nowhere
  ["games/lissabonne/rules.js", /^(city|road|field) [NESW]/],
  ["games/cascais/rules.js", /^(mountain|forest|prairie|wetland|river|bear|elk|salmon|hawk|fox) \w+$/],
  ["games/ribatejo/map.js", /^[A-Z][a-z]+( Real)?$/],   // cities: names, through who() or tr()
  ["games/pandemonio/map.js", /^[A-Z][a-z]+$/],
  ["games/pandemonio/art.js", /^[A-Z][a-z]+$/],
  ["games/highway/catalogue.js", /^\p{Lu}\p{L}+$/u],   // the tracks: places, the same in every language
  ["games/highway/view.js", "fullscreen; gamepad; autoplay"],
  ["games/rabisco/demo.js", "boneco de neve"],     // the demo's guess, in its own word language
  ["games/rabisco/view.js", "(pointer: fine)"],
  ["games/rabisco/words.js", /^\s*(cat|gato|gravity|gravidade), /],
  ["games/bombarral/rules.js", "Computer"],
  ["games/tabletennis/rules.js", "Computer"],
  ["games/tabletennis/paddle.js", "(pointer: coarse)"],
  ["games/tabletennis/sensors.js", /./],           // what a recording's numbers are, for whoever reads the code
  ["games/mortagua/rules.js", "Computer"],
  ["games/cabeceiras/rules.js", "Computer"],
  ["games/parque/rules.js", "Computer"],
  ["games/penacova/rules.js", "Computer"],
  ["games/penacova/rules.js", /^(Nel|Mimi|Zita|Rolo|Lurdes|Chispa|Lata)$/],   // the characters' names
  ["nearby/sound/modem.js", /^(Audible|Barely audible)/],   // ways of sending, named on the test page only
  ["games/highway/race.js", "The HighWay"],          // what the race calls itself, for its saved settings
  ["games/telhado/rules.js", "Computer"],
  ["games/bombarral/view.js", "Enter"],            // keys on the keyboard
  ["games/mortagua/view.js", "Enter"],
  ["games/penacova/view.js", "Enter"],
  ["games/corroios/view.js", /^(Space|Enter)$/],
  ["games/quemsoueu/characters.js", /\n/],         // the characters, each with its Portuguese name beside it
  ["games/quiz", /^[a-z]{2}( [a-z]{2})+$/],        // groups of countries, by code
  ["games/quiz", /^primary qz-\w+$/],              // button classes
  ["games/quiz/boards.js", /^(Enter|Backspace)$/], // keys
  ["games/quiz/view.js", "input, textarea, select, dialog"],
  ["games/quiz/bank/facts.js", "Edvard Munch|Pablo Picasso"],
  ["games/quiz/bank/facts.js", /^[\p{Ll}, ]+$/u],  // words of other languages, which are the question
  ["games/quiz/bank/portugal.js", /./],            // names and sayings; test/quiz-facts holds the rest to msg()
  ["games/quiz/bank/portugal-pt.js", /./],         // the Portuguese of portugal.js
];

// The hub's catalogue may also hold words several games share.
export async function check(dir, lang) {
  const keys = new Set([...askedFor(dir).keys(), ...await tableText(dir)]), own = await catalogue(dir, lang), hub = dir ? await catalogue("", lang) : {};
  const used = dir ? keys : new Set([...keys, ...folders().flatMap(f => [...askedFor(f).keys()]), ...(await Promise.all(folders().map(tableText))).flat()]);
  return { keys, own, missing: [...keys].filter(k => !(k in own) && !(k in hub)), unused: Object.keys(own).filter(k => !used.has(k)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [part, only] = process.argv.slice(2);
  for (const lang of only ? [only] : TRANSLATED) {
    if (part == null) {
      for (const dir of ["", ...folders()]) {
        const c = await check(dir, lang), s = await stray(dir);
        console.log(`${lang}  ${(dir || "hub").padEnd(12)} ${String(c.keys.size).padStart(4)} texts, ${c.missing.length} missing, ${c.unused.length} unused, ${s.length} not through t()`);
      }
    } else {
      const dir = part === "hub" ? "" : part, c = await check(dir, lang);
      console.log(`# missing from ${lang}\n` + c.missing.map(k => "  " + JSON.stringify(k) + ": \"\",").join("\n"));
      console.log("# unused\n" + c.unused.map(k => "  " + JSON.stringify(k)).join("\n"));
      console.log("# not through t()\n" + (await stray(dir)).map(s => `  ${s.where}  ${JSON.stringify(s.text)}`).join("\n"));
    }
  }
}
