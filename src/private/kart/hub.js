// Inside the game hub: the page is in a frame, one on each player's device, and the hub passes messages between
// them (src/private/view.js). All that goes that way is the code of the room the first player opens here;
// the game itself is played over the page's own links (meet.js).
const AGAIN = 2000

// This device's part: 'host' or 'guest', or null on its own.
export function inHub(win = window) {
  const asked = new URLSearchParams(win.location.search), part = asked.get('room')
  if (win.parent === win || !['host', 'guest'].includes(part)) return null
  const post = data => win.parent.postMessage({ hub: 'send', data }, win.location.origin)
  let code = null, found, used = null
  const first = new Promise(done => { found = done })
  win.addEventListener('message', e => {
    if (e.source !== win.parent || e.origin !== win.location.origin || e.data?.hub !== 'data') return
    const said = e.data.data
    if (part === 'host') { if (said?.ask && code) post({ code }) }
    else if (/^[A-Z0-9]{5}$/.test(said?.code ?? '')) {
      code = said.code
      found()
      // The first player started over, in a new room: so does this page.
      if (used && used !== code) win.location.reload()
    }
  })
  return {
    part,
    // Whether this device's own controls drive. Not when it only shows the game to controllers.
    plays: asked.get('plays') !== '0',
    // This device goes on as only a controller, or with the game: the hub opens the other page in place of this one.
    become(controller) { win.parent.postMessage({ hub: 'as', controller }, win.location.origin) },
    // Host: the room is open.
    tell(opened) { code = opened; post({ code }) },
    // Guest: the code, once there is one. Messages can get lost, so it keeps asking.
    async code() {
      const ask = () => post({ ask: 1 }), asking = setInterval(ask, AGAIN)
      if (!code) ask()
      await first
      clearInterval(asking)
      return used = code
    },
  }
}
