// What a song can be saved as, an entry each: the box that offers them (saving.js) is drawn from this table.
import { BAND, PARTS, TITLES } from "./music.js";
import { soundBytes } from "./wav.js";
import { withChunk } from "./riff.js";
import { midiBytes } from "./midi.js";
import { toBytes, CHUNK } from "./file.js";
import { scope } from "../../i18n.js";

const { msg, tr } = scope("cantiga");

export const songTitle = song => tr(TITLES[song.title]);

// kind: the end of the file's name. bytes: the file itself, of a song (a promise is fine).
export const FORMATS = [
  { id: "sound", name: msg("Sound (WAV)"), kind: "wav", type: "audio/wav", hint: msg("To listen to anywhere. This game can open it again too."),
    bytes: async song => withChunk(await soundBytes(song), CHUNK, toBytes(song)) },
  { id: "song", name: msg("Song file"), kind: "cantiga", type: "application/octet-stream", hint: msg("A small file, to open here again and go on writing."),
    bytes: toBytes },
  { id: "midi", name: msg("Notes (MIDI)"), kind: "mid", type: "audio/midi", hint: msg("For GarageBand and other music programs, with a track for each instrument."),
    bytes: song => midiBytes(song, songTitle(song), Object.fromEntries(BAND.map(p => [p, tr(PARTS[p].name)]))) },
];
