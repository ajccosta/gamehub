// The instruments: every note is made from oscillators and hiss as it is needed, no recordings. The
// same code plays on the hub's speakers and into a file (wav.js): makeBand only needs an audio context.
import { random } from "./music.js";

// oscs: [shape, times the note's pitch, loudness, own fall in seconds?]. a, d, s, r: the envelope, seconds
// and a level (s 0: plucked, dies away by itself). lp: a low-pass as [start, end, fall] in Hz and seconds,
// plus `key`, how much it opens with the pitch. vib: [Hz, cents]. strum: seconds between a chord's notes.
// wet: how much goes to the room. pan: -1 left to 1 right.
export const VOICES = {
  // bass
  round:     { gain: .36, a: .008, d: .5, s: .5, r: .09, lp: [900, 420, .25], oscs: [["sine", 1, 1], ["triangle", 1, .5], ["sine", 2, .16]] },
  pluck:     { gain: .30, a: .004, d: .22, s: .35, r: .06, lp: [2400, 420, .16], oscs: [["sawtooth", 1, .8], ["sine", 1, .8]] },
  pick:      { gain: .32, a: .004, d: .6, s: .45, r: .08, lp: [1700, 700, .2], oscs: [["triangle", 1, 1], ["sawtooth", 1, .35]] },
  chipbass:  { gain: .34, a: .003, d: .2, s: .8, r: .03, lp: [3000, 3000, .1], oscs: [["triangle", 1, 1], ["square", 1, .12]] },
  // chords
  piano:     { gain: .25, a: .004, d: 1.5, s: .05, r: .2, lp: [3600, 1300, .5], wet: .16, pan: -.12, oscs: [["triangle", 1, 1], ["sine", 2, .35, .5], ["sine", 3, .12, .25]] },
  tines:     { gain: .22, a: .004, d: 1.9, s: .1, r: .3, lp: [2600, 1500, .6], wet: .26, pan: -.12, vib: [4.5, 4], oscs: [["sine", 1, 1], ["sine", 2, .22, 1], ["sine", 7, .1, .12]] },
  strings:   { gain: .11, a: .05, d: .4, s: .8, r: .2, lp: [2300, 1700, .5], wet: .3, pan: -.15, oscs: [["sawtooth", .997, 1], ["sawtooth", 1.003, 1]] },
  guitar:    { gain: .25, a: .003, d: .9, s: .03, r: .12, lp: [3400, 900, .3], wet: .14, pan: -.2, strum: .014, oscs: [["triangle", 1, 1], ["sawtooth", 1, .2, .4], ["sine", 2, .2, .3]] },
  organ:     { gain: .11, a: .008, d: .1, s: .85, r: .05, lp: [3000, 2600, .3], wet: .12, pan: -.15, vib: [6, 5], oscs: [["sine", 1, 1], ["sine", 2, .7], ["sine", 3, .4], ["square", 1, .16]] },
  harp:      { gain: .27, a: .003, d: 1.6, s: 0, r: .5, lp: [3200, 1400, .6], wet: .32, pan: -.15, strum: .045, oscs: [["triangle", 1, 1], ["sine", 2, .25, .5]] },
  chipchord: { gain: .12, a: .003, d: .35, s: .45, r: .04, lp: [2600, 1800, .2], pan: -.15, strum: .03, oscs: [["square", 1, 1]] },
  // melody
  lead:      { gain: .29, a: .012, d: .3, s: .65, r: .12, lp: [3000, 1900, .3], key: .5, wet: .22, pan: .12, vib: [5.2, 9], oscs: [["sawtooth", .998, .6], ["square", 1.002, .4], ["sine", 1, .6]] },
  vibes:     { gain: .36, a: .004, d: 1.6, s: .06, r: .4, wet: .34, pan: .15, vib: [5, 4], oscs: [["sine", 1, 1], ["sine", 4, .22, .35], ["sine", 10, .05, .07]] },
  flute:     { gain: .32, a: .045, d: .3, s: .8, r: .12, wet: .28, pan: .12, vib: [5, 11], hiss: .05, oscs: [["sine", 1, 1], ["triangle", 1, .3], ["sine", 2, .16]] },
  fuzz:      { gain: .21, a: .006, d: .4, s: .7, r: .08, lp: [2800, 1700, .25], key: .5, wet: .18, pan: .1, vib: [5.5, 8], oscs: [["sawtooth", 1, .8], ["square", .5, .3], ["square", 1.004, .5]] },
  musicbox:  { gain: .40, a: .002, d: 1.5, s: 0, r: .6, wet: .36, pan: .12, oscs: [["sine", 1, 1], ["sine", 3, .28, .5], ["sine", 6.2, .08, .12]] },
  chip:      { gain: .21, a: .002, d: .25, s: .6, r: .04, lp: [5000, 4200, .2], wet: .08, pan: .12, vib: [6, 10], oscs: [["square", 1, 1], ["square", 2, .16]] },
  whistle:   { gain: .30, a: .03, d: .3, s: .8, r: .14, wet: .36, pan: .12, vib: [5.4, 16], hiss: .03, oscs: [["sine", 1, 1], ["sine", 2, .07]] },
};

// Each drum is a few hits: tones [shape, Hz at first, Hz it falls to, seconds of falling, loudness, length]
// and hisses [filter, Hz, sharpness, loudness, length, delay?].
export const KIT = {
  kick:   { tones: [["sine", 150, 48, .09, .95, .3], ["triangle", 320, 60, .02, .25, .04]] },
  snare:  { wet: .12, tones: [["triangle", 230, 165, .05, .34, .13]], hiss: [["highpass", 1700, .6, .34, .17], ["bandpass", 3400, .8, .2, .1]] },
  clap:   { wet: .2, pan: .08, hiss: [["bandpass", 1500, 1.4, .5, .03], ["bandpass", 1500, 1.4, .5, .03, .012], ["bandpass", 1400, 1.2, .55, .16, .024]] },
  rim:    { wet: .14, pan: -.2, tones: [["triangle", 1700, 1500, .01, .3, .035], ["sine", 520, 480, .02, .3, .05]] },
  tom:    { wet: .14, pan: -.25, tones: [["sine", 190, 105, .16, .6, .32]] },
  hat:    { pan: .25, hiss: [["highpass", 7600, .8, .2, .05]] },
  open:   { pan: .25, hiss: [["highpass", 6800, .8, .19, .3]] },
  shaker: { pan: -.3, hiss: [["bandpass", 6200, 1.1, .2, .04, .012], ["bandpass", 5200, 1.1, .1, .03]] },
  bell:   { wet: .1, pan: .3, tones: [["square", 562, 560, .02, .075, .2], ["square", 845, 842, .02, .06, .16]] },
  crash:  { wet: .25, pan: -.25, hiss: [["highpass", 4800, .5, .2, 1.1], ["bandpass", 8200, .6, .12, .6]] },
};

const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const LEVEL = .42;   // the whole band: its loudest moments stay under the hub's limiter
const TAIL = 5;   // falls of the envelope until a note is as good as silent

function noiseBuffer(ac, seconds, channels, shape) {
  const buf = ac.createBuffer(channels, Math.ceil(ac.sampleRate * seconds), ac.sampleRate);
  for (let c = 0; c < channels; c++) {
    const d = buf.getChannelData(c), rand = random(77 + c);
    for (let i = 0; i < d.length; i++) d[i] = shape(rand() * 2 - 1, i / ac.sampleRate);
  }
  return buf;
}

// The band on an audio context: play(note, time, to) for a note of music.js, and a channel to put
// notes in, which can be turned down at once.
export function makeBand(ac, destination) {
  const hiss = noiseBuffer(ac, 2, 1, n => n), all = ac.createGain();
  all.gain.value = LEVEL; all.connect(destination);
  const room = ac.createConvolver(), damp = ac.createBiquadFilter();
  let soft = 0;
  room.buffer = noiseBuffer(ac, 1.5, 2, (n, s) => (soft += (n - soft) * .55) * Math.exp(-s * 4.2) * Math.min(1, s / .012));
  damp.type = "highpass"; damp.frequency.value = 260;
  damp.connect(room); room.connect(all);

  function route(node, { pan = 0, wet = 0 }, to) {
    let last = node;
    if (pan && ac.createStereoPanner) { last = ac.createStereoPanner(); last.pan.value = pan; node.connect(last); }
    last.connect(to.dry);
    if (wet) { const send = ac.createGain(); send.gain.value = wet; last.connect(send).connect(to.wet); }
  }
  const run = (src, from, until) => { src.start(from); src.stop(until); };

  function note({ midi, voice, len, vel = 1, i = 0 }, time, to) {
    const v = VOICES[voice], f = hz(midi), t = time + i * (v.strum || 0), amp = ac.createGain(), off = t + Math.max(len - .02, v.a + .03), end = off + v.r * 1.3;
    const peak = v.gain * vel;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + v.a);
    amp.gain.setTargetAtTime(peak * v.s, t + v.a, v.d / 3);
    amp.gain.setTargetAtTime(0, off, v.r / TAIL);
    let into = amp;
    if (v.lp) {
      const lp = into = ac.createBiquadFilter(), open = 1 + (v.key || 0) * (midi - 60) / 12, [from, down, fall] = v.lp;
      lp.type = "lowpass"; lp.Q.value = .8;
      lp.frequency.setValueAtTime(from * Math.max(.5, open), t);
      lp.frequency.setTargetAtTime(down * Math.max(.5, open), t, fall / 2);
      lp.connect(amp);
    }
    let wobble = null;
    if (v.vib && len > .3) {
      const lfo = ac.createOscillator();
      wobble = ac.createGain();
      lfo.frequency.value = v.vib[0];
      wobble.gain.setValueAtTime(0, t + .12);
      wobble.gain.linearRampToValueAtTime(v.vib[1], t + .4);
      lfo.connect(wobble);
      run(lfo, t, end);
    }
    for (const [type, times, loud, fall] of v.oscs) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = type; osc.frequency.value = f * times;
      g.gain.setValueAtTime(loud, t);
      if (fall) g.gain.setTargetAtTime(0, t, fall / 3);
      if (wobble) wobble.connect(osc.detune);
      osc.connect(g).connect(into);
      run(osc, t, end);
    }
    if (v.hiss) puff(["bandpass", f * 2, 2, v.hiss * vel, Math.min(len, .12)], t, amp, 1 / v.gain);
    route(amp, v, to);
  }
  function puff([type, freq, q, loud, len, late = 0], time, into, vel) {
    const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), g = ac.createGain(), t = time + late;
    src.buffer = hiss; src.loop = true;
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    g.gain.setValueAtTime(loud * vel, t);
    g.gain.setTargetAtTime(0, t + len * .1, len / TAIL);
    src.connect(filter).connect(g).connect(into);
    src.start(t, (t * 7.3) % 1.5); src.stop(t + len * 1.4 + .02);
  }
  function hit({ drum, vel = 1 }, t, to) {
    const d = KIT[drum], all = ac.createGain();
    for (const [type, from, down, fall, loud, len] of d.tones || []) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(down, t + fall);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(loud * vel, t + .0015);
      g.gain.setTargetAtTime(0, t + len * .15, len / TAIL);
      osc.connect(g).connect(all);
      run(osc, t, t + len * 1.5);
    }
    for (const h of d.hiss || []) puff(h, t, all, vel);
    route(all, d, to);
  }

  return {
    channel() {
      const dry = ac.createGain(), wet = ac.createGain();
      dry.connect(all); wet.connect(damp);
      return {
        dry, wet,
        // Silent now, notes already on their way included.
        cut() {
          for (const g of [dry, wet]) { g.gain.setValueAtTime(1, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + .04); }
          setTimeout(() => { dry.disconnect(); wet.disconnect(); }, 3000);
        },
      };
    },
    play: (n, time, to) => (n.drum ? hit : note)(n, time, to),
  };
}
