// How two devices find each other: with the hub's own means (its matchmaking server, direct links, the
// relay and the pipe when nothing else gets through). The hub's files are only fetched for playing together.
// A page says where the hub is in <meta name="hub">. One without it is packed, two folders below the hub.
import { t } from './words.js'

export const HUB = new URL(document.querySelector('meta[name="hub"]')?.content ?? '../../', document.baseURI).href, NAME = 'gamehub-kart-v1-'
const LINKING = 25000, SILENT = 8000, AGAIN = [500, 1000, 2000, 4000, 8000]

let hub
const loadHub = () => hub ??= (async () => {
  try {
    const [net, link, pipe, fast, utils] = await Promise.all(['net', 'link', 'pipe', 'fast', 'utils'].map(n => import(`${HUB}src/${n}.js`)))
    if (!globalThis.Peer) await new Promise((done, fail) => document.head.append(Object.assign(document.createElement('script'), { src: HUB + 'vendor/peerjs.min.js', onload: done, onerror: fail })))
    await net.loadIce()
    return { ...net, ...link, ...pipe, ...fast, ...utils }
  } catch (e) { hub = null; console.error(e); throw new Error(t("Couldn't load what playing together needs. Check the internet connection and try again.")) }
})()

// A link as room.js wants it, from one of the hub's. Closes itself when the other end falls silent.
function wrap(conn, h) {
  const heard = [], ended = []
  let last = Date.now(), over = false
  const got = msg => { last = Date.now(); for (const fn of heard) fn(msg) }
  const end = () => { if (over) return; over = true; clearInterval(watch); for (const fn of ended) fn() }
  const close = () => { try { conn.close() } catch {} end() }
  // A word every second, so that the other end knows this one is there even while its game stands still.
  const watch = setInterval(() => { if (Date.now() - last > SILENT) close(); else try { conn.send({ still: 1 }) } catch { close() } }, 1000)
  conn.on('data', got); conn.on('close', end); conn.on('error', close)
  h.openFast(conn, got)
  return {
    on: (event, fn) => (event === 'data' ? heard : ended).push(fn),
    send(msg) { if (!over) try { conn.send(msg) } catch { close() } },
    // Both ways until something has come back on the quick one.
    quick(msg) { if (!over) try { if (!h.fastReady(conn)) h.tryFast(conn, msg); h.sendFast(conn, msg) } catch { close() } },
    close, via: conn.via,
  }
}
// A peer that keeps itself known to the server; `lost` gets the errors that end it.
const stay = peer => peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect() } catch {} }, 1500))

// Host: opens a room -> { code, close }. `joined` gets each guest's link.
export async function openRoom(joined) {
  const h = await loadHub()
  for (let tries = 0; ; tries++) {
    const code = h.newCode(), peer = new Peer(NAME + code.toLowerCase(), h.peerOptions())
    try {
      await new Promise((done, fail) => { peer.on('open', done); peer.on('error', fail); setTimeout(() => fail(new Error('slow')), 15000) })
    } catch (e) {
      peer.destroy()
      if (e.type === 'unavailable-id' && tries < 3) continue
      throw new Error(t("Couldn't reach the matchmaking server. Check the internet connection and try again."))
    }
    const accept = conn => conn.open ? joined(wrap(conn, h)) : conn.on('open', () => joined(wrap(conn, h)))
    peer.on('connection', accept)
    const stop = h.listenPipe(peer, accept)
    stay(peer)
    return { code, close() { stop(); setTimeout(() => peer.destroy(), 300) } }
  }
}

// Guest: goes to a room and comes back to it whenever the link drops. `joined` gets each new link, `waiting`
// is told while there is none. Rejects when the room can't be reached at first.
export async function enterRoom(code, { joined, waiting = () => {} }) {
  const h = await loadHub(), to = NAME + code.toLowerCase()
  let left = false, peer = null, now = null
  const once = () => new Promise((done, fail) => {
    const p = peer = new Peer(h.peerOptions())
    let conn = null
    const stop = why => { clearTimeout(timer); fail(Object.assign(new Error(why), { why })); conn?.close(); p.destroy() }
    const timer = setTimeout(() => stop('unreachable'), LINKING)
    p.on('error', e => { if (e.type === 'peer-unavailable') stop('nobody'); else if (!p.open && !conn) stop('server') })
    p.on('open', () => {
      if (conn) return
      conn = h.dial(p, to)
      conn.on('open', () => { clearTimeout(timer); stay(p); done(wrap(conn, h)) })
    })
  })
  const WHY = {
    nobody: t('There is no open room with that code.'), server: t("Couldn't reach the matchmaking server. Check the internet connection and try again."),
    unreachable: t("Found the room, but the two devices couldn't link up."),
  }
  const settle = link => {
    now = link
    link.on('close', async () => {
      peer.destroy()
      for (let i = 0; !left; i++) {
        waiting()
        await new Promise(r => setTimeout(r, AGAIN[Math.min(i, AGAIN.length - 1)]))
        if (left) return
        try { return settle(await once()) } catch {}
      }
    })
    if (left) return link.close()
    joined(link)
  }
  try { settle(await once()) } catch (e) { throw new Error(WHY[e.why] ?? e.message) }
  return { get via() { return now?.via }, close() { left = true; now?.close(); setTimeout(() => peer.destroy(), 300) } }
}
export const readCode = text => { const code = /([A-Z0-9]{5})\s*$/.exec(text.trim().toUpperCase())?.[1]; return code ?? null }

// Who this tab is in a room: the same for as long as it lives, so that a reload, or going from a controller to the
// game and back, finds its seat again. Only put away while the page is changing, so that a copy of the tab is
// somebody else.
let me = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join('')
try { me = sessionStorage.who ?? me; delete sessionStorage.who } catch {}
export const whoAmI = () => me
export const keepSeat = () => { try { sessionStorage.who = me } catch {} }
addEventListener('pagehide', keepSeat)
