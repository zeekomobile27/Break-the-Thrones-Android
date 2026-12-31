"""Assemble exact verified original final hero GLB from pinned local blobs.

The parts format is used only to keep repository upload sizes manageable.
No remote asset fetch, no dynamically downloaded or constructed runtime code.
"""
import hashlib,json,pathlib
from verify_owner_hero_asset import verify
ROOT=pathlib.Path(__file__).resolve().parents[1]
SOURCE=ROOT/"art/owner_hero_asset"
TARGET=ROOT/"godot/art/character/road_companion_idle.glb"
def digest(data):return hashlib.sha256(data).hexdigest()
manifest=json.loads((SOURCE/"manifest.json").read_text())
assert manifest["format"]=="lotv-owner-hero-glb-v1"
parts=manifest["parts"]
assert 1<=len(parts)<=80
merged=bytearray()
for i,part in enumerate(parts):
    assert part["name"]==f"part-{i:03d}.bin"
    data=(SOURCE/part["name"]).read_bytes()
    assert len(data)==part["size"] and digest(data)==part["sha256"]
    merged.extend(data)
assert len(merged)==manifest["bytes"] and digest(merged)==manifest["sha256"]
TARGET.parent.mkdir(parents=True,exist_ok=True)
TARGET.write_bytes(merged)
assert verify(TARGET,manifest["sha256"])==manifest["sha256"]
print("PASS exact bundled owner hero asset; no runtime download")
