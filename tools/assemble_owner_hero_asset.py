"""Assemble exact verified original final hero GLB from pinned local blobs.

The parts format is used only to keep repository upload sizes manageable.
No remote asset fetch, no dynamically downloaded or constructed runtime code.
"""
import hashlib,json,pathlib,struct,zlib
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
# Apply the anatomically reconstructed hands to the original exact GLB.
# The original animation/cape/body buffers are byte-identical; no runtime patching.
correction=json.loads((SOURCE/"hand-correction.json").read_text())
assert correction["format"]=="lotv-hero-hand-correction-v1"
assert digest(merged)==correction["original_sha256"]
delta=(SOURCE/"hand-correction.bin").read_bytes()
assert len(delta)==correction["delta_bytes"] and digest(delta)==correction["delta_sha256"]
payload=zlib.decompress(delta)
base_offset=28+struct.unpack_from("<I",merged,12)[0]
base_binary=bytes(merged[base_offset:])
assert len(base_binary)==correction["original_binary_bytes"]
header_len=correction["header_bytes"]
assert 28+struct.unpack_from("<I",payload,12)[0]==header_len
merged=payload[:header_len]+base_binary+payload[header_len:]
assert len(merged)==correction["corrected_bytes"] and digest(merged)==correction["corrected_sha256"]
TARGET.parent.mkdir(parents=True,exist_ok=True)
TARGET.write_bytes(merged)
assert verify(TARGET,correction["corrected_sha256"])==correction["corrected_sha256"]
print("PASS exact bundled owner hero asset; no runtime download")
