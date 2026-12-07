#!/usr/bin/env python3
"""Structural audit for the shared city scene geometry; no Android test/build dependency."""
import json, math
from pathlib import Path
P=Path(__file__).resolve().parents[1]/'app/src/main/assets/scene/city_layout.json'; d=json.load(open(P))
assert d['world']['width']==900 and d['world']['height']==1600
assert d['world']['camera']['projection']=='ORTHOGRAPHIC'
assert abs(d['world']['camera']['elevation_from_ground_degrees']-30)<1e-6
assert abs(d['world']['camera']['azimuth_from_north_degrees']-45)<1e-6
assert len(d['buildings'])==7
roads={r['id']:r for r in d['roads']}
assert all(w['road'] in roads for w in d['navigation']['walkable_paths'])

def seg_dist(p,a,b):
    dx=b[0]-a[0];dy=b[1]-a[1];den=dx*dx+dy*dy
    t=0 if den==0 else max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den))
    return math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)

def polygons_overlap(a,b):
    for poly in (a,b):
        for i,p in enumerate(poly):
            q=poly[(i+1)%len(poly)];axis=(-(q[1]-p[1]),q[0]-p[0])
            aa=[v[0]*axis[0]+v[1]*axis[1] for v in a];bb=[v[0]*axis[0]+v[1]*axis[1] for v in b]
            if max(aa)<=min(bb)+1e-4 or max(bb)<=min(aa)+1e-4:return False
    return True
errors=[]
for b in d['buildings']:
    x,y,w,h=b['hit_area']; sx,sy,sw,sh=b['sprite_bounds']
    assert w>0 and h>0 and sw>0 and sh>0
    if not (sx-1e-3 <= b['ground_anchor'][0] <= sx+sw+1e-3 and abs((sy+sh)-b['ground_anchor'][1])<1e-3):errors.append('sprite/anchor mismatch '+b['id'])
    ep=b['entrance']['position']; nearest=min((seg_dist(ep,*seg),r['id']) for r in d['roads'] for seg in zip(r['points'],r['points'][1:]))
    if nearest[0]>5:errors.append(f"entrance disconnected {b['id']}: {nearest}")
for i,a in enumerate(d['buildings']):
    for b in d['buildings'][i+1:]:
        if polygons_overlap(a['ground_footprint'],b['ground_footprint']):errors.append('plot overlap '+a['id']+' / '+b['id'])
        ax,ay,aw,ah=a['hit_area'];bx,by,bw,bh=b['hit_area']
        if ax<bx+bw and bx<ax+aw and ay<by+bh and by<ay+ah:errors.append('hit overlap '+a['id']+' / '+b['id'])
if errors:raise SystemExit('\n'.join(errors))
print('Geometry manifest valid: 7 plots, unique interaction rectangles, connected entrances, 30/45 camera, all navigation paths resolve.')
