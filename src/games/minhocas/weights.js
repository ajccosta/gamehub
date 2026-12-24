// What Minhocas' strongest computer player (expert.js) cares about, in points of a foe's health. Found by
// playing: tools/minhocas/README.md says how to train them again.
export const WEIGHTS = {
  own: 1.2,       // a point of its own health
  kill: 30,       // a foe gone, on top of the health it had
  lose: 30,       // one of its own gone
  threat: .5,     // a point of harm the next foes could do
  near: 2,        // a hundred cells between its worm and the nearest foe
  flood: 40,      // a worm the rising sea is about to reach
  shore: 5,       // its worm standing right by the water
  cluster: 6, dynamite: 8, bat: 4, strike: 12, teleport: 12,   // using up one of these
};
