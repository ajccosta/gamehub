// How often each side does what, counted from the computer players' own games by tools/avelar-fit.mjs
// (which rewrites this file). The brain reads it to weigh the ways evil could be seated, and the
// Assassin to tell Merlin from the other good players.
//   vote[side][dirty][onTeam]  the chance of approving a team (dirty: evil on it), side good | evil | merlin
//   lead[side][k]              the chance a leader of that side puts forward a team with k evil (3: 3 or more)
//   fail[later][k][f]          the chance k evil on a quest (first quest: later 0) play f Fails
export const FIT = {
  vote: {
    good: [[0.622, 0.937], [0.089, 0.466]],
    evil: [[0.199, 0.5], [0.826, 0.949]],
    merlin: [[0.614, 0.964], [0.067, 0.322]],
  },
  lead: {
    good: [0.755, 0.201, 0.043, 0.001],
    evil: [0.032, 0.856, 0.108, 0.005],
    merlin: [0.871, 0.115, 0.013, 0.001],
  },
  fail: [
    [[1], [0.459, 0.541], [0.233, 0.512, 0.256], [0.25, 0.25, 0.25, 0.25]],
    [[1], [0.001, 0.999], [0.003, 0.508, 0.489], [0.031, 0.031, 0.156, 0.781]],
  ],
};
