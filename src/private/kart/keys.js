// The controller page's touch controls: the hub's keys that sink and slide, and two to steer with (src/pad/), over
// pads.js's table. The game's own page is packed without the hub's files and keeps the plain ones of touch.js.
import { OWN_FINGERS, WHEEL, makeCross, makeStick, makeWheel } from '../../pad/parts.js'
import { slideKeys } from '../../pad/press.js'
import { likeStick, likesStick, runSteer } from '../../pad/steer.js'
import { ACTIONS } from './pads.js'
import { t } from './words.js'

export function tactile(pads, changed) {
  const { touch } = pads, pad = document.getElementById('pad'), how = document.getElementById('how')
  const make = id => pad.appendChild(Object.assign(document.createElement('div'), { id }))
  const left = make('left'), extras = make('extras'), buttons = make('buttons'), caps = {}
  // The D-pad is for the menus and for throwing ahead or behind; the wheel only turns.
  let turned = 0, ways = []
  const lean = () => {
    const on = w => ways.includes(w) ? 1 : 0
    touch.x = on('right') - on('left') || turned
    touch.y = on('up') - on('down')
    changed()
  }
  const drive = runSteer(x => { turned = x; lean() })
  const cross = makeCross(now => { ways = now; lean() }, () => true), wheel = makeWheel()
  const stick = makeStick((x, y) => { touch.x = x; touch.y = -y; changed() })
  left.append(cross.box, wheel.box, stick.box)
  Object.assign(caps, wheel.keys)
  for (const { button, touch: text, size = '' } of ACTIONS) {
    const b = caps[button] = Object.assign(document.createElement('button'), { type: 'button', textContent: t(text), className: `cap ${size}` })
    ;(size === 'small' ? extras : buttons).append(b)
  }
  const shown = () => Object.entries(caps).filter(([, b]) => b.getClientRects().length)
  const press = (name, on) => {
    caps[name].classList.toggle('held', on)
    if (name in WHEEL) return drive[on ? 'press' : 'release'](WHEEL[name])
    if (on) { touch.buttons.add(name); touch.tapped.add(name) } else touch.buttons.delete(name)
    changed()
  }
  const slide = slideKeys(pad, {
    spots: () => shown().map(([name, b]) => { const { left, top, right, bottom } = b.getBoundingClientRect(); return { name, left, top, right, bottom } }),
    press: name => press(name, true), release: name => press(name, false), skip: OWN_FINGERS,
  })
  const letGo = () => { slide.letGo(); drive.letGo(); cross.letGo(); stick.letGo() }
  const choose = () => {
    const by = likesStick()
    cross.box.hidden = wheel.box.hidden = by
    stick.box.hidden = !by
    how.textContent = by ? t('Arrows') : t('Stick')
  }
  how.addEventListener('click', e => { letGo(); likeStick(!likesStick()); choose(); e.target.blur() })
  choose()
  for (const what of ['blur', 'pagehide']) addEventListener(what, letGo)
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGo() })
}
