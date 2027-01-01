#!/usr/bin/env python3
"""Check the exact source meshes used by every unskinned castle stage.

The swept runner dimensions come from the full weighted imported-character
motion test. Low paving is intentional support, not obstruction. These
assertions are conservative triangle/AABB checks above the support surface.
"""
from math import isfinite
import private_castle_art as castle
import reference_village_art as art

art.BUILDING_MESH_90 = True
AXES = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
RADIAL = .93665
HALF_WIDTH = .77

def sub(a, b): return tuple(x-y for x,y in zip(a,b))
def dot(a, b): return sum(x*y for x,y in zip(a,b))
def cross(a, b): return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])

def triangle_intersects_box(tri, lo, hi):
    if any(max(v[j] for v in tri)<lo[j] or min(v[j] for v in tri)>hi[j] for j in range(3)):
        return False
    center = tuple((x+y)*.5 for x,y in zip(lo,hi))
    half = tuple((y-x)*.5 for x,y in zip(lo,hi))
    v = [sub(p, center) for p in tri]
    edge = [sub(v[(i+1)%3],v[i]) for i in range(3)]
    for axis in [cross(edge[0],edge[1])] + [cross(e,a) for e in edge for a in AXES]:
        if dot(axis,axis)<1e-16:continue
        r = dot(tuple(abs(a) for a in axis), half)
        p = [dot(x,axis) for x in v]
        if min(p)>r+1e-9 or max(p)<-r-1e-9:return False
    return True

def certify(label, rows, scale, offset, interior):
    low = (-HALF_WIDTH,.16,interior-RADIAL)
    high = (HALF_WIDTH,1.90,5.40+RADIAL)
    count = 0
    for material, vertices, indices, colors in rows:
        length = len(indices)
        points = [tuple(v[i]*scale[i]+offset[i] for i in range(3)) for v in vertices]
        assert all(isfinite(value) for p in points for value in p)
        for n in range(0,length,3):
            count += 1
            t = [points[indices[n+j]] for j in range(3)]
            assert not triangle_intersects_box(t,low,high),(label, material, n//3, t)
    print(f"PASS {label}: {count} exact source triangles, standing gate sweep clear")

certify("starter gate",castle.castle_walls(),(1.11,1,1),(0,0,0),2.25)
certify("mounted gate",castle.castle_walls(True),(1.11,1,1),(0,0,0),2.55)
certify("starter home inner gate",art.residence(1),(-.90,.90,-.90),(0,.08,-.35),2.25)
for tier in (1,2,5):
    certify(f"keep stage {tier}",castle.private_keep(tier),(.62,.62,.62),(-.5,.08,-.35),2.55)
