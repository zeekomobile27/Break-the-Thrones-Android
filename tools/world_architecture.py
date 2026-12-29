"""Refined vernacular details fitted INSIDE the authored village envelope.
Geometry changes are visual only: no collisions, opening positions or server layout edits.
"""
import math, random
from collections import defaultdict
from world_realism import Mesh, add, sub, mul, unit, cross, fbm


def wood_uv(rows, indices):
    """Map the photographic grain in metres, aligned to each timber's long axis.
    Previously the authored wood UVs stretched a tiny grain sample down entire beams.
    Weld by position solely for the UV-component classification, not geometry.
    """
    n=len(rows);parent=list(range(n));same={}
    def root(x):
        while parent[x]!=x:
            parent[x]=parent[parent[x]]; x=parent[x]
        return x
    def merge(a,b): parent[root(a)]=root(b)
    for i,v in enumerate(rows):
        key=tuple(round(x,4) for x in v[:3])
        if key in same:merge(i,same[key])
        else:same[key]=i
    for a,b,c in zip(indices[::3],indices[1::3],indices[2::3]): merge(a,b);merge(b,c)
    parts=defaultdict(list)
    for i in range(n):parts[root(i)].append(i)
    out=list(rows)
    for _,members in parts.items():
        mn=[min(rows[i][k] for i in members) for k in range(3)]
        mx=[max(rows[i][k] for i in members) for k in range(3)]
        span=[mx[k]-mn[k] for k in range(3)];long=max(range(3),key=lambda k:span[k])
        # Deterministic grain origin per plank; texture spans approx 0.72m wide and 1.2m long.
        origin=abs(math.sin(mn[0]*17.43+mn[1]*11.91+mn[2]*23.3))
        for i in members:
            v=rows[i]; q=v[:3];norm=v[3:6];face=max(range(3),key=lambda k:abs(norm[k]))
            axis=long if face!=long else max((k for k in range(3) if k!=face),key=lambda k:span[k])
            cross_axis=next(k for k in range(3) if k!=face and k!=axis)
            out[i]=(*v[:6],origin+(q[cross_axis]-mn[cross_axis])/.72,origin+(q[axis]-mn[axis])/1.2)
    return out


def rough_timber(mesh, start, end, radius, seed, color, rings=15,sides=11):
    """Slightly bowed, irregular adzed palm/acacia rafters with true round section.
    Longitudinal grain coordinates are physical, independent of length.
    """
    rng=random.Random(seed);d=sub(end,start);length=math.sqrt(sum(x*x for x in d));axis=unit(d)
    ref=(0,1,0) if abs(axis[1])<.93 else (1,0,0);u=unit(cross(axis,ref));v=cross(axis,u)
    base=len(mesh.v);phase=rng.random()*math.tau
    for j in range(rings+1):
        t=j/rings;p=add(add(start,mul(d,t)),mul(v,.018*math.sin(math.pi*t)*math.sin(phase)))
        for k in range(sides+1):
            a=math.tau*k/sides;normal=add(mul(u,math.cos(a)),mul(v,math.sin(a)))
            irregular=1+.06*math.sin(3*a+phase)+.045*math.sin(j*.8+4*a)
            rr=radius*(1-.12*t)*irregular;pnt=add(p,mul(normal,rr))
            mesh.v.append((*pnt,*normal,a*radius/.72,t*length/1.2))
            sh=.91+.07*math.sin(a*2+phase)+rng.uniform(-.025,.025)
            mesh.c.append((*[x*sh for x in color[:3]],1.))
    for j in range(rings):
        for k in range(sides):
            a=base+j*(sides+1)+k;b=a+1;c=a+sides+1;d=c+1
            mesh.i.extend((a,b,c,b,d,c))
    # Closed end grain only, because poles may be visible above plaster outside.
    for j,norm in [(0,mul(axis,-1)),(rings,axis)]:
        pts=[mesh.v[base+j*(sides+1)+k][:3] for k in range(sides)]
        for k in range(1,sides-1):
            mesh.triangle((pts[0],pts[k+1],pts[k]) if j==0 else (pts[0],pts[k],pts[k+1]),((.5,.5),(0,0),(1,1)),color)


def historical_ceiling():
    """Six properly separated rafters instead of eleven repeated logs; closely fitted reed laths
    under the actual 2.93m ceiling. No change to the 2.93m roof collision, door or headroom.
    """
    wood=Mesh();reeds=Mesh();rng=random.Random(803)
    for i,x in enumerate((-2.38,-1.48,-.52,.43,1.39,2.29)):
        rough_timber(wood,(x,2.846,-2.52),(x+rng.uniform(-.055,.055),2.846+rng.uniform(-.014,.014),2.51),.060+rng.uniform(-.006,.005),802+i,(.88,.80,.69,1))
    # Reed mats over rafters in vernacular roof construction. Small rods soften stone-only roof silhouette.
    for j in range(39):
        z=-2.43+j*.128+rng.uniform(-.018,.018)
        rough_timber(reeds,(-2.74,2.921,z),(2.74,2.921,z+rng.uniform(-.016,.016)),.018,1300+j,(.94,.87,.74,1),rings=3,sides=6)
    return [('LOTV_Aged_Acacia',wood.v,wood.i,wood.c),('LOTV_Ceiling_Reed',reeds.v,reeds.i,reeds.c)]


def historical_wall_details():
    """Restrained relief of actual sandstone foundations and smaller dressed window frames.
    Detail is kept against wall faces, within original solid wall envelope (<=4cm proud).
    All building openings and the door's dynamic hinge remain untouched.
    """
    stone=Mesh();trim=Mesh();rng=random.Random(1223)
    # Irregular hand-chipped exposed lower masonry on the side walls and outside rear wall.
    for side in (-1,1):
        for row in range(2):
            p=-2.37+(.14 if row else 0)
            while p<2.38:
                w=rng.uniform(.27,.49);w=min(w,2.53-p)
                if w<.09:break
                y=.44+row*.17+rng.uniform(-.009,.009)
                color=(rng.uniform(.82,.98),rng.uniform(.78,.95),rng.uniform(.72,.89),1)
                stone.box((side*3.004,y,p+w*.5),(.052,.146,w-.018),color,rng.randrange(100000))
                p+=w
    # Sill/jamb trim around existing side window opening. Solid masonry, no fake window or occlusion.
    for side in (-1,1):
        x=side*3.015
        for z in (-.78,.78):
            for j in range(5):
                trim.box((x,1.36+j*.183,z),(.055,.169,.16),(.93,.87,.77,1),420+j+side*40)
        trim.box((x,1.255,0),(.075,.13,1.72),(.92,.87,.76,1),430+side)
        trim.box((x,2.31,0),(.075,.15,1.72),(.88,.83,.72,1),730+side)
    return [('LOTV_Foundation_Stone',stone.v,stone.i,stone.c),('LOTV_Limestone',trim.v,trim.i,trim.c)]
