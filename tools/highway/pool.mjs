// What the lobby offers: the names tracks go by (the word the game makes its seed from, and how it's
// written), every kind and size of track, and the cars, in the order the settings count them. Add to
// the ends: a room's settings are places in these lists.
export const MAPS = [["SINTRA", "Sintra"], ["ESTORIL", "Estoril"], ["ARRABIDA", "Arrábida"], ["MARAO", "Marão"], ["GERES", "Gerês"],
  ["NAZARE", "Nazaré"], ["EVORA", "Évora"], ["OBIDOS", "Óbidos"], ["TOMAR", "Tomar"], ["PENICHE", "Peniche"], ["SAGRES", "Sagres"],
  ["TAVIRA", "Tavira"], ["BRAGA", "Braga"], ["VISEU", "Viseu"], ["LAMEGO", "Lamego"], ["BEJA", "Beja"], ["ELVAS", "Elvas"], ["FARO", "Faro"],
  ["AVEIRO", "Aveiro"], ["CHAVES", "Chaves"], ["GUARDA", "Guarda"], ["MONSANTO", "Monsanto"], ["PIODAO", "Piódão"], ["SORTELHA", "Sortelha"]];
export const TYPES = ["voronoi", "circuit", "mixed", "tiles", "climb"];
export const SIZES = [30, 60, 120, 240];
export const HILLS = [0, 30, 60, 90]; // only a climb's road depends on them
export const CARS = ["sprint", "drifter", "muscle", "nimble", "gt", "wagon", "roadster", "rally", "trophy", "classic", "formula", "kart", "van", "pickup"];

// `node pool.mjs` prints every run of the exporter: "type size hills WORD" a line.
if (process.argv[1]?.endsWith("tools/highway/pool.mjs") || process.argv[1] === "pool.mjs")
  for (const t of TYPES) for (const s of SIZES) for (const h of t === "climb" ? HILLS : [60]) for (const [w] of MAPS) console.log(t, s, h, w);
