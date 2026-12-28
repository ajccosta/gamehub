// A song as a file that opens again: its style, title, tempo and grids as JSON, by itself or inside the sound
// file it was made into. Nothing here trusts what it reads: whatever comes back was checked field by field and
// built anew, and rules.js checks it once more before a room takes it.
import { STAGES, PARTS, STYLES, TITLES, newSong, validCell, inTempo, tempoOf } from "./music.js";
import { isRiff, chunkOf } from "./riff.js";
import { scope } from "../../i18n.js";

const { t } = scope("cantiga");

export const FORMAT = "cantiga", VERSION = 1, CHUNK = "cntg";
const MAX_SONG = 20000, MAX_FILE = 20e6;   // bytes: a song's own text is under 1000, and the longest sound file under 12 million

export const toData = song => ({ format: FORMAT, v: VERSION, style: song.style, title: song.title, bpm: tempoOf(song), grid: Object.fromEntries(STAGES.map(p => [p, song.grid[p].map(cols => cols.slice())])) });
export const toBytes = song => new TextEncoder().encode(JSON.stringify(toData(song)));

const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;
function gridFrom(part, given) {
  const { secs, cols } = PARTS[part];
  if (!Array.isArray(given) || given.length !== secs) return null;
  if (!given.every(c => Array.isArray(c) && c.length === cols && Array.from(c).every(m => validCell(part, m)))) return null;
  return given.map(c => c.slice());
}
// A song {style, title, bpm, grid} from what a file held, or null if anything in it is not as it should be.
export function checkSong(data) {
  if (!plain(data) || own(data, "format") !== FORMAT || own(data, "v") !== VERSION) return null;
  const style = own(data, "style"), title = own(data, "title"), bpm = own(data, "bpm"), grid = own(data, "grid");
  if (typeof style !== "string" || !Object.hasOwn(STYLES, style) || !Number.isInteger(title) || title < 0 || title >= TITLES.length || !plain(grid)) return null;
  if (bpm !== undefined && !Number.isFinite(bpm)) return null;
  const song = newSong(style, title);
  if (bpm !== undefined) song.bpm = inTempo(bpm);
  for (const part of STAGES) if (!(song.grid[part] = gridFrom(part, own(grid, part)))) return null;
  return song;
}

const PROBLEMS = {
  big: () => t("That file is too big to be a song from this game."),
  sound: () => t("There is no song to open in that sound file. Only the ones saved by this game carry theirs."),
  newer: () => t("That song was saved by a newer version of the game. Reload the page and try again."),
  other: () => t("That isn't a song from this game, or it is damaged."),
};
const problem = id => ({ problem: PROBLEMS[id]() });

// The song in a file's bytes: {song} or {problem: what to tell the player}.
export function openSong(bytes) {
  if (bytes.length > MAX_FILE) return problem("big");
  const sound = isRiff(bytes), text = sound ? chunkOf(bytes, CHUNK) : bytes;
  if (!text) return problem("sound");
  if (text.length > MAX_SONG) return problem(sound ? "other" : "big");
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(text)); } catch { return problem("other"); }
  if (plain(data) && own(data, "format") === FORMAT && Number.isInteger(own(data, "v")) && data.v > VERSION) return problem("newer");
  const song = checkSong(data);
  return song ? { song } : problem("other");
}
export async function openFile(file) {
  if (file.size > MAX_FILE) return problem("big");   // before any of it is read
  try { return openSong(new Uint8Array(await file.arrayBuffer())); } catch { return problem("other"); }
}
