// What the written rules leave open, in one place to change. The lobby's own choices are SETTINGS in
// rules.js. Times are in seconds.
export const CHOICES = {
  deal: 60,             // at most, for everyone to look at their card
  asleep: 4,            // the village falls asleep, before the first role is called
  laterCompanion: 1 / 3, // the Companion's step after the first night, as a part of a night step
  doomed: 12,           // for the Reaper to save whoever was voted out; always waited for
  dusk: 8,              // what the vote led to, before the next night
  shot: 20,             // for the Carabineer's last shot
  rattleEvery: 20,      // between one rattle of the keys and the next
  rattles: 10,          // a dead Key rattler's keys, per game
  autoWolves: n => n >= 8 ? 2 : 1,        // the lobby's "Auto"
  roomForWolves: (n, w) => 2 * w + 1 < n, // fewer wolves than this, or one night could end the game
};
