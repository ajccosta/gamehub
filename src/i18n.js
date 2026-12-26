// Languages. The English text in the code is the key: t("Your turn") looks it up in the chosen
// language's catalogue and shows the English when there's none, so English needs no files of its own
// and a missing translation is never a blank.
//
//   src/lang/<id>.js                 the hub's own text, and words every game can use
//   src/games/<folder>/lang/<id>.js  that game's text (looked up first, then the hub's)
// each `export default { "English text": "translated text" }`. A new language is one entry in
// LANGUAGES plus those files; test/i18n.test.mjs says what's missing from them.
//
//   const { t, msg, tr } = scope("sueca");
//   t("{name} leads", { name })              placeholders. Player names go in as they are: the default
//                                            ones ("Player 2", "Computer 1") are translated, others never
//   t("{n} {n|trick|tricks}", { n })         plurals: the word for n, one form for each of the
//                                            language's `plurals`, in that order
//   t("Draw##cards")                         what follows ## tells apart two uses of the same English
//                                            that translate differently; it is never shown
//
// Players in one room may read different languages, so the state they share, and every message,
// never holds translated text. A sentence kept there (a log line, why a move was refused) is
// msg("{name} drew {n}", {name, n}), plain JSON {k, v}, and each device shows it with tr(it). A
// value can be another msg. tr also takes a plain string: one it knows is translated and any other is shown as it
// is, so games saved before this read as they did. The rules and the computer players must never
// depend on the language.
//
// This file needs no page (the rules import it, and so do workers and Node, where all text stays
// English until setLanguage is called).

// `plurals`: the Intl.PluralRules categories the catalogue gives a form for; any other takes the last.
// `flag`: the shapes of a small flag, on a 30×20 grid, for the header's language button (flagSvg).
export const LANGUAGES = [
  { id: "en", name: "English", plurals: ["one", "other"],
    flag: '<path fill="#1f3a7a" d="M0 0h30v20H0z"/><path stroke="#fff" stroke-width="4" d="M0 0l30 20M30 0L0 20"/><path stroke="#d0283c" stroke-width="1.5" d="M0 0l30 20M30 0L0 20"/><path stroke="#fff" stroke-width="7" d="M15 0v20M0 10h30"/><path stroke="#d0283c" stroke-width="4" d="M15 0v20M0 10h30"/>' },
  { id: "pt-PT", name: "Português", plurals: ["one", "other"],
    flag: '<path fill="#1e7a3c" d="M0 0h12v20H0z"/><path fill="#d8283a" d="M12 0h18v20H12z"/><circle cx="12" cy="10" r="5" fill="#f6cf3c"/><path fill="#d8283a" d="M9 7h6v3.5a3 3 0 0 1-6 0z"/><path fill="#fff" d="M10.5 8.3h3v2.4a1.5 1.5 0 0 1-3 0z"/>' },
];
export const flagSvg = id => `<svg class="flag" viewBox="0 0 30 20" aria-hidden="true">${byId(id).flag}</svg>`;
const byId = id => LANGUAGES.find(l => l.id === id);
const primary = tag => tag.toLowerCase().split("-")[0];

let current = LANGUAGES[0], rules = new Intl.PluralRules("en");
const scopes = new Map();      // folder ("" the hub) -> {t, msg, tr}
const catalogues = new Map();  // language id -> Map(folder -> {english: translated})
const listeners = new Set();
// Keys looked up and not found, "folder: key", for the tests and for checking in a browser.
export const missing = new Set();

export const language = () => current.id;
// The tag for dates: the browser's own variety of the language (en-GB) if it has one.
export const locale = () => browserTags().find(tag => primary(tag) === primary(current.id)) || current.id;
const browserTags = () => (typeof navigator !== "undefined" && (navigator.languages || [navigator.language]) || []).filter(Boolean);
// The first of the browser's languages the hub has, else English.
export function browserLanguage(tags = browserTags()) {
  for (const tag of tags) {
    const l = LANGUAGES.find(l => l.id.toLowerCase() === tag.toLowerCase()) || LANGUAGES.find(l => primary(l.id) === primary(tag));
    if (l) return l.id;
  }
  return LANGUAGES[0].id;
}

const lookup = (dir, key) => {
  const cat = catalogues.get(current.id);
  return cat && (cat.get(dir)?.[key] ?? cardTexts.get(current.id + "/" + dir)?.[key] ?? cat.get("")?.[key]);
};
// The few texts of a game its card shows before the game's own catalogue is here (games/cards.js).
const cardTexts = new Map();   // "language id/folder" -> {english: translated}
export function cardText(dir, id, texts) {
  const at = id + "/" + dir;
  cardTexts.set(at, { ...cardTexts.get(at), ...texts });
}
const DEFAULT_NAME = /^(Player|Computer)( \d+)?$/;
// A seat's name as shown: the names the hub hands out are in the reader's language.
export const who = name => {
  const m = typeof name === "string" && current !== LANGUAGES[0] && name.match(DEFAULT_NAME);
  return m ? (lookup("", m[1]) ?? m[1]) + (m[2] || "") : name;
};
// A number as text, with `digits` decimals if given.
export const num = (n, digits) => current === LANGUAGES[0] ? (digits == null ? String(n) : n.toFixed(digits))
  : n.toLocaleString(current.id, { useGrouping: false, ...(digits == null ? { maximumFractionDigits: 20 } : { minimumFractionDigits: digits, maximumFractionDigits: digits }) });

function fill(dir, text, values, lang) {
  return text.replace(/\{(\w+)((?:\|[^{}|]*)*)\}/g, (all, name, forms) => {
    if (!values || !(name in values)) return all;
    const v = values[name];
    if (forms) {
      const list = forms.slice(1).split("|"), i = lang.plurals.indexOf((lang === current ? rules : new Intl.PluralRules(lang.id)).select(Number(v)));
      return list[i] ?? list[list.length - 1];
    }
    return typeof v === "number" ? num(v) : typeof v === "string" ? who(v) : show(dir, v);
  });
}
function translate(dir, key, values) {
  const found = lookup(dir, key);
  if (found != null) return fill(dir, found, values, current);
  if (current !== LANGUAGES[0]) missing.add(dir + ": " + key);
  return fill(dir, key.replace(/##.*$/s, ""), values, LANGUAGES[0]);
}
function show(dir, x) {
  if (x == null) return "";
  if (typeof x === "string") return lookup(dir, x) ?? x;
  if (typeof x === "number") return num(x);
  if (Array.isArray(x.l)) return x.l.map((y, i) => {
    const sep = i ? (i === x.l.length - 1 ? x.e : x.s) : "";
    return (lookup(dir, sep) ?? sep) + (typeof y === "string" ? who(y) : show(dir, y));
  }).join("");
  return typeof x.k === "string" ? translate(dir, x.k, x.v) : String(x);
}
const speaker = dir => ({
  t: (key, values) => translate(dir, key, values),
  msg: (key, values) => values ? { k: key, v: values } : { k: key },
  tr: x => show(dir, x),
});
export function scope(dir) {
  if (!scopes.has(dir)) scopes.set(dir, speaker(dir));
  return scopes.get(dir);
}
// A list for msg or tr: "A, B & C" is many([a, b, c], ", ", " & "). Its strings are names, as in
// placeholders; anything to translate goes in as a msg.
export const many = (items, sep = ", ", last = sep) => ({ l: items, s: sep, e: last });
export const { t, msg, tr } = scope("");
// The text of a game's tables (tagline, rules, settings), for the hub to show. It doesn't ask for the game's
// catalogue: that comes with the game (games/load.js).
const folder = game => game.lang ?? game.id;
export const gameText = game => scopes.get(folder(game)) || speaker(folder(game));

// Where a folder's catalogue is, from here.
export const catalogue = (dir, id) => dir ? `./games/${dir}/lang/${id}.js` : `./lang/${id}.js`;
async function load(id) {
  if (!catalogues.has(id)) catalogues.set(id, new Map());
  const cat = catalogues.get(id);
  if (id === LANGUAGES[0].id) return;
  await Promise.all([...scopes.keys()].filter(dir => !cat.has(dir)).map(dir =>
    import(catalogue(dir, id)).then(m => cat.set(dir, m.default), () => {})));  // none yet, or offline: English
}
// The catalogues of the folders that came since: of a game that's loading, and of whatever it brought along.
export async function loadText(game) {
  if (game) scope(folder(game));
  await load(wanted || current.id);
}
// Switches everything to a language of LANGUAGES, or to the browser's with "auto".
let wanted = null;
export async function setLanguage(choice) {
  const id = wanted = byId(choice) ? choice : browserLanguage();
  await load(id);
  if (wanted !== id || current.id === id) return;
  current = byId(id);
  rules = new Intl.PluralRules(id);
  if (typeof document !== "undefined") translatePage();
  for (const f of listeners) f(id);
}
// Runs f after every switch, to redraw what's on screen.
export const onLanguage = f => { listeners.add(f); return () => listeners.delete(f); };

// Text written in the HTML: an element marked data-t has its content (which may hold simple markup, but
// nothing with an id or a listener) and its attributes below translated; data-t="attrs" only those. A
// context for t (##...) can follow: data-t="attrs##of the game".
const ATTRS = ["title", "aria-label", "placeholder", "data-empty"];
const originals = new WeakMap();
export function translatePage(root = document) {
  document.documentElement.lang = current.id;
  for (const e of root.querySelectorAll("[data-t]")) {
    const [what, context] = e.dataset.t.split("##"), key = text => text + (context ? "##" + context : "");
    if (!originals.has(e)) originals.set(e, {
      html: what === "attrs" ? null : key(e.innerHTML.replace(/\s+/g, " ").trim()),
      attrs: ATTRS.filter(a => e.getAttribute(a)).map(a => [a, key(e.getAttribute(a))]),
    });
    const { html, attrs } = originals.get(e);
    if (html) e.innerHTML = t(html);
    for (const [a, text] of attrs) e.setAttribute(a, t(text));
  }
}
