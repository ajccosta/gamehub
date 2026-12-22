"""Copies the game sources the exporter compiles into a folder, leaving out the halves that build a
race scene in Unity: `python3 -I sources.py <game checkout> <folder>`."""
import pathlib, re, sys

game, out = pathlib.Path(sys.argv[1]) / "Assets/Scripts", pathlib.Path(sys.argv[2])
FILES = """TrackGeneration/TrackBlueprint TrackGeneration/ITrackGenerator TrackGeneration/TrackGenerators
TrackGeneration/TrackHeightField TrackGeneration/TrackLine TrackGeneration/TrackTunnels
TrackGeneration/Circuit/CircuitLayout TrackGeneration/Circuit/CircuitTrackGenerator
TrackGeneration/Climb/ClimbLayout TrackGeneration/Climb/ClimbTrackGenerator
TrackGeneration/Climb/MountainTerrain TrackGeneration/Climb/RoadSearch
TrackGeneration/Mixed/MixedLayout TrackGeneration/Mixed/MixedTrackGenerator
TrackGeneration/Tiles/TileLayout TrackGeneration/Tiles/TileTrackGenerator TrackGeneration/Tiles/TrackNode
TrackGeneration/Voronoi/VoronoiLayout TrackGeneration/Voronoi/VoronoiTrackGenerator
TrackScripts/Biome Menu/SeedWords CarScripts/Cars CarScripts/ProceduralCars""".split()


def without(text, start):
    """The text without the block that opens after `start`, which keeps its (empty) braces."""
    at = text.find(start)
    if at < 0:
        return text
    i = open_ = text.index("{", at)
    depth = 0
    while True:
        depth += {"{": 1, "}": -1}.get(text[i], 0)
        i += 1
        if not depth:
            return text[:open_] + "{ }" + text[i:]


out.mkdir(parents=True, exist_ok=True)
for name in FILES:
    text = (game / (name + ".cs")).read_text(encoding="utf-8-sig")
    for start in ("public void Build(TrackBlueprint", "public void ApplyTo(CarControlScript", "static void ApplyTo(CarControlScript"):
        text = without(text, start)
    if name.endswith("ITrackGenerator"):
        text = text[: text.index("/// <summary>What the race scene gives")]
    if name.endswith("TileTrackGenerator"):
        text = re.sub(r"// -+ the road.*?(?=// -+ centre line)", "", text, flags=re.S)
    (out / (name.split("/")[-1] + ".cs")).write_text(text, encoding="utf-8")
