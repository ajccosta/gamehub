// What a controller says to the first player's page, and hears from it. It runs no game: it says what it holds,
// and hears which seats are its own. A link is anything with send(msg), quick(msg) (may get lost or come late),
// close() and on(event, fn), as meet.js makes them.
export const SEATS = 4
export const REPEAT = 8   // how many turns each quick message says again, in case the last ones got lost
const STILL = 50          // it says at least this often (ms) what it holds

// One controller in one number: buttons, then the stick.
export const pack = ({ buttons, x, y }) => ((buttons & 0xFFFF) << 16 | (x & 255) << 8 | y & 255) >>> 0

export function controllerRoom({ who, changed = () => {}, failed = () => {}, clock = () => performance.now() }) {
  const sent = []
  let link = null, ready = false, count = 0, said = 0, pinged = 0, people = [], driving = false, delay = null
  return {
    join(now) {
      link = now
      ready = false; sent.length = 0; count = 0
      now.on('data', msg => {
        if (now !== link || !msg || typeof msg !== 'object') return
        if (msg.no) failed(String(msg.no))
        else if (msg.bye) failed('gone')
        else if (msg.welcome) ready = true
        else if ('driving' in msg) driving = !!msg.driving
        else if (Number.isFinite(msg.pong)) { const took = clock() - msg.pong; delay = delay === null ? took : delay + (took - delay) / 4; changed() }
        else if (Array.isArray(msg.people)) { people = msg.people.filter(p => p && p.seat >= 0 && p.seat < SEATS); changed() }
      })
      now.send({ hello: { who, only: 1 } })
    },
    // What this device's controllers hold now. Say it whenever something changes, and often in between:
    // it only goes out when it's news or the last word is getting old.
    hold(mine) {
      if (!ready) return
      const now = clock(), holds = mine.map(pack), last = sent.at(-1)
      if (now - pinged > 1000) { pinged = now; link.quick({ ping: now }) }
      if (last && now - said < STILL && holds.length === last.length && holds.every((h, i) => h === last[i])) return
      said = now
      sent.push(holds)
      count++
      if (sent.length > REPEAT) sent.shift()
      link.quick({ i: count - sent.length, p: [...sent] })
    },
    people: () => people,
    get driving() { return driving },
    // There and back, in ms.
    get delay() { return delay },
  }
}
