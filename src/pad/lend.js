// For a page that reads the controllers itself: the real ones and the phones in one list, as the browser would give
// them. Some engines only look at the first four places, so a phone goes in the first that's free and keeps it.
export function makeLender() {
  const places = new Map();   // a phone's own index -> its place in the list
  return (real, phones) => {
    const list = [...real], taken = i => list[i] || [...places.values()].includes(i);
    for (const [id, at] of [...places]) if (list[at] || !phones.some(p => p.index === id)) places.delete(id);
    for (const p of phones) {
      if (!places.has(p.index)) { let i = 0; while (taken(i)) i++; places.set(p.index, i); }
    }
    for (const p of phones) { const index = places.get(p.index); while (list.length <= index) list.push(null); list[index] = { ...p, index }; }
    return list;
  };
}
