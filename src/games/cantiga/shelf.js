// The songs this device keeps: each one a jam was written in, as it was last heard here, so closing the page
// loses nothing. Newest first. What comes out was checked as if it came from a stranger's file.
import { toData, checkSong } from "./file.js";
import { BAND } from "./music.js";
import { store } from "../../utils.js";

const NAME = "gh-cantiga-songs", ROOM = 20;

export const written = song => BAND.some(p => song.grid[p].flat().some(Boolean));

// [{key, at (ms), song}]
export function shelf() {
  let all;
  try { all = JSON.parse(store.get(NAME)); } catch { return []; }
  if (!Array.isArray(all)) return [];
  return all.slice(0, ROOM).flatMap(e => {
    const song = e && Number.isSafeInteger(e.key) && checkSong(e.song);
    return song ? [{ key: e.key, at: Number(e.at) || 0, song }] : [];
  });
}
// Puts a song at the front, in its own old place's stead. False when nothing changed.
export function keep(key, song, now = Date.now()) {
  if (!written(song)) return false;
  const data = toData(song), all = shelf(), old = all.find(e => e.key === key);
  if (old && JSON.stringify(toData(old.song)) === JSON.stringify(data)) return false;
  store.set(NAME, JSON.stringify([{ key, at: now, song: data }, ...all.filter(e => e.key !== key).map(e => ({ ...e, song: toData(e.song) }))].slice(0, ROOM)));
  return true;
}
