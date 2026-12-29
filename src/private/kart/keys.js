// The controller page's touch controls: the hub's keys that sink and slide, and its ways to steer (src/pad/), over
// pads.js's table. The game's own page is packed without the hub's files and keeps the plain ones of touch.js.
import { makeSteering } from '../../pad/kinds.js'
import { OWN_FINGERS, makeCross } from '../../pad/parts.js'
import { slideKeys } from '../../pad/press.js'
import { ACTIONS } from './pads.js'
import { t } from './words.js'

export function tactile(pads, changed) {
  const { touch } = pads, pad = document.getElementById('pad')
  const make = id => pad.appendChild(Object.assign(document.createElement('div'), { id }))
  const left = make('left'), extras = make('extras'), buttons = make('buttons'), caps = {}
  // The D-pad is for the menus and for throwing ahead or behind; what steers mostly just turns.
  let turned = [0, 0], ways = []
  const lean = () => {
    const on = w => ways.includes(w) ? 1 : 0
    touch.x = on('right') - on('left') || turned[0]
    touch.y = on('up') - on('down') || -turned[1]
    changed()
  }
  const cross = makeCross(now => { ways = now; lean() }, () => true)
  const steering = makeSteering({ how: document.getElementById('how'), over: document.body, t, busy: () => touch.buttons.size > 0, lean(x, y) { turned = [x, y]; lean() } })
  left.append(cross.box, steering.box)
  for (const { button, touch: text, size = '' } of ACTIONS) {
    const b = caps[button] = Object.assign(document.createElement('button'), { type: 'button', textContent: t(text), className: `cap ${size}` })
    ;(size === 'small' ? extras : buttons).append(b)
  }
  const shown = () => Object.entries({ ...caps, ...steering.keys() }).filter(([, b]) => b.getClientRects().length)
  const press = (name, on) => {
    if (name in steering.keys()) return steering.press(name, on)
    caps[name].classList.toggle('held', on)
    if (on) { touch.buttons.add(name); touch.tapped.add(name) } else touch.buttons.delete(name)
    changed()
  }
  const slide = slideKeys(pad, {
    spots: () => shown().map(([name, b]) => { const { left, top, right, bottom } = b.getBoundingClientRect(); return { name, left, top, right, bottom } }),
    press: name => press(name, true), release: name => press(name, false), skip: OWN_FINGERS,
  })
  const letGo = () => { slide.letGo(); steering.letGo(); cross.letGo() }
  steering.use(true)
  for (const what of ['blur', 'pagehide']) addEventListener(what, letGo)
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGo() })
}
