"""Materialize exact verified local-only GLBs before Godot import.

No network calls or new generated/fallback bodies. Every model is required
for the signed overnight test bundle. Any missing, invalid, or unpinned
part aborts the build before files are copied into the export tree.
"""
from __future__ import annotations
import hashlib
import json
import math
import pathlib
import struct

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art/overnight_assets"
DEST = ROOT / "godot/art/overnight"
REQUIRED = {
    "female_warrior.glb": ("hero", 4000),
    "wolf_warrior.glb": ("hero", 4000),
    "white_knight.glb": ("hero", 4000),
    "lion_base.glb": ("static", 500),
    "lion_palace.glb": ("static", 2000),
}

def sha(data): return hashlib.sha256(data).hexdigest()

def need(test, msg):
    if not test:
        raise ValueError(msg)

def validate(data, name):
    kind, min_triangles = REQUIRED[name]
    need(len(data) > 32, f"{name}: truncated")
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    need(magic == b"glTF" and version == 2 and length == len(data), f"{name}: invalid glb")
    size, typ = struct.unpack_from("<I4s", data, 12)
    need(typ == b"JSON" and size % 4 == 0 and size + 28 <= len(data), f"{name}: invalid JSON chunk")
    doc = json.loads(data[20:20 + size])
    bin_size, typ = struct.unpack_from("<I4s", data, 20 + size)
    need(typ == b"BIN\x00" and 28 + size + bin_size == len(data) and bin_size > 0, f"{name}: missing binary")
    need(doc.get("asset", {}).get("version") == "2.0", f"{name}: wrong version")
    def contains_uri(value):
        if isinstance(value, dict):
            return "uri" in value or any(contains_uri(v) for v in value.values())
        if isinstance(value, list):
            return any(contains_uri(v) for v in value)
        return False
    need(not contains_uri(doc), f"{name}: external URI or nonbinary URI present")
    buffers = doc.get("buffers", [])
    need(len(buffers) == 1 and "uri" not in buffers[0] and 0 < buffers[0].get("byteLength", 0) <= bin_size, f"{name}: nonlocal/missing buffer")
    views = doc.get("bufferViews", [])
    for v in views:
        need(v.get("buffer", -1) == 0 and isinstance(v.get("byteLength"), int) and 0 <= v.get("byteOffset", 0) <= v.get("byteOffset", 0) + v["byteLength"] <= bin_size, f"{name}: invalid buffer view")
    images = doc.get("images", [])
    need(bool(images), f"{name}: no embedded textures")
    for image in images:
        idx = image.get("bufferView", -1)
        need("uri" not in image and isinstance(idx, int) and 0 <= idx < len(views) and image.get("mimeType") in {"image/png", "image/jpeg", "image/webp", "image/ktx2"}, f"{name}: nonlocal or invalid image")
        need(views[idx]["byteLength"] >= 128, f"{name}: empty texture")
    textures = doc.get("textures", [])
    materials = doc.get("materials", [])
    for texture in textures:
        source = texture.get("source", texture.get("extensions",{}).get("KHR_texture_basisu",{}).get("source",-1))
        need(isinstance(source,int) and source in range(len(images)), f"{name}: missing embedded texture source")
    need(bool(textures) and any(m.get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index", -1) in range(len(textures)) for m in materials), f"{name}: no textured PBR material")
    nodes = doc.get("nodes", [])
    accessors = doc.get("accessors", [])
    binary_start = 28 + size

    def float_rows(index):
        a = accessors[index]
        n = {"SCALAR":1, "VEC3":3, "VEC4":4}.get(a.get("type"), 0)
        if n == 0 or a.get("componentType") != 5126 or "sparse" in a:
            return []
        view_id = a.get("bufferView", -1)
        if not 0 <= view_id < len(views):
            return []
        v = views[view_id]
        offset = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = v.get("byteStride", n * 4)
        count = a.get("count", 0)
        if not 1 <= count <= 12000 or stride < n * 4 or offset + (count-1)*stride + n*4 > v.get("byteOffset",0)+v["byteLength"]:
            return []
        rows = [struct.unpack_from("<"+"f"*n, data, binary_start + offset + i*stride) for i in range(count)]
        return rows if all(math.isfinite(x) for row in rows for x in row) else []

    meshes = doc.get("meshes", [])
    triangles = 0
    skinned = 0
    for m in meshes:
        for p in m.get("primitives", []):
            attrs = p.get("attributes", {})
            need(p.get("mode", 4) == 4 and attrs.get("POSITION", -1) in range(len(accessors)), f"{name}: bad primitive")
            index = p.get("indices", attrs["POSITION"])
            need(index in range(len(accessors)), f"{name}: invalid index")
            count = accessors[index].get("count", 0)
            need(isinstance(count, int) and count >= 3 and count % 3 == 0, f"{name}: invalid triangles")
            triangles += count // 3
            if {"JOINTS_0", "WEIGHTS_0"} <= attrs.keys():
                skinned += count // 3
    need(triangles >= min_triangles, f"{name}: geometry too small ({triangles})")
    if kind == "hero":
        skins = doc.get("skins", [])
        need(skinned >= min_triangles and any(len(s.get("joints", [])) >= 12 for s in skins) and any(n.get("skin", -1) in range(len(skins)) and n.get("mesh", -1) in range(len(meshes)) for n in nodes), f"{name}: no real skinned body")
        joints = {j for skin in skins for j in skin.get("joints", [])}
        for clip in ["HeroIdle", "HeroWalk"]:
            candidates = [a for a in doc.get("animations", []) if clip in a.get("name", "")]
            need(len(candidates) == 1, f"{name}: missing/ambiguous {clip}")
            animation = candidates[0]
            channels = [c for c in animation.get("channels", []) if c.get("target", {}).get("path") in {"rotation","translation","scale"} and c.get("target", {}).get("node") in joints]
            need(len(channels) >= 8, f"{name}: too few animated joints in {clip}")
            moving = set()
            for c in channels:
                sampler = animation["samplers"][c["sampler"]]
                times = float_rows(sampler["input"])
                values = float_rows(sampler["output"])
                if sampler.get("interpolation") == "CUBICSPLINE":
                    values = values[1::3]
                if len(times) < 3 or len(values) != len(times) or times[-1][0] - times[0][0] <= .15:
                    continue
                first = values[0]
                def difference(row):
                    raw = sum((u-v)**2 for u,v in zip(first,row))
                    if c["target"]["path"] == "rotation":
                        raw = min(raw, sum((u+v)**2 for u,v in zip(first,row)))
                    return raw
                if max(map(difference, values)) > 1e-7:
                    moving.add(c["target"]["node"])
            need(len(moving) >= 8, f"{name}: nontrivial motion channels missing in {clip}")
        if name == "wolf_warrior.glb":
            names = [n.get("name") for n in nodes]
            need(names.count("SwordFXStart") == 1 and names.count("SwordFXEnd") == 1, f"{name}: sword-specific moving arc markers missing")
    return triangles

def main():
    manifest = json.loads((SOURCE / "manifest.json").read_text())
    need(manifest.get("format") == "lotv-overnight-glb-v1", "Bad manifest format")
    assets = manifest.get("assets", [])
    need(len(assets) == len(REQUIRED) and {a.get("filename") for a in assets} == set(REQUIRED), "All five exact models required")
    verified = {}
    for entry in assets:
        name = entry["filename"]
        stem = pathlib.Path(name).stem
        parts = entry.get("parts", [])
        need(1 <= len(parts) <= 256 and 1 <= entry.get("bytes", 0) <= 128 * 1024 * 1024, f"{name}: invalid part/byte count")
        data = bytearray()
        for i, p in enumerate(parts):
            expected = f"{stem}-part-{i:03d}.bin"
            need(p.get("name") == expected, f"{name}: wrong part name")
            bit = (SOURCE / expected).read_bytes()
            need(len(bit) == p.get("size") and sha(bit) == p.get("sha256"), f"{name}: part mismatch {i}")
            data.extend(bit)
        need(len(data) == entry.get("bytes") and sha(data) == entry.get("sha256"), f"{name}: total mismatch")
        triangles = validate(data, name)
        verified[name] = data
        print(f"PASS pinned {name}: {len(data)} bytes, {triangles} triangles, SHA256 {sha(data)}")
    DEST.mkdir(parents=True, exist_ok=True)
    for name, data in verified.items():
        (DEST / name).write_bytes(data)
    print("PASS all five original embedded-model GLBs; no network or substitute geometry")

if __name__ == "__main__": main()
