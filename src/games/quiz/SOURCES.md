# Where the Quiz's facts come from

Everything was written for the hub: tables of plain facts, and pictures drawn by hand. Nothing was copied from a quiz or
a question bank. Checked on **30 December 2026** against the pages below; what was not looked up is said to be so.

## Countries (`bank/countries.js`)

| What | Source |
|---|---|
| Area, thousands of km² | Wikipedia, "List of countries and dependencies by area". Yemen keeps the UN figure (528), Pakistan is without Kashmir and Serbia without Kosovo |
| People, millions | United Nations World Population Prospects, 2024 revision, medium variant for 2026 (read on Worldometer) |
| Capitals | Wikipedia, "List of national capitals" |
| Where the capitals are | Wikipedia, and a public table of capital coordinates; all within 20 km |
| Land borders | Wikipedia, "List of countries and territories by number of land borders", and GeoDataSource's list |
| Continents, and how well known a country is | common knowledge and judgement |

The size and population quizzes only compare countries at least 1.5 times apart, so a newer figure can't turn an answer
over.

**Left out on purpose**

- Not in the table: Israel, Palestine, Taiwan, Kosovo, Western Sahara, the Vatican, and a few island states.
- Without a capital (more than one, being moved, or contested): Sri Lanka, Indonesia, Burundi, South Africa, Eswatini,
  Equatorial Guinea, Ivory Coast, Benin, Bolivia, Nauru, Yemen.
- `DISPUTED`: countries with a border in dispute are not asked about in the neighbours, shape and size quizzes.
- `UNSURE`: pairs that are or aren't neighbours depending on whom you ask never appear together in the neighbours quiz.
- Countries that lie in two continents are never used in "Odd one out".

## Flags (`flags.js`)

Drawn by hand from the published designs, simplified, on one 30×20 grid. Peru, Bolivia, Costa Rica, Venezuela, Haiti,
Guatemala, El Salvador and the Dominican Republic have the civil flag, without the arms. Flags that need detailed arms
to be told apart are left out. `ALIKE` lists the ones too close to be offered together (Chad and Romania, Indonesia and
Monaco…), and the tests hold the quizzes to it.

## Maps (`bank/shapes.js`, `bank/land.js`)

Simplified from **Natural Earth**, which is in the public domain, as packed in the npm package `world-atlas` 2.0.2 (ISC
licence; https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/, fetched on 30 December 2026): `countries-50m.json` for the
country shapes and the small islands, `land-110m.json` for the coast. Only the simplified outlines are kept here.

- Shapes: equal-area projection centred on the country, points thinned out, whole numbers in a box 300 across.
- Without a shape: the `DISPUTED` countries, and those under 2,500 km² or too coarse at this scale to be told by their
  outline.
- Far-off parts are left out of France, Norway, Spain, Portugal, the Netherlands, Ecuador and New Zealand (overseas
  departments, Svalbard, the Canaries, the Azores and Madeira, the Caribbean Netherlands, the Galápagos, the Chathams),
  and so is Hawaii.
- The world map is coast only, with no borders. Islands too small to see are drawn as a dot. Tuvalu isn't in the source
  and has a dot at its capital.
- Cross-check: the land borders in this map match the neighbours in `bank/countries.js`, but for three it can't show
  (Spain–Morocco at Ceuta and Melilla, Botswana–Zambia, Djibouti–Somalia).

## Other facts (`bank/facts.js`)

- **Read up on Wikipedia:** the years of all events, the element symbols, team sizes, the planets, most of the closest
  numbers, and many of the true-or-false statements.
- **From common knowledge, checked by a second reading only:** landmarks, dishes, animal groups, who made what, the words
  in other languages, sport words, families of things and most of "A bit of everything".
- **The likeliest to change one day:** 193 members of the United Nations; the Eiffel Tower's 330 m.
- Dishes, landmarks and works with more than one fair answer carry a `not` list: those are never offered as wrong.

## Portugal (`bank/portugal.js`, Portuguese in `bank/portugal-pt.js`)

Written for the hub and checked on 30 December 2026. Pages read in full: the Portuguese and English Wikipedia, Wiktionary
and Priberam. Others were seen only as search results: Diário da República, Visit Lisboa, the University of Coimbra,
Infopédia, RTP, Rádio Renascença, Observador, Diário de Notícias, ICNF, NATO and the council of Montalegre.

- **From general knowledge, not looked up:** about 110 of the 569.
- **Less certain than the rest:** the made-up convent sweets offered as wrong answers (someone may well bake one), honey
  in every poncha, and the origin of "Cair o Carmo e a Trindade", which one source tells differently. "Cada macaco no seu
  galho" was only found in Brazilian sources.
- **The likeliest to change one day:** the 230 members of parliament, and the ages to vote and to run for President.
- **Left out as disputed:** Lisbon being older than Rome, "bretões" for "canhões" in the anthem, the origin of
  "partir a loiça toda", and Olivença.
