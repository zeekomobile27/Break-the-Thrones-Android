"""Strict integrity and real skinned-animation validation for the owner-approved hero.

No image billboards, runtime downloads, gameplay unlocks or account data.
The actual artwork is shipped as a locally verified GLB, with a private
reconstruction pipeline and documented final hashes.
"""
import hashlib
import json
import pathlib
import struct
import sys

def read_glb(path):
    raw=pathlib.Path(path).read_bytes()
    magic,version,total=struct.unpack_from("<4sII",raw)
    assert magic==b"glTF" and version==2 and total==len(raw)
    n,tag=struct.unpack_from("<I4s",raw,12)
    assert tag==b"JSON"
    doc=json.loads(raw[20:20+n])
    size,tag=struct.unpack_from("<I4s",raw,20+n)
    assert tag==b"BIN\0"
    blob=raw[28+n:28+n+size]
    assert len(blob)==size
    return raw,doc,blob

def values(doc,blob,i):
    a=doc["accessors"][i];v=doc["bufferViews"][a["bufferView"]]
    assert a["componentType"]==5126 and "sparse" not in a
    k={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
    off=v.get("byteOffset",0)+a.get("byteOffset",0);stride=v.get("byteStride",k*4)
    return [struct.unpack_from("<"+"f"*k,blob,off+j*stride) for j in range(a["count"])]

def verify(path,expected_sha=None):
    raw,doc,blob=read_glb(path)
    digest=hashlib.sha256(raw).hexdigest()
    if expected_sha:assert digest==expected_sha
    assert len(raw)<22_000_000
    assert doc.get("images") and all("uri" not in i and "bufferView" in i for i in doc["images"])
    nodes=doc["nodes"]
    skins=doc["skins"];assert skins
    for skin in skins:
        names={nodes[j].get("name","") for j in skin["joints"]}
        assert len(skin["joints"])==67 and {"root","head","wrist.L","foot.L","cape_upper","cape_mid","cape_lower","cape_side_lower.L","cape_side_lower.R","finger2-2.L","finger2-2.R"}<=names
    skinned_meshes={node["mesh"] for node in nodes if "mesh" in node and "skin" in node}
    assert len(skinned_meshes)==5,"Expected actual skinned body, two hands and two connected cuff meshes"
    tris=0;verts=0;textured=set()
    for mi in skinned_meshes:
        for p in doc["meshes"][mi]["primitives"]:
            assert p.get("mode",4)==4
            assert {"POSITION","NORMAL","JOINTS_0","WEIGHTS_0"}<=p["attributes"].keys()
            verts+=doc["accessors"][p["attributes"]["POSITION"]]["count"]
            tris+=doc["accessors"][p["indices"]]["count"]//3
            mat=doc["materials"][p["material"]]
            if "baseColorTexture" in mat.get("pbrMetallicRoughness",{}) or "emissiveTexture" in mat:
                assert "TEXCOORD_0" in p["attributes"]
                textured.add(mi)
    assert 25000<tris<160000 and 10000<verts<250000 and len(textured)==5
    assert sorted(x["name"] for x in doc["animations"])==["HeroIdle","HeroWalk"]
    motion={}
    for animation in doc["animations"]:
        moved=set();duration=0.
        for ch in animation["channels"]:
            samp=animation["samplers"][ch["sampler"]];v=values(doc,blob,samp["output"])
            duration=max(duration,max(t[0] for t in values(doc,blob,samp["input"])))
            if max(max(c)-min(c) for c in zip(*v))>1e-5:moved.add(nodes[ch["target"]["node"]].get("name",""))
        assert len(moved)>=25 and {"head","wrist.L","cape_upper","cape_mid","cape_lower","cape_side_lower.L","cape_side_lower.R","finger2-2.L"}<=moved and duration>=.65
        motion[animation["name"]]={"varying_joints":len(moved),"seconds":round(duration,4)}
    print(json.dumps({"sha256":digest,"bytes":len(raw),"triangles":tris,"render_vertices":verts,"skinned_meshes":len(skinned_meshes),"textured_meshes":len(textured),"joints":67,"motion":motion},sort_keys=True))
    return digest
if __name__=="__main__":
    verify(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else None)
