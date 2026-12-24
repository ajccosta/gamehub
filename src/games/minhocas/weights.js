// What Minhocas' strongest computer player (expert.js) cares about, in points of a foe's health. Found by
// playing: tools/minhocas/README.md says how to train them again.
export const WEIGHTS = {
  own: 2.171,     // a point of its own health
  kill: 516.9,    // a foe gone, on top of the health it had
  lose: 3.683,    // one of its own gone
  threat: 5.397,  // a point of harm the next foes could do
  near: 0.00167,  // a hundred cells between its worm and the nearest foe
  flood: 6.132,   // a worm the rising sea is about to reach
  shore: 364.9,   // its worm standing right by the water
  cluster: 0.791, dynamite: 13.32, bat: 136.2, strike: 0.3928, teleport: 19.19,   // using up one of these
};
