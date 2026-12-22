"""Turns the hub's icon.svg into the picture on the app's icon, so there is one drawing of it.

    python3 icon.py ../icon.svg drawable/icon_front.xml

Android's vector drawables have only paths, so this writes the few shapes icon.svg uses as paths: rect,
polygon, path and circle, in groups that pass on their stroke and may be clipped or carry a matrix (on
circles only). The dark square behind them is left out: it's the icon's background colour.
"""
import math
import re
import sys
import xml.etree.ElementTree as ET

SVG = "{http://www.w3.org/2000/svg}"
PASSED_ON = ("fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "paint-order", "matrix")
# The drawing is a hexagon 163 across from its middle, (300, 263). Android may cut an icon down to a circle
# of 36 out of 54, so the hexagon goes in one of 33.
MIDDLE, HALF = (300, 263), 163 / 33 * 54


def circle(cx, cy, r, m):
    """Four curves; with a matrix (a, b, c, d, e, f) an ellipse, on the die's faces."""
    k = 0.5523 * r
    pts = [(cx + r, cy), (cx + r, cy + k), (cx + k, cy + r), (cx, cy + r), (cx - k, cy + r), (cx - r, cy + k), (cx - r, cy),
           (cx - r, cy - k), (cx - k, cy - r), (cx, cy - r), (cx + k, cy - r), (cx + r, cy - k), (cx + r, cy)]
    a, b, c, d, e, f = m
    p = [f"{a * x + c * y + e:.2f},{b * x + d * y + f:.2f}" for x, y in pts]
    return f"M{p[0]}" + "".join("C" + " ".join(p[i:i + 3]) for i in (1, 4, 7, 10)) + "Z"


def outline(node, m):
    tag, at = node.tag.removeprefix(SVG), node.attrib
    if tag == "path":
        return at["d"]
    if tag == "polygon":
        return "M" + "L".join(at["points"].split()) + "Z"
    if tag == "circle":
        return circle(float(at["cx"]), float(at["cy"]), float(at["r"]), m)
    if tag == "rect":
        x, y, w, h = (float(at[k]) for k in ("x", "y", "width", "height"))
        return f"M{x},{y}h{w}v{h}h{-w}Z"
    raise SystemExit(f"icon.svg has a <{tag}>, which icon.py can't draw yet")


def paths(node, style):
    """The Android paths of one shape: its stroke and its fill, in the order they're painted."""
    d = outline(node, style.get("matrix", (1, 0, 0, 1, 0, 0)))
    fill, stroke, out = style.get("fill", "#000000"), style.get("stroke", "none"), []
    if fill != "none":
        out.append(f'<path android:pathData="{d}" android:fillColor="{fill}"/>')
    if stroke != "none":
        out.append(f'<path android:pathData="{d}" android:strokeColor="{stroke}" android:strokeWidth="{style.get("stroke-width", 1)}"'
                   f' android:strokeLineCap="{style.get("stroke-linecap", "butt")}" android:strokeLineJoin="{style.get("stroke-linejoin", "miter")}"/>')
    return out[::-1] if style.get("paint-order") == "stroke" else out


def walk(node, style, clips):
    style = {**style, **{k: v for k, v in node.attrib.items() if k in PASSED_ON}}
    if move := re.fullmatch(r"matrix\((.*)\)", node.get("transform", "matrix(1 0 0 1 0 0)")):
        if "transform" in node.attrib:
            style["matrix"] = tuple(float(n) for n in move[1].split())
    else:
        raise SystemExit("icon.py only knows matrix() transforms")
    if node.tag != SVG + "g":
        return paths(node, style)
    inside = [line for child in node for line in walk(child, style, clips)]
    clip = re.fullmatch(r"url\(#(.*)\)", node.get("clip-path", ""))
    return ["<group>", f'<clip-path android:pathData="{clips[clip[1]]}"/>', *inside, "</group>"] if clip else inside


def main(source, target):
    top = ET.parse(source).getroot()
    clips = {c.get("id"): outline(c[0], None) for c in top.iter(SVG + "clipPath")}
    shapes = [n for n in top if n.tag not in (SVG + "clipPath", SVG + "rect")]
    size = math.ceil(2 * HALF)
    with open(target, "w") as f:
        f.write("\n".join(['<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp"',
                           f'  android:viewportWidth="{size}" android:viewportHeight="{size}">',
                           f'<group android:translateX="{size / 2 - MIDDLE[0]}" android:translateY="{size / 2 - MIDDLE[1]}">',
                           *(line for n in shapes for line in walk(n, {}, clips)), "</group>", "</vector>", ""]))


main(*sys.argv[1:])
