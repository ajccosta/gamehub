// Makes a test file play the same games on every run and every machine. Importing it seeds Math.random and
// crypto.getRandomValues for the whole file (each test file is a process of its own).
//   budget(nodes)  a search budget in positions looked at, not time, with the levels' random pick seeded
//   cpu()          processor time used so far, in ms: for "is it quick enough" checks, since the clock on
//                  the wall also counts the time a busy machine spends on something else
//   seeded(seed, fn)  runs fn with the same luck each time, whatever ran before it
//   at(time, fn)      runs fn with Date.now() standing still at `time`
export const dice = seed => () => {   // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
let own = dice(1);
export const rand = () => own();
export const rng = n => Math.floor(own() * n);
Math.random = rand;
crypto.getRandomValues = a => a.map((_, i) => a[i] = own() * 2 ** 32);

export function seeded(seed, fn) {
  const was = own;
  own = dice(seed);
  try { return fn(); } finally { own = was; }
}
export function at(time, fn) {
  const { now } = Date;
  Date.now = () => time;
  try { return fn(); } finally { Date.now = now; }
}
export const budget = nodes => ({ ms: Infinity, nodes, rand });
export const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
