import { msg, t } from './words.js'

// Who holds which controller. A keyboard half, a gamepad or the touch screen takes the next free seat
// the first time it presses something, so nobody has to set anything up.
export const BUTTON = {
  A: 0x8000, B: 0x4000, Z: 0x2000, START: 0x1000, UP: 0x0800, DOWN: 0x0400, LEFT: 0x0200, RIGHT: 0x0100,
  L: 0x0020, R: 0x0010, C_UP: 0x0008, C_DOWN: 0x0004, C_LEFT: 0x0002, C_RIGHT: 0x0001,
}
// Every control in one place: the console's button, a key for each half of the keyboard (by where it is,
// whatever is printed on it), buttons of a gamepad in the browser's standard order, and the touch button's
// name and size. The keyboards, gamepads, touch buttons and the help are all made from this.
export const ACTIONS = [
  { does: msg('Go##kart'), button: 'A', keys: ['KeyX', 'KeyT'], pad: [0], touch: msg('Go##kart'), size: 'big' },
  { does: msg('Brake##kart'), button: 'B', keys: ['KeyC', 'KeyR'], pad: [1, 2], touch: msg('Brake##kart') },
  { does: msg('Item##kart'), button: 'Z', keys: ['KeyZ', 'KeyE'], pad: [4, 6], touch: msg('Item##kart') },
  { does: msg('Hop and drift##kart'), button: 'R', keys: ['Space', 'KeyY'], pad: [5, 7], touch: msg('Hop##kart') },
  { does: msg('Pause##kart'), button: 'START', keys: ['Enter', 'Digit1'], pad: [9], touch: msg('Start##kart'), size: 'small' },
  { does: msg('Change view##kart'), button: 'C_UP', keys: ['KeyV', 'KeyU'], pad: [3], touch: msg('View##kart'), size: 'small' },
  { does: msg('Map or speed##kart'), button: 'C_RIGHT', keys: ['KeyM', 'Digit2'], pad: [8], touch: msg('Map##kart'), size: 'small' },
]
// In a race, a keyboard's up and down keys go and brake as well. Holding the Go key makes them the plain
// stick again, to throw an item ahead or drop it behind. In menus they only move.
export const PEDALS = { up: 'A', down: 'B' }
const REACH = 80, STEP = 20   // how far the stick goes, and how fast a key pushes it there

const keysOf = half => Object.fromEntries(ACTIONS.map(a => [a.keys[half], a.button]))
export const KEYBOARDS = [
  { id: 'keys', name: msg('Arrow keys'), stick: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' }, buttons: keysOf(0) },
  { id: 'keys2', name: 'I J K L', stick: { left: 'KeyJ', right: 'KeyL', up: 'KeyI', down: 'KeyK' }, buttons: keysOf(1) },
]
const GAMEPAD = ACTIONS.flatMap(a => a.pad.map(i => [i, a.button]))
const GAMEPAD_STICK = { up: 12, down: 13, left: 14, right: 15 }

const nothing = () => ({ buttons: 0, x: 0, y: 0 })
const towards = (from, to, step) => Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step

export function controllers({ seats = 4, changed = () => {} } = {}) {
  const down = new Set(), tapped = new Set(), order = [], sticks = new Map()
  const touch = { buttons: new Set(), tapped: new Set(), x: 0, y: 0 }

  let driving = false, step = STEP
  const keyboard = ({ id, stick, buttons }) => {
    // A key pressed and let go between two frames still counts.
    const held = code => down.has(code) || tapped.has(code)
    const was = sticks.get(id) ?? { x: 0, y: 0 }
    let pressed = Object.entries(buttons).reduce((sum, [code, b]) => held(code) ? sum | BUTTON[b] : sum, 0)
    let y = held(stick.up) - held(stick.down)
    if (driving && !(pressed & BUTTON.A)) {
      if (y) pressed |= BUTTON[y > 0 ? PEDALS.up : PEDALS.down]
      y = Math.min(y, 0)   // going leaves the stick alone; backing up needs it pulled
    }
    const now = { x: towards(was.x, REACH * (held(stick.right) - held(stick.left)), step), y: towards(was.y, REACH * y, step) }
    sticks.set(id, now)
    return { ...now, buttons: pressed }
  }
  const gamepad = pad => {
    const on = i => pad.buttons[i]?.pressed ? 1 : 0, axis = n => Math.abs(pad.axes[n] ?? 0) < 0.12 ? 0 : pad.axes[n]
    const clip = v => Math.round(Math.max(-1, Math.min(1, v)) * REACH)
    return {
      x: clip(axis(0) + on(GAMEPAD_STICK.right) - on(GAMEPAD_STICK.left)),
      y: clip(-axis(1) + on(GAMEPAD_STICK.up) - on(GAMEPAD_STICK.down)),
      buttons: GAMEPAD.reduce((sum, [i, b]) => on(i) ? sum | BUTTON[b] : sum, 0),
    }
  }
  // Touch and the arrow keys are the same person: whoever has this device in their hands.
  const own = () => {
    const keys = keyboard(KEYBOARDS[0]), clip = v => Math.max(-REACH, Math.min(REACH, Math.round(v)))
    return {
      x: clip(keys.x + touch.x * REACH), y: clip(keys.y + touch.y * REACH),
      buttons: [...touch.buttons, ...touch.tapped].reduce((sum, b) => sum | BUTTON[b], keys.buttons),
    }
  }
  const sources = () => [
    { id: 'keys', name: msg('This device'), read: own },
    { id: 'keys2', name: KEYBOARDS[1].name, read: () => keyboard(KEYBOARDS[1]) },
    ...[...(globalThis.navigator?.getGamepads?.() ?? [])].filter(p => p?.connected)
      .map(p => ({ id: 'pad' + p.index, name: t('Gamepad {n}', { n: p.index + 1 }), read: () => gamepad(p) })),
  ]

  return {
    touch,
    press(code) { down.add(code); tapped.add(code) },
    release(code) { down.delete(code) },
    letGo() { down.clear(); tapped.clear(); touch.buttons.clear(); touch.tapped.clear(); touch.x = touch.y = 0 },
    known: code => KEYBOARDS.some(k => code in k.buttons || Object.values(k.stick).includes(code)),
    // One state per seat. inRace: somebody is driving, so up and down are pedals. frames: how much time this
    // is for, as a controller is read more often than the game's frames.
    read(inRace = false, frames = 1) {
      driving = inRace
      step = STEP * frames
      const now = new Map(sources().map(s => [s.id, { ...s.read(), name: s.name }]))
      tapped.clear()
      touch.tapped.clear()
      let joined = false
      for (const [id, s] of now) {
        if (order.length < seats && !order.some(o => o.id === id) && (s.buttons || Math.hypot(s.x, s.y) > REACH / 2)) {
          order.push({ id, name: s.name })
          joined = true
        }
      }
      if (joined) changed(order)
      return Array.from({ length: seats }, (_, i) => now.get(order[i]?.id) ?? nothing())
    },
    players: () => order.map(o => o.name),
    // The seats somebody here has taken.
    mine(inRace, frames) { const seats = this.read(inRace, frames); return seats.slice(0, order.length) },
    clear() { order.length = 0; changed(order) },
  }
}
