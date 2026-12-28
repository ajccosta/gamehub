// The touch controls (#pad, made from pads.js's table) and the keyboard, for the game's page and the controller's.
import { ACTIONS } from './pads.js'
import { t } from './words.js'

// Plain touch controls: a stick and the buttons.
function plain(pads) {
  const pad = document.getElementById('pad'), make = (id, parent) => parent.appendChild(Object.assign(document.createElement('div'), { id }))
  const stick = make('stick', pad), knob = make('knob', stick)
  const extras = make('extras', pad), buttons = make('buttons', pad)
  const steer = e => {
    const r = stick.getBoundingClientRect(), half = r.width / 2
    let x = (e.clientX - r.left - half) / half, y = (e.clientY - r.top - half) / half
    const far = Math.max(1, Math.hypot(x, y))
    pads.touch.x = x /= far
    pads.touch.y = -(y /= far)
    knob.style.transform = `translate(${x * half * 0.6}px, ${y * half * 0.6}px)`
  }
  stick.addEventListener('pointerdown', e => { stick.setPointerCapture(e.pointerId); steer(e) })
  stick.addEventListener('pointermove', e => { if (stick.hasPointerCapture(e.pointerId)) steer(e) })
  for (const end of ['pointerup', 'pointercancel']) stick.addEventListener(end, () => { pads.touch.x = pads.touch.y = 0; knob.style.transform = '' })
  for (const { button: name, touch, size = '' } of ACTIONS) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t(touch), className: size })
    b.dataset.button = name
    ;(size === 'small' ? extras : buttons).append(b)
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); pads.touch.buttons.add(name); pads.touch.tapped.add(name) })
    for (const end of ['pointerup', 'pointercancel']) b.addEventListener(end, () => pads.touch.buttons.delete(name))
  }
}
// `on` tells whether keys are for the game now; `changed` is called after anything is pressed, moved or let go; `draw`
// makes the touch controls (keys.js has better ones).
export function hands(pads, { on, changed = () => {}, draw = plain }) {
  const pad = document.getElementById('pad')
  draw(pads, changed)
  for (const what of ['contextmenu', 'touchstart']) pad.addEventListener(what, e => e.preventDefault(), { passive: false })

  addEventListener('keydown', e => {
    if (!on() || e.metaKey || e.ctrlKey || e.altKey || !pads.known(e.code)) return
    e.preventDefault()
    if (!e.repeat) pads.press(e.code)
  })
  addEventListener('keyup', e => pads.release(e.code))
  addEventListener('blur', () => pads.letGo())
  // After the listeners above and those of the buttons.
  for (const what of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'blur']) addEventListener(what, () => changed())
}
// Whoever only holds a controller, or looks at one, never touches this screen: it mustn't go dark.
export const awake = () => { navigator.wakeLock?.request('screen').catch(() => {}) }
export const fullScreen = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}) }
// The seats, as the bar shows them.
export const seatsText = people => people.map(p => `${p.seat + 1}: ${p.yours ? t('You##kart') : !p.here ? t('Away##kart') : p.only ? t('Controller##kart') : t('Friend##kart')}`)
