// The drawings of the game being played, kept on this device so the ones people like can be saved as
// pictures: a button on the paper saves the one just finished, another opens them all. paper.js puts it
// on every drawing game's paper. The list outlives a reload (sessionStorage) and goes with the next game.
import { W, H, BW, BH, PALETTE, makeBoard } from "./ink.js";
import { tool, TOOLS } from "./art.js";
import { saveImage } from "../../save.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("rabisco");
const KEY = "gh-drawings", TOLD_MS = 2000, THUMB = 320;

// The album with a finished drawing in it. `game` tells one game from another; a turn's drawing is there
// once, as last seen, and an empty paper isn't kept.
export function withDrawing(album, game, { turn, word, ops }) {
  const list = album && album.game === game ? album.list : [];
  if (!ops.length) return { game, list };
  return { game, list: [...list.filter(d => d.turn !== turn), { turn, word, ops }].sort((a, b) => a.turn - b.turn) };
}
function load() {
  try {
    const a = JSON.parse(sessionStorage.getItem(KEY));
    return a && Array.isArray(a.list) ? a : null;
  } catch { return null; }
}
function store(album) { try { sessionStorage.setItem(KEY, JSON.stringify(album)); } catch {} }

// A drawing painted whole on a canvas of its own, dot for dot as on the paper.
const RGB = PALETTE.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
function painted(ops) {
  const board = makeBoard(), canvas = el("canvas");
  board.show(ops);
  canvas.width = BW; canvas.height = BH;
  const c = canvas.getContext("2d"), image = c.createImageData(BW, BH);
  for (let i = 0, k = 0; i < board.px.length; i++) {
    const [r, g, b] = RGB[board.px[i]];
    image.data[k++] = r; image.data[k++] = g; image.data[k++] = b; image.data[k++] = 255;
  }
  c.putImageData(image, 0, 0);
  return canvas;
}

// The buttons (`el`) and the pictures behind them. show(g, ctx, word, ops) on each render, with the word
// of a finished drawing, or "" while there's none to save.
export function makeAlbum() {
  let album = load(), now = null, seen = null;
  const box = el("div", "rb-keep ui-scale"), said = el("span", "rb-told");
  said.setAttribute("aria-live", "polite");
  const button = (id, tap) => {
    const b = el("button", "rb-tool");
    b.type = "button";
    b.innerHTML = tool(id);
    b.onclick = tap;
    return b;
  };
  const one = button("save", () => save(now, one, said)), all = button("album", open);
  box.append(said, one, all);
  const sheet = el("dialog", "rb-album");
  sheet.addEventListener("click", e => { if (e.target === sheet) sheet.close(); });   // a tap beside it
  sheet.addEventListener("close", () => sheet.replaceChildren());
  box.append(sheet);

  function show(g, ctx, word, ops) {
    const game = `${g.seed}`, yours = ctx.mine.includes(g.drawer);
    now = word && ops.length && !ctx.quiet ? { turn: g.turn, word, ops } : null;
    const key = now && `${game} ${now.turn} ${now.ops.length}`;
    if (key && key !== seen) { album = withDrawing(album, game, now); store(album); }
    seen = key;
    // Turns go on while someone looks through the drawings; the one who draws next is needed at the paper.
    if (sheet.open && yours && g.phase !== "between" && !now) sheet.close();
    one.hidden = !now;
    all.hidden = ctx.quiet || (g.phase === "draw" && !g.done) || !album || album.game !== game || album.list.length < 2;
    box.hidden = one.hidden && all.hidden;
  }

  async function save(d, b, told) {
    if (!d || b.disabled) return;
    b.disabled = true;
    const blob = await new Promise(done => painted(d.ops).toBlob(done, "image/png"));
    const saved = blob ? await saveImage(blob, d.word) : false;
    b.disabled = false;
    if (saved === null) return;
    told.textContent = saved ? t("Saved") : t("The picture couldn't be saved.");
    setTimeout(() => { told.textContent = ""; }, TOLD_MS);
  }

  function open() {
    const top = el("div", "rb-album-top"), list = el("div", "rb-album-list"), close = el("button", "ghost small", t("Close"));
    close.type = "button";
    close.onclick = () => sheet.close();
    top.append(el("h2", null, t("Drawings")), close);
    const todo = album.list.map(d => {
      const b = el("button", "rb-shot"), pic = el("canvas"), line = el("span"), told = el("em");
      b.type = "button";
      b.title = t("Save “{word}”", { word: d.word });
      b.setAttribute("aria-label", b.title);
      told.setAttribute("aria-live", "polite");
      pic.width = THUMB; pic.height = THUMB * H / W;
      line.innerHTML = tool("save");
      line.prepend(el("b", null, d.word));
      b.append(pic, line, told);
      b.onclick = () => save(d, b, told);
      list.append(b);
      return () => {
        const c = pic.getContext("2d");
        c.imageSmoothingQuality = "high";
        c.drawImage(painted(d.ops), 0, 0, pic.width, pic.height);
      };
    });
    sheet.replaceChildren(top, el("p", "note", t("Tap a drawing to save it.")), list);
    sheet.showModal();
    // One a frame: a long game has dozens, and each is painted from its strokes.
    const next = () => { if (sheet.open && list.isConnected && todo.length) { todo.shift()(); requestAnimationFrame(next); } };
    requestAnimationFrame(next);
  }

  function say() {
    for (const [b, id] of [[one, "save"], [all, "album"]]) { b.title = tr(TOOLS[id].name); b.setAttribute("aria-label", b.title); }
  }
  return { el: box, show, say };
}
