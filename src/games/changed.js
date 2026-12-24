// What a game's sounds table (sounds.js) asks of two states, the one shown before and the one now:
// each of these makes a `when(was, is)`.

// A new move of this type, in the games that keep their last one in `last` and count them in `seq`.
export const did = (type, test = () => true) => (was, is) =>
  is.seq !== was.seq && !!is.last && is.last.type === type && test(is.last, is, was);

// Something counted by f went up, or down. Gives by how much, or false.
export const more = f => (was, is) => { const d = f(is) - f(was); return d > 0 ? d : false; };
export const less = f => (was, is) => { const d = f(was) - f(is); return d > 0 ? d : false; };

// Something read by f is another value now; with `to`, that value.
export const turned = (f, to) => (was, is) => { const v = f(is); return v !== f(was) && (to === undefined || v === to); };

export const sum = (list, f = v => v) => (list || []).reduce((n, v) => n + (f(v) || 0), 0);
export const count = (list, f = v => v) => (list || []).filter(f).length;
