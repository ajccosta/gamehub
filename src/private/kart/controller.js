// A device that is only a controller: it needs no password and no file, as nothing of the game is here. Its player
// looks at the first player's screen. In the hub, the room's code comes from the first player's page (hub.js);
// opened from the game's own page, it is in the address, as #CODE.
import { inHub } from './hub.js'
import { HUB, enterRoom, keepSeat, readCode, whoAmI } from './meet.js'
import { tactile } from './keys.js'
import { controllers } from './pads.js'
import { controllerRoom } from './seat.js'
import { awake, fullScreen, hands, seatsText } from './touch.js'
import { speak, t } from './words.js'

const FRAME = 1000 / 30   // ms; what pads.js counts in
const $ = id => document.getElementById(id), hub = inHub()
const notice = text => { if ($('notice').textContent !== text) $('notice').textContent = text }

if (hub) try { await speak(await import(HUB + 'src/i18n.js'), parent.document.documentElement.lang) } catch (e) { console.warn('kart: in English', e) }

let code = '', door = null, over = false
const failed = why => { over = true; notice(why === 'gone' ? t('The host closed the room.') : t("The host's game doesn't know this controller. Reload the page on both devices.")); door?.close() }
const pads = controllers({ changed: () => names() })
const room = controllerRoom({ who: whoAmI(), failed, changed: () => names() })
function names() {
  const people = room.people(), mine = people.filter(p => p.yours).map(p => p.seat + 1)
  $('players').textContent = [code && t('Room {code}', { code }), ...seatsText(people)].filter(Boolean).join('   ')
  $('mine').textContent = mine.length ? mine.map(n => t('Player {n}', { n })).join(' + ') : people.filter(p => p.here).length > 3 ? t('All four seats are taken') : t('Press Go to take a seat')
  $('delay').textContent = room.delay === null ? '' : t('{ms} ms there and back', { ms: Math.round(room.delay) })
}

let said = performance.now()
const say = () => { const now = performance.now(); room.hold(pads.mine(room.driving, Math.min((now - said) / FRAME, 3))); said = now }
hands(pads, { on: () => !!door && !over, changed: say, draw: tactile })
// Sticks and gamepads tell nobody when they move: looked at with every picture, up to some 60 times a second.
const watch = now => { requestAnimationFrame(watch); if (now - said > 12) say() }

// Back to where this page was opened from.
const back = () => { door?.close(); setTimeout(() => history.back(), 350) }
$('full').addEventListener('click', e => { fullScreen(); e.target.blur() })
$('leave').addEventListener('click', back)
$('swap').addEventListener('click', () => {
  // As the game's page keeps it (main.js there): whoever asks for the game isn't asked again what they want.
  try { localStorage['kart-joins'] = 'guest'; if (!hub) sessionStorage.next = code } catch {}
  keepSeat()
  if (!hub) return back()
  door?.close()
  hub.become(false)
})
if (hub) $('leave').hidden = true
document.addEventListener('visibilitychange', () => { if (document.hidden) { pads.letGo(); say() } else awake() })
addEventListener('pagehide', () => door?.close())

try {
  notice(hub ? t('Waiting for the first player to open the game…') : t('Looking for the room…'))
  code = hub ? await hub.code() : readCode(location.hash) ?? ''
  if (!code) throw new Error(t('Join a room from the hub, then choose Use as a controller.'))
  notice(t('Looking for the room…'))
  door = await enterRoom(code, {
    joined: link => { notice(''); room.join(link) },
    waiting: () => { if (!over) notice(t('The link dropped. Reconnecting…')) },
  })
  names()
  awake()
  requestAnimationFrame(watch)
  globalThis.kart = { pads, lead: room, via: () => door.via }
} catch (e) { console.error(e); notice(e.message) }
