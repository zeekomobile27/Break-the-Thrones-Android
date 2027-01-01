"""Bake stable, short-range soft ambient occlusion into existing architecture
vertex colors. Run once at asset generation with the already pinned Blender:
  blender --background --factory-startup --python-exit-code 1 --python tools/bake_overcast_ao.py

No geometry, texture coordinates, triangle count, resource path or gameplay
state changes. No textures / draw calls / shader passes are added. Sky
ambient remains permanent; this restores contact and cavity depth otherwise
lost when expensive real-time directional shadow cascades are removed.
"""
import json
import math
import struct
import time
from pathlib import Path

from mathutils import Vector
from mathutils.bvhtree import BVHTree

WORLD=Path(__file__).resolve().parents[1]/"godot/art/world"
MODELS=(
    "referenceestatecourt", "referenceestatekeep1", "referenceestatekeep2", "referenceestatekeep5",
    "referenceprivatekeep1", "referenceprivatekeep2", "referenceprivatekeep5",
    "referencehome1", "referencecastlewalls", "referencemountedcastlewalls",
    "referencepalace", "referencestall",
)
MARK="LOTV_overcast_ao_v1"
SAMPLES=18
# Cosine-weighted hemisphere, evenly distributed instead of stochastic
# low-sample noise. Same ray order for every adjacent vertex.
RAYS=[]
for i in range(SAMPLES):
    radius=math.sqrt((i+.5)/SAMPLES)
    theta=i*math.pi*(3.-math.sqrt(5.))
    RAYS.append((radius*math.cos(theta),radius*math.sin(theta),math.sqrt(1-radius*radius)))

def read_glb(path):
    raw=path.read_bytes()
    magic,version,total=struct.unpack_from("<4sII",raw)
    assert magic==b"glTF" and version==2 and total==len(raw),path
    n,typ=struct.unpack_from("<I4s",raw,12)
    assert typ==b"JSON"
    doc=json.loads(raw[20:20+n])
    binary_size,binary_type=struct.unpack_from("<I4s",raw,20+n)
    assert binary_type==b"BIN\x00" and 28+n+binary_size==len(raw)
    return doc,bytearray(raw[28+n:])

def accessor(doc,buf,index):
    a=doc["accessors"][index]; v=doc["bufferViews"][a["bufferView"]]
    assert v["buffer"]==0 and "sparse" not in a
    count={"SCALAR":1,"VEC3":3,"VEC4":4}[a["type"]]
    code={5121:"B",5123:"H",5125:"I",5126:"f"}[a["componentType"]]
    fmt="<"+str(count)+code; size=struct.calcsize(fmt)
    start=v.get("byteOffset",0)+a.get("byteOffset",0)
    step=v.get("byteStride",size)
    assert start+(a["count"]-1)*step+size<=len(buf)
    return [struct.unpack_from(fmt,buf,start+i*step) for i in range(a["count"])],start,step

def shade(no,point,bvh):
    normal=Vector(no).normalized()
    if normal.length_squared<.9:return 1.
    t=normal.cross(Vector((0,1,0)) if abs(normal.y)<.93 else Vector((1,0,0))).normalized()
    b=normal.cross(t)
    p=Vector(point)+normal*.027
    occlusion=0.
    # Keep shadow radius moderate, independent of camera. Distant wall
    # faces remain light; short interior contact and grooves darken softly.
    radius=1.10
    for x,y,z in RAYS:
        d=(t*x+b*y+normal*z).normalized()
        loc,norm,face,dist=bvh.ray_cast(p,d,radius)
        if face is not None and dist>=.009:
            occlusion+=(1.-min(1.,dist/radius))**1.2
    return 1.-.39*(occlusion/SAMPLES)

def bake(path):
    start=time.monotonic()
    doc,buf=read_glb(path)
    extras=doc.setdefault("extras",{})
    if extras.get(MARK):
        print("AO already present:",path.name)
        return
    # These original converted assets are single identity-transform
    # mesh modules, so true geometry shares a common authoring space.
    assert len(doc["nodes"])==1 and doc["nodes"][0]["mesh"]==0 and len(doc["meshes"])==1,path
    assert all(k not in doc["nodes"][0] for k in ("matrix","translation","rotation","scale")),path
    prims=doc["meshes"][0]["primitives"]
    verts=[];faces=[];rows=[]
    for prim in prims:
        attr=prim["attributes"]
        pos,_,_=accessor(doc,buf,attr["POSITION"]);norm,_,_=accessor(doc,buf,attr["NORMAL"])
        ind,_,_=accessor(doc,buf,prim["indices"]); ind=[i[0] for i in ind]
        assert len(pos)==len(norm) and len(ind)%3==0
        name=doc["materials"][prim["material"]]["name"]
        # Never treat exposed water, light or non-opaque cloth as a solid
        # ambient blocker or darken authored emissive surfaces.
        skip=any(term in name.lower() for term in ("water","ember","flame","candle","glass"))
        base=len(verts)
        if not skip:
            verts.extend(pos)
            faces.extend((base+ind[i],base+ind[i+1],base+ind[i+2]) for i in range(0,len(ind),3))
        if not skip and "COLOR_0" in attr:
            col,off,stride=accessor(doc,buf,attr["COLOR_0"])
            a=doc["accessors"][attr["COLOR_0"]]
            assert a["componentType"]==5121 and a["type"]=="VEC4" and a.get("normalized"),path
            assert len(col)==len(pos)
            rows.append((pos,norm,col,off,stride))
    assert verts and faces and rows,path
    bvh=BVHTree.FromPolygons(verts,faces,all_triangles=True,epsilon=.00001)
    cache={};changed=0;max_darkness=0.;total_colors=0;sum_factor=0.
    for pos,normal,col,off,stride in rows:
        for i,(v,n,c) in enumerate(zip(pos,normal,col)):
            # Cache duplicate positions+normals across mesh primitives.
            key=tuple(round(x,5) for x in v+n)
            factor=cache.get(key)
            if factor is None:
                factor=shade(n,v,bvh);cache[key]=factor
            total_colors+=1;max_darkness=max(max_darkness,1.-factor);sum_factor+=factor
            if factor>.998:continue
            rgb=tuple(min(255,max(0,round(v*factor))) for v in c[:3])
            if rgb!=c[:3]:
                # Alpha preserved byte-for-byte, only RGB replaced.
                struct.pack_into("<3B",buf,off+i*stride,*rgb);changed+=1
    assert total_colors and changed>0 and max_darkness<.40,path
    extras[MARK]={"samples":SAMPLES,"radius_metres":1.1,"changed_vertices":changed,"color_vertices":total_colors}
    meta=json.dumps(doc,separators=(",",":")).encode();meta+=b" "*(-len(meta)%4)
    output=struct.pack("<4sII",b"glTF",2,28+len(meta)+len(buf))+struct.pack("<I4s",len(meta),b"JSON")+meta+struct.pack("<I4s",len(buf),b"BIN\x00")+buf
    path.write_bytes(output)
    print("AO",path.name,"tris",len(faces),"colors",total_colors,"changed",changed,
          "unique",len(cache),"mean multiplier",round(sum_factor/total_colors,4),
          "max occlusion",round(max_darkness,4),"seconds",round(time.monotonic()-start,2),flush=True)

def main():
    for name in MODELS:bake(WORLD/(name+".glb"))
    print("PASS permanent-overcast architecture contact-occlusion bake",flush=True)
if __name__=="__main__":main()
