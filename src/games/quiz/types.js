// Every quiz type, a table entry each: the lobby's tiles, the rules, the view, the demo and the tests all read it, so
// adding or dropping one is adding or dropping its entry (and its picture in art.js, by id).
//   id, name, subject (SUBJECTS), kind (kinds.js), ask: the question's words, when they don't change
//   items: what it can ask about, each with a `level` (1 easy, 2 medium, 3 hard); none is asked twice in a game
//   make(item, rng) -> the rest of the question:
//     ask       the words, when they change
//     about     what it is about, big above the answers: {text} or a picture (PICTURES in art.js): {flag: "pt"}, …
//     options   [{text} or a picture, or both]   cols: how many side by side
//     right     the index (choice), indices (many, order: in the right order), number or place
//     after     a line to show with each option once it's over, or one text for the whole question
//     key       tells it from the others of its type, for questions made up as they go
// Text is msg(…), or a plain string where every language writes it alike. A question goes into the state only when it is
// asked, and what is right (SECRET in rules.js) leaves the host only when it is over.
import { COUNTRIES, CITIES, UNSURE, DISPUTED, country } from "./bank/countries.js";
import * as F from "./bank/facts.js";
import * as PT from "./bank/portugal.js";
import { FLAGS, lookAlike } from "./flags.js";
import { SHAPES } from "./bank/shapes.js";
import { LAND } from "./bank/land.js";
import { int, one, shuffled, some } from "./chance.js";
import { scope } from "../../i18n.js";

const { msg } = scope("quiz");

export const SUBJECTS = [
  { id: "flags", name: msg("Flags") }, { id: "world", name: msg("The world") }, { id: "nature", name: msg("Nature and science") },
  { id: "culture", name: msg("History and culture") }, { id: "portugal", name: msg("Portugal") }, { id: "head", name: msg("Quick thinking") },
];

const text = x => ({ text: x });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const row = (r, ...names) => ({ ...Object.fromEntries(names.map((n, i) => [n, r[i]])), level: r[r.length - 1] });
// Questions made up as they go: as many as a long game can want, a third of each level.
const made = Array.from({ length: 90 }, (_, n) => ({ n, level: n % 3 + 1 }));

// The right answer among wrong ones, in a random order.
function mixed(rng, right, wrong) {
  const options = shuffled(rng, [right, ...wrong]);
  return { options, right: options.indexOf(right) };
}
// Three wrong countries for one: known about as well, mostly from its own continent, and `fits(c, taken)`.
function wrongCountries(rng, c, fits = () => true, n = 3) {
  const known = COUNTRIES.filter(o => o.id !== c.id && o.level <= Math.max(2, c.level)), ok = (o, taken) => fits(o, taken);
  const near = some(rng, known.filter(o => o.continent === c.continent), n - 1, ok);
  return [...near, ...some(rng, known.filter(o => !near.includes(o)), n - near.length, (o, taken) => ok(o, [...near, ...taken]))];
}
const flagged = COUNTRIES.filter(c => FLAGS[c.id]);
const flagFits = c => (o, taken) => !!FLAGS[o.id] && ![c, ...taken].some(x => lookAlike(x.id, o.id));
// A capital that is named after its country, or the other way round, gives itself away.
const bare = m => m.k.replace(/##.*/, "").normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();
const capitals = COUNTRIES.filter(c => c.capital && !bare(c.capital).includes(bare(c.name).slice(0, 5)) && !bare(c.name).includes(bare(c.capital).slice(0, 5)));
const withCapital = o => capitals.includes(o);

const unsure = new Set(UNSURE.flatMap(p => { const [a, b] = p.split(" "); return [`${a} ${b}`, `${b} ${a}`]; }));
const undisputed = COUNTRIES.filter(c => !DISPUTED.includes(c.id));

// Countries far enough apart in `by` to put in order: each at least `apart` times the one before.
function ladder(rng, from, by, n, apart, near = 60) {
  const all = COUNTRIES.filter(c => c.level <= Math.max(2, from.level) && !DISPUTED.includes(c.id) && Math.max(c[by] / from[by], from[by] / c[by]) < near);
  const clear = (a, b) => Math.max(a[by] / b[by], b[by] / a[by]) >= apart;
  return shuffled(rng, [from, ...some(rng, all, n - 1, (c, taken) => c !== from && clear(c, from) && taken.every(x => clear(c, x)))]);
}
const ranked = (list, by) => list.map((_, i) => i).sort((a, b) => list[a][by] - list[b][by]);
const area = c => c.area >= 10 ? msg("{n} thousand km²", { n: Math.round(c.area) }) : msg("{n} km²", { n: Math.round(c.area * 1000) });
const people = c => c.people >= 1 ? msg("{n} million people", { n: Math.round(c.people) }) : msg("{n} thousand people", { n: Math.round(c.people * 1000) });
const comparable = undisputed.filter(c => c.level < 3 && c.area > 1);
const biggest = (by, say) => (c, rng) => {
  const list = ladder(rng, c, by, 4, 1.5, 25);
  return { options: list.map(x => text(x.name)), right: ranked(list, by).pop(), after: list.map(say) };
};

const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
export const roman = n => ROMAN.reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");
// Three other numbers near one, all different and above nothing.
const nearby = (rng, n, steps) => some(rng, [...new Set(steps.flatMap(s => [n - s, n + s]))].filter(x => x > 0 && x !== n), 3);

// Kinds of question made of a plain table, each a part of an entry below: rows of question, right answer, three wrong
// ones and maybe a line for afterwards; statements that are true or not; numbers to come close to; years of events.
const asked = (rows, ...more) => ({ kind: "choice", items: rows.map(r => row(r, "ask", "right", "wrong", ...more)),
  make(x, rng) { const m = mixed(rng, x.right, x.wrong); return { ask: x.ask, options: m.options.map(text), right: m.right, ...(x.after ? { after: x.after } : {}) }; } });
const claims = rows => ({ kind: "choice", ask: msg("True or false?"), items: rows.map(r => row(r, "says", "is")),
  make: s => ({ about: text(s.says), options: [text(msg("True")), text(msg("False"))], cols: 2, right: s.is ? 0 : 1 }) });
const numbers = rows => ({ kind: "number", items: rows.map(r => row(r, "ask", "n", "off")), make: x => ({ ask: x.ask, right: x.n, off: x.off }) });
const years = rows => ({ kind: "number", ask: msg("In which year? The closest wins"), items: rows.map(r => row(r, "name", "year")),
  make: e => ({ about: text(e.name), right: e.year, off: Math.round(Math.max(20, Math.min(400, (2030 - e.year) * .3))), year: true }) });

const TEXT_YEARS = F.EVENTS.map(r => row(r, "name", "year"));
const FIGURES = ["circle", "square", "triangle", "star"];
const COUNT_WHAT = { circle: msg("How many circles are there?"), square: msg("How many squares are there?"), triangle: msg("How many triangles are there?"), star: msg("How many stars are there?") };

// A type with no questions is left out. Country from shape and the map wait for outlines in bank/shapes.js and bank/land.js.
export const TYPES = [
  { id: "flag", name: msg("Country from flag"), subject: "flags", kind: "choice", ask: msg("Which country has this flag?"), items: flagged,
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, flagFits(c))); return { about: { flag: c.id }, options: m.options.map(o => text(o.name)), right: m.right }; } },
  { id: "whichflag", name: msg("Flag from country"), subject: "flags", kind: "choice", ask: msg("Which is this country's flag?"), items: flagged,
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, flagFits(c))); return { about: text(c.name), options: m.options.map(o => ({ flag: o.id })), cols: 2, right: m.right, after: m.options.map(o => o.name) }; } },
  { id: "peek", name: msg("Flag bit by bit"), subject: "flags", kind: "choice", ask: msg("Whose flag is appearing? The sooner, the more points"), items: flagged, steep: true,
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, flagFits(c))); return { about: { peek: c.id, tiles: shuffled(rng, Array.from({ length: 24 }, (_, i) => i)) }, options: m.options.map(o => text(o.name)), right: m.right }; } },

  { id: "shape", name: msg("Country from shape"), subject: "world", kind: "choice", ask: msg("Which country has this shape?"), items: undisputed.filter(c => SHAPES[c.id]),
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, o => !!SHAPES[o.id])); return { about: { shape: c.id }, options: m.options.map(o => text(o.name)), right: m.right }; } },
  { id: "map", name: msg("Find it on the map"), subject: "world", kind: "map", ask: msg("Where is this city? The closest pin wins"),
    items: LAND ? [...CITIES.map(r => row(r, "name", "lat", "lon")), ...COUNTRIES.filter(c => c.capital).map(c => ({ name: c.capital, lat: c.lat, lon: c.lon, level: c.level }))] : [],
    make: p => ({ about: text(p.name), right: [p.lat, p.lon] }) },
  { id: "capital", name: msg("Capital cities"), subject: "world", kind: "choice", ask: msg("What is this country's capital?"), items: capitals,
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, withCapital)); return { about: text(c.name), options: m.options.map(o => text(o.capital)), right: m.right }; } },
  { id: "capitalof", name: msg("Country from capital"), subject: "world", kind: "choice", ask: msg("This is the capital of which country?"), items: capitals,
    make(c, rng) { const m = mixed(rng, c, wrongCountries(rng, c, withCapital)); return { about: text(c.capital), options: m.options.map(o => text(o.name)), right: m.right }; } },
  { id: "border", name: msg("Neighbours"), subject: "world", kind: "many", ask: msg("Which share a land border with this country? Pick them all"), items: undisputed.filter(c => c.near.length > 1),
    make(c, rng) {
      const near = some(rng, c.near.map(country), int(rng, 2, Math.min(3, c.near.length)), o => !unsure.has(`${c.id} ${o.id}`));
      const far = wrongCountries(rng, c, o => !c.near.includes(o.id) && !unsure.has(`${c.id} ${o.id}`), 6 - near.length);
      const options = shuffled(rng, [...near, ...far]);
      return { about: text(c.name), options: options.map(o => text(o.name)), cols: 2, right: options.map((o, i) => near.includes(o) ? i : -1).filter(i => i >= 0) };
    } },
  { id: "bigger", name: msg("Biggest country"), subject: "world", kind: "choice", ask: msg("Which of these countries is the biggest?"), items: comparable, make: biggest("area", area) },
  { id: "people", name: msg("Most people"), subject: "world", kind: "choice", ask: msg("Which of these countries has the most people?"), items: comparable, make: biggest("people", people) },
  { id: "sizes", name: msg("Small to big"), subject: "world", kind: "order", ask: msg("Put these countries in order, from the smallest to the biggest"), items: comparable,
    make(c, rng) { const list = ladder(rng, c, "area", 4, 1.6); return { options: list.map(x => text(x.name)), right: ranked(list, "area"), after: list.map(area) }; } },
  { id: "landmark", name: msg("Landmarks"), subject: "world", kind: "choice", ask: msg("Which country is this in?"), items: F.LANDMARKS.map(r => row(r, "name", "in", "not")),
    make(l, rng) { const c = country(l.in), m = mixed(rng, c, wrongCountries(rng, c, o => !l.not.split(" ").includes(o.id))); return { about: text(l.name), options: m.options.map(o => text(o.name)), right: m.right }; } },
  { id: "language", name: msg("Which language?"), subject: "world", kind: "choice", items: F.WORDS.map(r => row(r, "means", "word", "lang")),
    make(w, rng) {
      const kin = id => F.LANGUAGES[id][1], wrong = some(rng, Object.keys(F.LANGUAGES), 3, (id, taken) => ![w.lang, ...taken].some(x => kin(x) === kin(id)));
      const m = mixed(rng, w.lang, wrong);
      return { ask: msg("In which language does this say {words}?", { words: w.means }), about: text(w.word), options: m.options.map(id => text(F.LANGUAGES[id][0])), right: m.right };
    } },

  { id: "planet", name: msg("Planets"), subject: "nature", kind: "choice", items: F.PLANET_FACTS.map(r => row(r, "ask", "planet")),
    make(p, rng) {
      const m = mixed(rng, p.planet, some(rng, F.PLANETS.map(x => x[0]).filter(id => id !== p.planet), 3));
      return { ask: p.ask, options: m.options.map(id => ({ planet: id, text: F.PLANETS.find(x => x[0] === id)[1] })), cols: 2, right: m.right };
    } },
  { id: "element", name: msg("Chemical elements"), subject: "nature", kind: "choice", ask: msg("Which element is this?"), items: F.ELEMENTS.map(r => row(r, "symbol", "name")),
    make(e, rng) { const m = mixed(rng, e.name, some(rng, F.ELEMENTS.filter(x => x[0] !== e.symbol && x[2] <= Math.max(2, e.level)), 3).map(x => x[1])); return { about: { element: e.symbol }, options: m.options.map(text), right: m.right }; } },
  { id: "symbol", name: msg("Element symbols"), subject: "nature", kind: "choice", ask: msg("What is this element's symbol?"), items: F.ELEMENTS.map(r => row(r, "symbol", "name")),
    make(e, rng) {
      const others = F.ELEMENTS.map(x => x[0]).filter(s => s !== e.symbol), alike = some(rng, others.filter(s => s[0] === e.symbol[0]), 2);
      const m = mixed(rng, e.symbol, [...alike, ...some(rng, others.filter(s => !alike.includes(s)), 3 - alike.length)]);
      return { about: text(e.name), options: m.options.map(s => ({ element: s })), cols: 2, right: m.right };
    } },
  { id: "animal", name: msg("Animal groups"), subject: "nature", kind: "choice", ask: msg("What kind of animal is this?"), items: F.ANIMALS.map(r => row(r, "name", "group")),
    make(a, rng) { const m = mixed(rng, a.group, some(rng, Object.keys(F.GROUPS).filter(g => g !== a.group), 3)); return { about: text(a.name), options: m.options.map(g => text(F.GROUPS[g])), cols: 2, right: m.right }; } },
  { id: "howmany", name: msg("Closest number"), subject: "nature", ...numbers(F.NUMBERS) },
  { id: "true", name: msg("True or false?"), subject: "nature", ...claims(F.STATEMENTS) },

  { id: "year", name: msg("Guess the year"), subject: "culture", ...years(F.EVENTS) },
  { id: "timeline", name: msg("Timeline"), subject: "culture", kind: "order", ask: msg("What came first? Put these in order, from the oldest"), items: TEXT_YEARS,
    make(e, rng) {
      const apart = [25, 12, 5][e.level - 1], list = shuffled(rng, [e, ...some(rng, TEXT_YEARS, 3, (x, taken) => x.level <= Math.max(2, e.level) && [e, ...taken].every(y => Math.abs(x.year - y.year) >= apart))]);
      return { options: list.map(x => text(x.name)), right: ranked(list, "year"), after: list.map(x => String(x.year)) };
    } },
  { id: "who", name: msg("Who was it?"), subject: "culture", kind: "choice", items: F.WORKS.map(r => row(r, "field", "work", "who", "not")),
    make(w, rng) {
      const fits = o => o.k !== w.who.k && !w.not.split("|").includes(o.k), m = mixed(rng, w.who, some(rng, F.WORKS.filter(x => x[0] === w.field).map(x => x[2]), 3, fits));
      return { ask: F.FIELDS[w.field].ask, about: text(w.work), options: m.options.map(text), right: m.right };
    } },
  { id: "food", name: msg("Food"), subject: "culture", kind: "choice", ask: msg("Which country is this dish best known from?"), items: F.FOOD.map(r => row(r, "name", "from", "not")),
    make(d, rng) { const c = country(d.from), m = mixed(rng, c, wrongCountries(rng, c, o => !d.not.split(" ").includes(o.id))); return { about: text(d.name), options: m.options.map(o => text(o.name)), right: m.right }; } },
  { id: "team", name: msg("Players in a team"), subject: "culture", kind: "choice", ask: msg("How many of one team are playing at the start?"), items: F.TEAMS.map(r => row(r, "sport", "n")),
    make(s, rng) { const m = mixed(rng, s.n, nearby(rng, s.n, [1, 2, 3, 4])); return { about: text(s.sport), options: m.options.map(n => text(String(n))), cols: 2, right: m.right }; } },
  { id: "sport", name: msg("Sport words"), subject: "culture", kind: "choice", ask: msg("In which sport would you hear this?"), items: F.SPORT_WORDS.map(r => row(r, "word", "sport")),
    make(s, rng) { const m = mixed(rng, s.sport, some(rng, F.SPORT_WORDS.map(x => x[1]).filter(x => x !== s.sport), 3)); return { about: text(s.word), options: m.options.map(text), cols: 2, right: m.right }; } },
  { id: "mix", name: msg("A bit of everything"), subject: "culture", ...asked(F.TRIVIA) },

  ...Object.entries({
    geography: msg("Portuguese places"), language: msg("Portuguese language"), people: msg("Portuguese people"), food: msg("Portuguese food"), flag: msg("Portuguese flags and symbols"),
    history: msg("Portuguese history"), sport: msg("Portuguese sport"), life: msg("Only in Portugal"),
  }).map(([topic, name]) => ({ id: `pt-${topic}`, name, subject: "portugal", ...asked(PT.PT_TRIVIA[topic], "after") })),
  { id: "pt-sayings", name: msg("Portuguese sayings"), subject: "portugal", kind: "choice", ask: msg("What does this Portuguese saying mean?"), items: PT.PT_SAYINGS.map(r => row(r, "says", "right", "wrong")),
    make(x, rng) { const m = mixed(rng, x.right, x.wrong); return { about: text(x.says), options: m.options.map(text), right: m.right }; } },
  { id: "pt-true", name: msg("Portugal: true or false?"), subject: "portugal", ...claims(PT.PT_STATEMENTS) },
  { id: "pt-numbers", name: msg("Portugal in numbers"), subject: "portugal", ...numbers(PT.PT_NUMBERS) },
  { id: "pt-year", name: msg("Portugal: guess the year"), subject: "portugal", ...years(PT.PT_EVENTS) },

  { id: "odd", name: msg("Odd one out"), subject: "head", kind: "choice", ask: msg("Which one doesn't belong?"), items: made,
    make({ n }, rng) {
      // By turns: any family of things, animals by group, countries by continent.
      const places = Object.keys(F.CONTINENT_OTHERS).map(k => ({ others: F.CONTINENT_OTHERS[k], of: COUNTRIES.filter(c => c.continent === k && c.level < 3 && !["ru", "tr", "eg", "kz", "cy", "ge", "az", "am", "id"].includes(c.id)).map(c => c.name) }));
      const beasts = Object.keys(F.GROUPS).map(k => ({ others: F.OTHERS_ARE[k], of: F.ANIMALS.filter(a => a[1] === k && a[2] < 3).map(a => a[0]) }));
      const [most, other] = some(rng, [() => one(rng, F.FAMILIES), () => beasts, () => places][n % 3 ? 0 : n % 2 + 1]().filter(g => g.of.length > 2), 2);
      const m = mixed(rng, one(rng, other.of), some(rng, most.of, 3));
      return { options: m.options.map(text), cols: 2, right: m.right, after: most.others, key: m.options.map(o => o.k).sort().join() };
    } },
  { id: "sums", name: msg("Quick sums"), subject: "head", kind: "exact", ask: msg("What does it come to?"), items: made,
    make({ n, level }, rng) {
      const top = [20, 60, 150][level - 1], plus = () => { const a = int(rng, 5, top), b = int(rng, 5, top); return [`${a} + ${b}`, a + b]; };
      const minus = () => { const a = int(rng, 5, top), b = int(rng, 5, top); return [`${a + b} − ${a}`, b]; };
      const times = () => { const a = int(rng, 3, [9, 12, 19][level - 1]), b = int(rng, 3, 9); return [`${a} × ${b}`, a * b]; };
      const both = () => { const [s, v] = times(), c = int(rng, 2, 20); return [`${s} + ${c}`, v + c]; };
      const [sum, right] = [plus, minus, times, both][Math.floor(n / 3) % 4]();
      return { about: text(sum), right };
    } },
  { id: "next", name: msg("What comes next?"), subject: "head", kind: "exact", ask: msg("Which number comes next?"), items: made,
    make({ n, level }, rng) {
      const from = int(rng, 1, 12), by = int(rng, 2, 4 + 3 * level);
      const RULES = [
        i => from + by * i, i => from + 40 - Math.min(by, 8) * i, i => from * (from > 5 ? 2 : 2 + by % 2) ** i, i => (i + from) ** 2 + by, i => from + i * (i + 1) / 2 * Math.min(by, 4), i => from + (i % 2 ? by * 3 : 0) + i * 2,
      ];
      const rule = RULES[(level === 1 ? 0 : level === 2 ? 2 : 3) + Math.floor(n / 3) % (level === 3 ? 3 : 2)], shown = level === 1 ? 4 : 5;
      return { about: text(Array.from({ length: shown }, (_, i) => rule(i)).join(", ") + ", ?"), right: rule(shown) };
    } },
  { id: "roman", name: msg("Roman numerals"), subject: "head", kind: "choice", ask: msg("Which number is this?"), items: made,
    make({ level }, rng) {
      const n = int(rng, ...[[4, 49], [50, 399], [400, 2030]][level - 1]), m = mixed(rng, n, nearby(rng, n, [[1, 2, 5, 10], [10, 20, 50, 4], [100, 10, 200, 50]][level - 1]));
      return { about: text(roman(n)), options: m.options.map(x => text(String(x))), cols: 2, right: m.right };
    } },
  { id: "count", name: msg("Count the shapes"), subject: "head", kind: "choice", items: made,
    make({ level }, rng) {
      const what = one(rng, FIGURES), n = int(rng, 3 + level * 2, 6 + level * 3), all = [10, 18, 28][level - 1] + int(rng, 0, 3);
      // On a grid of 8 × 5, each a little off its place, so that none covers another.
      const spots = shuffled(rng, Array.from({ length: 40 }, (_, i) => i)).slice(0, Math.max(all, n + 4)), others = FIGURES.filter(f => f !== what);
      const m = mixed(rng, n, nearby(rng, n, [1, 2, 3]));
      return { ask: COUNT_WHAT[what], about: { figures: spots.map((s, i) => [i < n ? what : one(rng, others), s % 8 * 10 + int(rng, 4, 6), Math.floor(s / 8) * 10 + int(rng, 4, 6), int(rng, 0, 3)]).sort((a, b) => a[2] - b[2] || a[1] - b[1]) },
        options: m.options.map(x => text(String(x))), cols: 2, right: m.right };
    } },
  { id: "tile", name: msg("The different tile"), subject: "head", kind: "choice", ask: msg("One tile isn't like the others. Which?"), items: made,
    make({ level }, rng) {
      const n = [9, 12, 16][level - 1], look = [int(rng, 0, 4), int(rng, 0, 3), int(rng, 0, 3)], odd = look.slice(), right = int(rng, 0, n - 1);
      // The easy ones differ in colour, the others by a quarter turn.
      if (level === 1) odd[1] = (odd[1] + int(rng, 1, 3)) % 4; else odd[2] = (odd[2] + int(rng, 1, 3)) % 4;
      return { options: Array.from({ length: n }, (_, i) => ({ tile: i === right ? odd : look })), cols: n === 9 ? 3 : 4, right, key: [look, odd, right].join() };
    } },
].filter(x => x.items.length);
export const typeById = id => TYPES.find(x => x.id === id);

// The whole question, as the rules keep it.
export function ask(type, item, rng) {
  const made = type.make(item, rng);
  const q = { type: type.id, kind: type.kind, ask: type.ask, ...made };
  if (type.steep) q.steep = true;
  q.key = `${type.id}:${made.key || JSON.stringify([made.ask, made.about, made.ask || made.about ? 0 : made.options])}`;
  return q;
}
