# The High Way's tracks and cars, for the lobby

The lobby's race setup shows the track and the car a race will really use. A track comes out of a
seed, so the lobby offers a fixed set of seeds and carries each one's map; both the maps and the cars
are made here, by the game's own C# running without Unity. Nothing here is loaded by the site.

Run it again when the game changes how it makes tracks, or its cars. If it isn't, the lobby shows
maps of roads the race no longer has.

    GAME=~/Projects/thehighway-integration  WORK=$(mktemp -d)
    python3 -I tools/highway/sources.py $GAME $WORK/src     # the game's code, less the Unity scene
    cp tools/highway/{Unity,Export}.cs $WORK/src
    node tools/highway/pool.mjs > $WORK/runs.txt            # every track the lobby offers
    bash tools/highway/export.sh $WORK                      # Mono; heavy, so on a node with many cores
    blender --background --factory-startup --python-exit-code 1 \
      --python tools/highway/cars.py -- $GAME/Assets/Resources/CarModels $WORK/models.jsonl
    node tools/highway/pack.mjs $WORK                       # writes src/games/highway/{catalogue.js,tracks,cars}

- `pool.mjs`: which tracks and cars are offered. Add to the ends of its lists.
- `Unity.cs`: the few Unity types the game's code needs. `Export.cs`: what is written out.
- `../../src/games/highway/land.js` draws the hills under a track by the same sums as the game, so a
  change to the game's `TrackHeightField.cs` has to be made there too.
