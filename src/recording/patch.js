// What changed between two game states (plain JSON), as small plain JSON of its own:
//   [0, value]                    this is the value now
//   [1, {key: patch}, [gone]?]    an object: these keys changed, those went
//   [2, length, {i: patch}, [new]] an array: cut to `length`, these items changed, those were added
// diff gives undefined when nothing did. Neither function changes what it's given.

const isObject = v => v !== null && typeof v === "object";
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// As JSON would carry it: undefined and functions don't travel, NaN and the infinities become null.
const kept = v => v !== undefined && typeof v !== "function";
const plain = v => isObject(v) ? JSON.parse(JSON.stringify(v)) : typeof v === "number" && !Number.isFinite(v) || !kept(v) ? null : v;

export function diff(a, b) {
  if (a === b) return undefined;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) { const v = plain(b); return v === a ? undefined : [0, v]; }
  const changed = {};
  let any = false;
  const note = (k, x, y) => { const d = diff(x, y); if (d) { changed[k] = d; any = true; } };
  if (Array.isArray(a)) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) note(i, a[i], b[i]);
    if (!any && a.length === b.length) return undefined;
    return b.length > n ? [2, n, changed, b.slice(n).map(plain)] : [2, n, changed];
  }
  const gone = [];
  for (const k in a) if (has(a, k) && !(has(b, k) && kept(b[k]))) gone.push(k);
  for (const k in b) if (has(b, k) && kept(b[k])) { if (has(a, k)) note(k, a[k], b[k]); else { changed[k] = [0, plain(b[k])]; any = true; } }
  return gone.length ? [1, changed, gone] : any ? [1, changed] : undefined;
}

// `a` with the patch applied, sharing what didn't change. Throws if the patch doesn't fit.
export function patch(a, d) {
  if (d[0] === 0) return d[1];
  if (!isObject(a) || Array.isArray(a) !== (d[0] === 2)) throw new Error("patch doesn't fit");
  if (d[0] === 2) {
    const out = a.slice(0, d[1]);
    for (const i in d[2]) { if (!(i in out)) throw new Error("patch doesn't fit"); out[i] = patch(a[i], d[2][i]); }
    return d[3] ? out.concat(d[3]) : out;
  }
  const out = { ...a };
  for (const k of d[2] || []) delete out[k];
  for (const k in d[1]) if (k !== "__proto__") out[k] = patch(has(a, k) ? a[k] : undefined, d[1][k]);
  return out;
}
