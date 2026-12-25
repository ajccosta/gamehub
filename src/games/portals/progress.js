// The chambers finished on this device, by id: kept in the browser, and shown where a chamber is picked.
import { store } from "../../utils.js";

const KEY = "gh-portals";
const read = () => { try { const list = JSON.parse(store.get(KEY)); return Array.isArray(list) ? list : []; } catch { return []; } };

export const cleared = () => new Set(read());

export function markCleared(ids) {
  const had = read(), fresh = ids.filter(id => !had.includes(id));
  if (fresh.length) store.set(KEY, JSON.stringify([...had, ...fresh]));
}
