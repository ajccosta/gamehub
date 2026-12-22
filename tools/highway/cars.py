"""Reads the game's modelled cars (Assets/Resources/CarModels) with Blender.

    blender --background --factory-startup --python-exit-code 1 --python cars.py -- <CarModels folder> <out.jsonl>

One line per car, with the same `parts` as `Export.exe cars` gives the cars the
game builds in code: triangle corners in the game's axes (x right, y up, z forward).
"""
import json
import os
import sys

import bpy

folder, out = sys.argv[sys.argv.index("--") + 1:]
SCALE = 1.05  # CarModels.cs


def gamma(c):
    c = max(0.0, min(1.0, c))
    return round(12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055, 4)


def game(v, scale=1.0):
    """Blender's import (nose to -y, left to +x, z up) as the game's x right, y up, z forward."""
    return [round(-v.x * scale, 4), round(v.z * scale, 4), round(-v.y * scale, 4)]


def part(obj, materials):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    mesh.calc_loop_triangles()
    turn = obj.matrix_world.to_3x3().inverted().transposed()
    groups = {}
    for tri in mesh.loop_triangles:
        name = obj.material_slots[tri.material_index].name.split(".")[0]
        m = materials[name]
        g = groups.setdefault(name, {"material": name, "colour": [gamma(c) for c in m["colour"]], "glow": m["emit"],
                                     "metal": m["metal"], "rough": m["rough"], "at": [], "normal": []})
        for corner in range(3):
            g["at"] += game(obj.matrix_world @ mesh.vertices[tri.vertices[corner]].co, SCALE)
            g["normal"] += game((turn @ mesh.corner_normals[tri.loops[corner]].vector).normalized())
    return {"name": obj.name, "groups": list(groups.values())}


with open(out, "w") as f:
    for name in sorted(n[:-4] for n in os.listdir(folder) if n.endswith(".fbx")):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=os.path.join(folder, name + ".fbx"))
        bpy.context.view_layer.update()
        with open(os.path.join(folder, name + ".json")) as j:
            materials = {m["name"]: m for m in json.load(j)["materials"]}
        parts = [part(o, materials) for o in bpy.context.scene.objects if o.type == "MESH"]
        f.write(json.dumps({"id": name, "parts": parts}, separators=(",", ":")) + "\n")
