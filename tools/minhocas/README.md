# Minhocas' strongest computer player

- `src/games/minhocas/expert.js` plays: it searches walks and throws in the rules' own simulation and
  weighs what comes of them. `EFFORT` there says how much it tries.
- `src/games/minhocas/weights.js` is what it weighs them by: twelve numbers, the only thing trained.
- `baseline.js` is the player from before it (Easy, Medium and Hard), frozen as the yardstick.

It uses what a person at the board can see, never the winds to come (they can be worked out from the
state, so take care not to).

## Playing matches

    node tools/minhocas/arena.js --a expert --b hard --games 400 --from 1000000
    node tools/minhocas/arena.js --a expert=run1.json --b expert --set worms=1,land=2 --players 3

Each set-up is played from every seat. The interval is 95 %, over set-ups. Thinking times are only
worth reading on a quiet machine (`--workers 1`).

## Training again

After a change to the rules, the weapons or `expert.js`:

    node tools/minhocas/tune.js --out run1.json --seed 1 --minutes 60 --workers 28

1. Run a few with different `--seed`s, one per machine. Each writes its state every round and carries
   on from its file if started again.
2. Compare the answers with `arena.js` against `expert` and `hard`, and keep one only if it wins.
3. Copy its `weights` into `weights.js`, then measure again on game numbers nobody has used.

Game numbers: training starts at 100,000,000; 5,000,000 was used while writing the player; the
published results are from 1,000,000 up. Pick a fresh range for a fresh check.

## The weights in use

From 24 December 2026: three runs of 78 minutes (30 rounds, 94,080 games each), one per 56-thread
machine, starting from weights set by hand. Run 3 (`--seed 3`) won; the others did not clearly improve.
On games not used for training or for choosing, two players, 95 % intervals over set-ups:

| Strongest against | games | from | wins |
|---|---|---|---|
| the old Hard | 1600 | 1,000,000 | 88.6 % ± 1.5 |
| itself with the hand-set weights | 1600 | 1,100,000 | 52.9 % ± 1.6 |
| two old Hards | 300 | 1,300,000 | 66.7 % ± 5.1 (even is 33.3 %) |
| three old Hards | 240 | 1,400,000 | 55.0 % ± 5.4 (even is 25 %) |
| the old Medium | 400 | 1,500,000 | 99.0 % ± 1.0 |
| the old Easy | 400 | 1,600,000 | 98.5 % ± 1.2 |

So the search in `expert.js` brings nearly all of the gain and training a little. Decisions with six
games at once on that machine: median 156 ms, 99 % within 295, most 457 (old Hard: 236, 617, 689).
