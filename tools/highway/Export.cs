// Writes what the hub's race setup shows, from the game's own code:
//   Export.exe tracks <generator> <size> <hills> WORD...   one JSON line a track
//   Export.exe cars                                        one JSON line a car
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using UnityEngine;

public static class Export
{
    const int Padding = 2, Grid = 24;

    static string N(double v) { return Math.Round(v, 4).ToString("0.####", CultureInfo.InvariantCulture); }
    static string S(string s) { return "\"" + (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }
    static string List(IEnumerable<string> v) { return "[" + string.Join(",", v.ToArray()) + "]"; }
    static string Points(IEnumerable<Vector2> v) { return List(v.Select(p => N(p.x) + "," + N(p.y))); }

    public static void Main(string[] args)
    {
        if (args[0] == "cars") foreach (CarSpec car in Cars.All) Console.WriteLine(Car(car));
        else for (int i = 4; i < args.Length; i++) Console.WriteLine(Track(args[1], int.Parse(args[2]), int.Parse(args[3]), args[i]));
    }

    // Exactly what a race made online asks for (NetClient, then GenerateTrackScript).
    static string Track(string generator, int size, int hills, string word)
    {
        int seed = SeedWords.SeedOf(SeedWords.Normalise(word));
        TrackBlueprint t = TrackBlueprint.Create(seed, TrackGenerators.Find(generator), new TrackRequest { Size = size, Hilliness = hills });
        TrackShape shape = t.Shape;
        var o = new List<string>
        {
            "\"word\":" + S(word), "\"seed\":" + seed, "\"biome\":" + (int)t.Biome.Kind, "\"length\":" + N(t.LapLength),
            "\"corners\":" + t.Corners, "\"note\":" + S(t.Note), "\"climb\":" + N(t.Climb), "\"line\":" + Points(t.Centreline),
        };
        if (shape.Lift != null) o.Add("\"lift\":" + List(shape.Lift.Select(v => N(v))));
        if (shape.Chicanes != null) o.Add("\"chicanes\":" + Points(shape.Chicanes));
        if (shape.Open) { o.Add("\"gap\":" + shape.Gap); o.Add("\"finish\":" + shape.Finish); }
        foreach (string f in new[] { "originX", "originZ", "climbFrom", "climbSpan", "climbHeight" }) o.Add("\"" + f + "\":" + N((float)Field(t.Field, f)));
        Vector2 way = (Vector2)Field(t.Field, "climbDirection");
        o.Add("\"climbDirection\":[" + way.x.ToString("R", CultureInfo.InvariantCulture) + "," + way.y.ToString("R", CultureInfo.InvariantCulture) + "]");
        // A few heights, to check the hub's own sums against.
        o.Add("\"heights\":" + List(Enumerable.Range(0, 5).Select(i => t.Centreline[i * t.Centreline.Count / 5]).Select(p => N(t.Field.RoughHeightAt(p.x, p.y)))));
        if (shape.Terrain != null) o.Add("\"ground\":" + Ground(t));
        return "{" + string.Join(",", o.ToArray()) + "}";
    }

    static object Field(TrackHeightField f, string name)
    {
        return typeof(TrackHeightField).GetField(name, System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).GetValue(f);
    }

    // A hill climb's own land, as heights on a grid over the square its map shows.
    static string Ground(TrackBlueprint t)
    {
        float cell = t.CellSize;
        var xs = t.Centreline.Select(p => Mathf.RoundToInt(p.x / cell)).ToArray();
        var zs = t.Centreline.Select(p => Mathf.RoundToInt(p.y / cell)).ToArray();
        float x0 = (xs.Min() - Padding - 0.5f) * cell, x1 = (xs.Max() + Padding + 0.5f) * cell;
        float z0 = (zs.Min() - Padding - 0.5f) * cell, z1 = (zs.Max() + Padding + 0.5f) * cell;
        float span = Mathf.Max(x1 - x0, z1 - z0) * 1.04f, left = (x0 + x1 - span) / 2f, bottom = (z0 + z1 - span) / 2f;
        var h = new List<string>();
        for (int j = 0; j <= Grid; j++)
            for (int i = 0; i <= Grid; i++) h.Add(N(t.Field.RoughHeightAt(left + span * i / Grid, bottom + span * j / Grid)));
        return List(h);
    }

    static string Car(CarSpec car)
    {
        var o = new List<string>
        {
            "\"id\":" + S(car.Id), "\"name\":" + S(car.Name), "\"blurb\":" + S(car.Blurb), "\"kmh\":" + Mathf.RoundToInt(car.TopSpeed * 3.6f),
            "\"paint\":" + Rgb(car.Paint),
            "\"ratings\":" + List(new[] { car.SpeedRating, car.AccelerationRating, car.HandlingRating, car.GripRating, car.BrakingRating, car.OffRoad }.Select(v => N(v))),
        };
        GameObject built = ProceduralCars.Build(car);
        if (built != null) o.Add("\"parts\":" + List(built.transform.children.Select(Part)));
        return "{" + string.Join(",", o.ToArray()) + "}";
    }

    static string Rgb(Color c) { return "[" + N(c.r) + "," + N(c.g) + "," + N(c.b) + "]"; }

    // Every triangle's corners, with their normals, material by material.
    static string Part(Transform t)
    {
        Mesh mesh = t.gameObject.GetComponent<MeshFilter>().sharedMesh;
        Material[] mats = t.gameObject.GetComponent<MeshRenderer>().sharedMaterials;
        return "{\"name\":" + S(t.gameObject.name) + ",\"groups\":" + List(mesh.parts.Select((part, i) =>
            "{\"material\":" + S(mats[i].name) + ",\"colour\":" + Rgb(mats[i].color) + ",\"glow\":" + (mats[i].glows ? 1 : 0)
            + ",\"at\":" + List(part.Select(v => mesh.vertices[v] + t.localPosition).Select(p => N(p.x) + "," + N(p.y) + "," + N(p.z)))
            + ",\"normal\":" + List(part.Select(v => mesh.normals[v]).Select(p => N(p.x) + "," + N(p.y) + "," + N(p.z))) + "}")) + "}";
    }
}
