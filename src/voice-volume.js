// How loud each voice in a call plays on this device, worked out from the settings (prefs.js): the call
// volume for everyone, times a volume per person, which this device remembers by the person's name (a
// device's token changes from room to room, a name usually doesn't). 1 is as sent; up to 2 makes a quiet
// device louder; the call volume multiplies them all. Muting someone plays them at 0 without forgetting
// their volume.

import { t } from "./i18n.js";

export const RANGE = { min: 0, max: 2, step: 0.05, text: v => t("{n}%", { n: Math.round(v * 100) }) };
const KEEP = 60;   // people remembered; the oldest go first

export const volumeKey = name => String(name || "").trim().toLowerCase();

// One person's volume, from the remembered map {key: volume}.
export function volumeOf(map, name) {
  const v = map && map[volumeKey(name)];
  return typeof v === "number" && v >= RANGE.min && v <= RANGE.max ? v : 1;
}

// The map with `name` set to `v` (a new object). A volume back at 100% is forgotten, and only the last
// KEEP people set are kept, so the map stays small.
export function withVolume(map, name, v) {
  const key = volumeKey(name), next = { ...(map || {}) };
  delete next[key];
  if (!key) return next;
  v = Math.min(RANGE.max, Math.max(RANGE.min, +v || 0));
  if (Math.abs(v - 1) > 1e-9) next[key] = v;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) delete next[k];
  return next;
}

// The gain of one voice's own node: its volume, 0 when muted. The call volume comes after, on everything
// the call plays (the ringing too).
export const gainOf = ({ person = 1, muted = false }) => muted ? 0 : Math.max(0, person);

// The limiter on what this device sends and on what it plays (a DynamicsCompressorNode's settings):
// sound under the threshold passes as it is, louder sound is held just above it, short of full scale.
export const LIMIT = { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.15 };
// That node also turns everything up by a fixed amount (its "makeup gain", set in the Web Audio spec):
// this is the gain that takes it back out.
export const limitTrim = ({ threshold, ratio }) => 10 ** (0.6 * (threshold - threshold / ratio) / 20);
