// Loads a private game's page into a frame -> whether it got there. After a hard refresh Firefox loads a new
// frame past the service worker (private/sw.js), so the site answers that there's no such page; the
// same frame gets the game when it asks again. The frame has the class "loading" until the game is there.
const isGame = frame => {
  try { return !!frame.contentDocument?.querySelector('meta[name="address"]'); }   // tools/private/pack.mjs puts it in
  catch { return false; }   // a page of the browser's own, which can't be looked into
};

// Tells the game, on whichever of its pages, the address its own links are made from (src/invite.js). The packer
// gives only its first page one, which can't name the game.
export function giveAddress(frame, address) {
  const give = () => {
    try {
      const page = frame.contentDocument;
      let meta = page.querySelector('meta[name="address"]');
      if (!meta) { meta = page.createElement("meta"); meta.name = "address"; page.head.append(meta); }
      meta.content = address;
    } catch {}
  };
  give();
  frame.addEventListener("load", give);
}

export const loadGame = (frame, address, tries = 3) => new Promise(done => {
  const end = ok => { frame.removeEventListener("load", look); frame.classList.toggle("loading", !ok); done(ok); };
  const look = () => {
    if (isGame(frame)) end(true);
    else if (--tries > 0) frame.contentWindow.location.replace(address);
    else end(false);
  };
  frame.classList.add("loading");
  frame.addEventListener("load", look);
  frame.src = address;
});
