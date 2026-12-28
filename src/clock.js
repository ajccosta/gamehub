// The host's clock, as worked out on a guest's device, for every timed game (ctx.now). All times are ms.
//
// Every message from the host carries its clock, but arrives an unknown while later, so following each
// one makes the clock jump with the network. Instead a sample only says where the difference between
// the two clocks can be: at least `hostNow - received`, and, when it answers a ping, at most
// `hostNow - sent`. The recent samples together narrow it down (a quick round trip most of all), and
// the clock glides to the answer. It jumps only when it is far out: on the first answer, with another
// host, or when a device's clock was changed (new samples then contradict the old ones).
export const PING_BURST = [0, 120, 300, 600, 1200];  // extra pings after connecting, to settle quickly

const KEEP = 12, KEEP_MS = 30000;  // samples looked at
const SLACK = 4;                   // rounding and drift: bounds this far apart still agree
const JUMP = 200;                  // further out than this, jump instead of gliding
const RATE = .05;                  // gliding, the clock runs at most this much faster or slower

export class HostClock {
  constructor() { this.offset = 0; this.target = 0; this.known = false; this.sure = false; this.samples = []; this.last = null; }

  // A new link, maybe to another host: its samples start afresh; until they arrive the clock carries on.
  relink() { this.samples = []; }

  // A message from the host, sent when its clock said `hostNow`, arriving at `local` on ours.
  heard(hostNow, local) { this.add({ low: hostNow - local, high: Infinity, local }); }

  // The host's answer to a ping we sent at `sent`.
  round(sent, hostNow, local) { if (local >= sent) this.add({ low: hostNow - local, high: hostNow - sent, local }); }

  add(s) {
    if (!Number.isFinite(s.low) || Number.isNaN(s.high)) return;
    this.glide(s.local);
    let all = this.samples.filter(o => s.local - o.local < KEEP_MS && o.local <= s.local + 1000);
    if (all.some(o => o.low > s.high + SLACK || o.high < s.low - SLACK)) all = [];
    all.push(s);
    // Messages come much more often than pings: each kind keeps its own last few.
    const kind = answered => all.filter(o => (o.high < Infinity) === answered).slice(-KEEP);
    this.samples = [...kind(false), ...kind(true)];
    const low = Math.max(...this.samples.map(o => o.low)), quickest = kind(true).reduce((a, b) => a && a.high - a.low <= b.high - b.low ? a : b, null);
    this.target = quickest ? Math.max((quickest.low + quickest.high) / 2, low) : low;
    if (!this.known || (quickest && !this.sure) || Math.abs(this.target - this.offset) > JUMP) this.offset = this.target;
    this.known = true;
    this.sure ||= !!quickest;
  }

  // How long a message takes there and back, in ms: usually, and at worst of late. Null before the first answer.
  get trip() {
    const all = this.samples.map(o => o.high - o.low).filter(Number.isFinite).sort((a, b) => a - b);
    return all.length ? { usual: all[all.length >> 1], worst: all[all.length - 1] } : null;
  }

  glide(local) {
    const most = this.last === null ? 0 : Math.max(0, local - this.last) * RATE;
    this.last = local;
    this.offset += Math.max(-most, Math.min(most, this.target - this.offset));
  }

  // The host's clock when ours says `local`.
  now(local) { this.glide(local); return Math.round(local + this.offset); }
}
