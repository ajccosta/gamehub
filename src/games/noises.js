// Sounds many games share, made with the hub's kit (src/sound.js). Each takes the kit ({tone, noise})
// and options, so that a game's table (its sounds.js) is mostly a list of these. All are short and
// quiet: they are heard hundreds of times in an evening. `at` is when it starts, in seconds.

// Things on a table.
export const card = ({ noise }, { at = 0, gain = .16 } = {}) => noise({ at, len: .07, filter: "bandpass", f: [[0, 1800], [1, 4200]], q: .8, gain, attack: .01 });
export const cards = (kit, n = 3, { at = 0, gap = .09 } = {}) => { for (let i = 0; i < Math.min(n, 8); i++) card(kit, { at: at + i * gap, gain: .13 }); };
export const shuffle = ({ noise }, { at = 0 } = {}) => { for (let i = 0; i < 7; i++) noise({ at: at + i * .045, len: .04, filter: "bandpass", f: 2400 + i * 150, q: 1, gain: .1 }); };
export const wood = ({ tone, noise }, { at = 0, f = 320, gain = .2 } = {}) => {
  tone({ at, len: .09, type: "sine", f: [[0, f], [1, f * .7]], gain });
  noise({ at, len: .025, filter: "bandpass", f: f * 5, q: 1, gain: gain * .7, attack: .001 });
};
export const stone = ({ tone, noise }, { at = 0, f = 900, gain = .14 } = {}) => {
  tone({ at, len: .06, type: "triangle", f: [[0, f], [1, f * .85]], gain, attack: .001 });
  noise({ at, len: .02, filter: "highpass", f: 3000, gain: gain * .8, attack: .001 });
};
export const hops = (kit, n = 1, { at = 0, gap = .15, f = 320, rise = 1.03 } = {}) => { for (let i = 0; i < Math.min(n, 24); i++) wood(kit, { at: at + i * gap, f: f * rise ** Math.min(i, 12), gain: .15 }); };
export const dice = (kit, { at = 0, len = .5, n = 2 } = {}) => {
  // Knocks that come further apart as the dice settle, with a last one for each die.
  for (let i = 0; i < 6; i++) wood(kit, { at: at + len * (i / 6) ** 1.4, f: 420 + (i * 137) % 260, gain: .1 });
  for (let i = 0; i < Math.min(n, 3); i++) wood(kit, { at: at + len + i * .05, f: 360 - i * 30, gain: .16 });
};
export const coin = ({ tone }, { at = 0, f = 1500, gain = .08 } = {}) => {
  tone({ at, len: .06, type: "triangle", f, gain, attack: .002 });
  tone({ at: at + .05, len: .2, type: "triangle", f: f * 1.335, gain, attack: .002 });
};
export const hammer = (kit, { at = 0, n = 2 } = {}) => { for (let i = 0; i < n; i++) wood(kit, { at: at + i * .13, f: 240 + i * 25, gain: .22 }); };
export const rustle = ({ noise }, { at = 0, len = .22, gain = .1 } = {}) => {
  noise({ at, len: len * .6, filter: "bandpass", f: 3200, q: .6, gain, attack: .04 });
  noise({ at: at + len * .4, len: len * .6, filter: "bandpass", f: 2300, q: .6, gain: gain * .8, attack: .04 });
};
export const scribble = ({ noise }, { at = 0 } = {}) => { for (let i = 0; i < 3; i++) noise({ at: at + i * .07, len: .06, filter: "bandpass", f: i % 2 ? 3400 : 2700, q: 2, gain: .1, attack: .015 }); };

// Short signals.
export const click = ({ tone }, { at = 0, f = 700, gain = .08 } = {}) => tone({ at, len: .04, type: "triangle", f, gain, attack: .002 });
export const pop = ({ tone }, { at = 0, f = 420, gain = .16 } = {}) => tone({ at, len: .08, type: "sine", f: [[0, f], [1, f * 2.1]], gain, attack: .003 });
export const buzz = ({ tone }, { at = 0, f = 130, len = .22, gain = .08 } = {}) => tone({ at, len, type: "sawtooth", f: [[0, f], [1, f * .75]], gain, attack: .01 });
export const notes = ({ tone }, list, { at = 0, gap = .09, len = .18, type = "triangle", gain = .11 } = {}) => list.forEach((f, i) => tone({ at: at + i * gap, len, type, f, gain, attack: .008 }));
export const chime = (kit, o) => notes(kit, [659, 988], o);
export const sad = (kit, o) => notes(kit, [392, 330, 262], { gap: .13, ...o });
export const fanfare = (kit, o) => notes(kit, [523, 659, 784, 1047], o);
export const bell = ({ tone }, { at = 0, f = 880, gain = .1 } = {}) => {
  tone({ at, len: .7, type: "sine", f, gain, attack: .003 });
  tone({ at, len: .35, type: "sine", f: f * 2.76, gain: gain * .35, attack: .003 });
};
export const whistle = ({ tone }, { at = 0, len = .28, gain = .06 } = {}) => {
  tone({ at, len, type: "square", f: [[0, 2100], [.2, 2350], [1, 2300]], gain: gain * .5, attack: .02 });
  tone({ at, len, type: "sine", f: 2420, gain, attack: .02 });
};

// Air, water and weight.
export const swoosh = ({ noise }, { at = 0, len = .25, up = true, gain = .13 } = {}) => noise({ at, len, filter: "bandpass", f: up ? [[0, 500], [1, 2600]] : [[0, 2600], [1, 500]], q: 1.2, gain, attack: len * .3 });
export const slide = ({ tone }, { at = 0, len = .5, up = true, gain = .1 } = {}) => tone({ at, len, type: "triangle", f: up ? [[0, 300], [1, 900]] : [[0, 900], [1, 220]], gain, attack: .02 });
export const splash = ({ noise, tone }, { at = 0, gain = .22 } = {}) => {
  noise({ at, len: .4, filter: "lowpass", f: [[0, 3500], [1, 400]], gain, attack: .01 });
  tone({ at: at + .12, len: .12, type: "sine", f: [[0, 300], [1, 700]], gain: gain * .5 });
};
export const thud = ({ tone, noise }, { at = 0, f = 110, gain = .3 } = {}) => {
  tone({ at, len: .16, type: "sine", f: [[0, f], [1, f * .5]], gain });
  noise({ at, len: .06, filter: "lowpass", f: 500, gain: gain * .5 });
};
export const boom = ({ tone, noise }, { at = 0, len = .5, gain = .3 } = {}) => {
  noise({ at, len, filter: "lowpass", f: [[0, 1400], [1, 90]], gain, attack: .003 });
  tone({ at, len: len * .7, type: "sine", f: [[0, 120], [1, 38]], gain: gain * .9 });
};
// Something hit, `v` from 0 (barely) to 1 (as hard as it goes).
export const knock = ({ tone, noise }, v = .5, { f = 500, at = 0 } = {}) => {
  const gain = .05 + .2 * Math.min(1, Math.max(0, v));
  tone({ at, len: .06, type: "triangle", f: [[0, f], [1, f * .75]], gain, attack: .001 });
  noise({ at, len: .02, filter: "bandpass", f: f * 4, q: 1, gain: gain * .7, attack: .001 });
};
