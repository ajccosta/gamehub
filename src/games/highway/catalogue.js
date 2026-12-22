// Made by tools/highway from the game's own code; change it there, not here.
import { scope } from "../../i18n.js";

const { msg } = scope("highway");

// ratings: speed, acceleration, handling, grip, brakes, off-road, 0 to 1 as in the game's garage.
export const CARS = [
  {"id":"sprint","name":msg("Sprint"),"blurb":msg("All-rounder. Grips, but lets go if you push it."),"kmh":162,"paint":[0.86,0.12,0.16],"ratings":[0.4375,0.4167,0.2578,0.2321,0.4286,0]},
  {"id":"drifter","name":msg("Drifter"),"blurb":msg("Loose tail and quick steering. Slides through corners."),"kmh":158,"paint":[1,0.5,0.05],"ratings":[0.375,0.4909,0.5156,0.0804,0.5584,0]},
  {"id":"muscle","name":msg("Muscle"),"blurb":msg("Huge power, heavy nose. Fast in a straight line."),"kmh":187,"paint":[0.12,0.38,0.9],"ratings":[0.875,0.931,0,0.2679,0.3793,0]},
  {"id":"nimble","name":msg("Nimble"),"blurb":msg("Light and sharp. Turns anywhere, runs out of top speed."),"kmh":144,"paint":[0.2,0.78,0.3],"ratings":[0.125,0.7263,0.7031,0.7679,0.8797,0]},
  {"id":"gt","name":msg("GT"),"blurb":msg("Fast and planted, with big brakes. Hard to unsettle."),"kmh":180,"paint":[0.95,0.95,0.95],"ratings":[0.75,0.7692,0.2188,1,0.978,0]},
  {"id":"wagon","name":msg("Wagon"),"blurb":msg("Long, boxy estate. Steady as a rock, slow to turn in."),"kmh":166,"paint":[0.42,0.08,0.12],"ratings":[0.5,0.4,0,0.6696,0.3333,0.3]},
  {"id":"roadster","name":msg("Roadster"),"blurb":msg("Sixties open-top. Quick off the line, soft, and the tail steps out."),"kmh":169,"paint":[0.2,0.53,0.51],"ratings":[0.5625,0.9444,0.4516,0.2143,0.5212,0]},
  {"id":"rally","name":msg("Rally"),"blurb":msg("Short, light hatch on long springs. At home on dirt and snow."),"kmh":155,"paint":[0.1,0.3,0.75],"ratings":[0.3125,0.7143,0.6063,0.3304,0.7687,1]},
  {"id":"trophy","name":msg("Trophy"),"blurb":msg("Big-winged rally coupe. Fast on gravel, a handful on tarmac."),"kmh":173,"paint":[0.92,0.78,0.1],"ratings":[0.625,0.92,0.3281,0.2054,0.6,0.8]},
  {"id":"classic","name":msg("Classic"),"blurb":msg("Seventies rally saloon. Rear-happy and slow, loves a loose road."),"kmh":144,"paint":[0.9,0.9,0.85],"ratings":[0.125,0.56,0.5156,0.125,0.5714,0.9]},
  {"id":"formula","name":msg("Formula"),"blurb":msg("Open wheels and wings. Grips like nothing else, hates dirt."),"kmh":194,"paint":[0.05,0.42,0.24],"ratings":[1,1,0.5031,1,1,0]},
  {"id":"kart","name":msg("Kart"),"blurb":msg("Tiny and twitchy. Turns on the spot, tops out early."),"kmh":94,"paint":[0.85,0.15,0.55],"ratings":[0,0.6615,0.9031,0.8571,0.8681,0.1]},
  {"id":"van","name":msg("Van"),"blurb":msg("Tall panel van. Slow to get going, leans in the corners."),"kmh":148,"paint":[0.35,0.62,0.9],"ratings":[0.1875,0.1176,0,0.375,0.1345,0.4]},
  {"id":"pickup","name":msg("Pickup"),"blurb":msg("High, heavy and tough. Big tyres that dig in on dirt."),"kmh":162,"paint":[0.62,0.52,0.3],"ratings":[0.4375,0.5625,0.0312,0.375,0.3393,0.85]},
];

// The tracks to pick from: a name, and the game's seed for it (what typing the name there gives).
export const MAPS = [
  {"name":"Sintra","seed":329630},
  {"name":"Estoril","seed":997531},
  {"name":"Arrábida","seed":196789},
  {"name":"Marão","seed":493379},
  {"name":"Gerês","seed":334525},
  {"name":"Nazaré","seed":692440},
  {"name":"Évora","seed":717530},
  {"name":"Óbidos","seed":415043},
  {"name":"Tomar","seed":544452},
  {"name":"Peniche","seed":421439},
  {"name":"Sagres","seed":530332},
  {"name":"Tavira","seed":193822},
  {"name":"Braga","seed":717088},
  {"name":"Viseu","seed":257891},
  {"name":"Lamego","seed":110530},
  {"name":"Beja","seed":734701},
  {"name":"Elvas","seed":839058},
  {"name":"Faro","seed":203987},
  {"name":"Aveiro","seed":404275},
  {"name":"Chaves","seed":803069},
  {"name":"Guarda","seed":817117},
  {"name":"Monsanto","seed":793056},
  {"name":"Piódão","seed":588613},
  {"name":"Sortelha","seed":924043},
];
