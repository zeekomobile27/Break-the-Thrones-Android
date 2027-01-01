"""Original private estate construction kit. All surfaces reuse the valley's
existing shared CC0 PBR textures. Keep tiers are genuine architectural stages,
not a scale/tint of the public royal palace. Rendered geometry is illustrative
only; unlocks and resource balances stay in the authoritative client receipt.
"""
from math import sin, cos, pi, tau
from reference_village_art import Art, STONE, MORTAR, LIME, WOOD, ROOF, GROUND, CLOTH, MARBLE, GOLD, CANVAS, GRASS, MOUNTAIN
from royal_palace_art import Palace
from world_props import ellipsoid, pipe

def battlements(a,x,z,length,y,axis=0,size=.35):
    n=max(2,int(length/(size*1.9)))
    for i in range(n):
        u=-length/2+(i+.5)*length/n
        p=(x+u,y,z) if not axis else (x,y,z+u)
        a.box(STONE,p,(size,.40,.42) if not axis else (.42,.40,size),(.91,.88,.81,1))

def wall(a,x,z,length,height,axis=0,sign=1):
    # Render individual stone courses on both sides of the court boundary.
    # Scanned masonry is the structural wall; projecting courses at the
    # base and cap keep silhouette depth without shipping thousands of boxes twice.
    a.box(STONE,(x,height/2,z),(length,height,.46) if axis==0 else (.46,height,length))
    for y in (.15,height-.21):
        a.box(MORTAR,(x,y,z),(length,.25,.54) if axis==0 else (.54,.25,length))
    p=(x,height+.08,z)
    a.box(LIME,p,(length,.16,.57) if axis==0 else (.57,.16,length),(.92,.89,.82,1))
    battlements(a,x,z,length,height+.33,axis)

def tower(a,x,z,w,h):
    a.box(MORTAR,(x,h/2,z),(w,h,w),(.74,.72,.66,1))
    for s in (-1,1):
        a.box(STONE,(x,h/2,z+s*w/2),(w,h,.24))
        a.box(STONE,(x+s*w/2,h/2,z),(.24,h,w))
        a.box(LIME,(x,h+.10,z+s*w/2),(w+.18,.20,.26))
        a.box(LIME,(x+s*w/2,h+.10,z),(.26,.20,w+.18))
        battlements(a,x,z+s*w/2,w,h+.39,size=.32)
        battlements(a,x+s*w/2,z,w,h+.39,axis=1,size=.32)
    for s in (-1,1):
        a.box(WOOD,(x,h*.63,z+s*(w/2+.14)),(.13,.66,.04),(.43,.35,.24,1))
        a.box(WOOD,(x+s*(w/2+.14),h*.63,z),(.04,.66,.13),(.43,.35,.24,1))
    a.box(ROOF,(x,h+.04,z),(w+.18,.20,w+.18))

def gate(a,z,span,height):
    for x in (-span/2-.46,span/2+.46):
        tower(a,x,z,.90,height+.72)
    a.archway(0,z,.03,span,height*.55,height*.29,.54,closed=False)
    a.box(STONE,(0,height+.13,z),(span+.36,.28,.69))
    battlements(a,0,z,span+.28,height+.44)
    # Gate's open leaves sit along the sides, not as a wall blocking the viewer.
    for s in (-1,1):
        a.box(WOOD,(s*(span*.5-.11),height*.35,z-.62),(.12,height*.70,1.27))
        for y in (.28,height*.40,height*.63):
            a.box(WOOD,(s*(span*.5-.19),y,z-.62),(.10,.10,1.29),(.49,.40,.29,1))

def castle_walls(mounted_gate=False):
    """Fixed rectangular map enclosure, reworked ornate ashlar gatehouse,
    four square corner towers and compact front path. Same plot coordinate
    and authoritative wall footprint; gate faces +Z, open through to court."""
    a=Palace(242301)
    hx,hz=4.60,4.10;wall_h=1.52
    # Side & rear curtain walls. Leave one exact open central frontage.
    for sign in (-1,1):outer_wall_section(a,sign*hx,0,hz*2,wall_h,axis=1)
    outer_wall_section(a,0,-hz,hx*2,wall_h)
    gate_w=2.62;gate_depth=.72;gate_z=hz+.11;gate_h=2.22
    for side in (-1,1):
        span=hx-gate_w*.5
        outer_wall_section(a,side*(gate_w*.5+span*.5),hz,span,wall_h)
    def gatehouse(builder,height,jamb,rise):
        # Central square gatehouse, flanking jamb/columns and projecting parapet.
        gate_open=1.45;half=gate_open*.5+.24
        for side in (-1,1):
            x=side*(half+(gate_w*.5-half)*.50)
            ww=gate_w*.5-half+.11
            outer_masonry(builder,x,gate_z,ww,height,0,0,1,.61,.48)
            outer_masonry(builder,x,gate_z,ww,height,0,0,-1,.61,.48)
        outer_arch_frame(builder,0,gate_z+gate_depth*.50,0,gate_open,jamb,rise,height,ring=.24,open_gate=True)
        # Rear arch ring and roof cover enclose the visible open tunnel.
        pointed_portal(builder,0,gate_z-.37,0,gate_open,jamb,rise,.26,False,spandrel_top=height)
        builder.box(ROOF,(0,height+.055,gate_z),(gate_w+.31,.15,gate_depth+.66),_OUTER_PALE)
        outer_parapet(builder,0,gate_z,gate_w+.20,gate_depth+.54,height+.09,height=.30,merlon=.36)
    # Keep non-gate geometry/colours exactly identical. Replay the original
    # gate RNG draws on a scratch builder and restore its post-gate state.
    # A real standing runner (max 1.80m) cannot pass the old 1.64m arch.
    # The starter castle keeps its distinct modest gatehouse but gains a
    # 2.47m true opening, the same width, depth and footprint.
    original_gate=Palace(1)
    original_gate.rng.setstate(a.rng.getstate())
    gatehouse(original_gate,2.22,1.12,.52)
    if mounted_gate:
        gatehouse(a,3.57,2.55,.50)
    else:
        gatehouse(a,2.83,2.02,.45)
    a.rng.setstate(original_gate.rng.getstate())
    # Sandstone square corner towers rise above continuous crenels. Each has
    # lighter scroll course, small inset arched slit and dark basal stones.
    for x in (-hx,hx):
        for z in (-hz,hz):outer_square_tower(a,x,z,1.05,1.97)
    a.box(GROUND,(0,.025,0),(9.18,.07,7.85),(.84,.77,.63,1))
    # Fitted paving through the gate with two stone bordered planter beds in
    # front of the enclosure; actual foliage added as instanced scene meshes.
    paving(a,0,2.49,1.96,3.19)
    paving(a,0,hz+.51,1.72,.70)
    for side in (-1,1):
        x=side*3.0;bed_z=5.03
        a.box(GROUND,(x,.045,bed_z),(2.79,.07,.48),(.68,.59,.43,1))
        for s in (-1,1):
            a.box(STONE,(x+s*1.45,.125,bed_z),(.14,.20,.64),_OUTER_SAND)
            a.box(STONE,(x,.125,bed_z+s*.31),(2.85,.20,.14),_OUTER_SAND)
        # Small shaded alcoves along inside rear side wall, with actual
        # wooden posts and overlapping roof planks, under the merlons.
        sx=side*3.95;sz=-1.85
        for off in (-.48,.48):a.beam((sx-side*.43,0,sz+off),(sx-side*.43,.89,sz+off),.055)
        for j in range(6):
            a.box(WOOD,(sx,.91,sz-.53+(j+.5)*1.06/6),(1.14,.065,.15),(.83,.70,.52,1))
    return a.finish()


def castle_keep(level):
    a=Palace(630070+level)
    # Tier 1 is a low square fortified hall; later tiers add wings, tower
    # levels, parapets, arcades, and restrained metalwork independent of palace.
    w=3.10+level*.42
    d=2.80+level*.27
    h=2.05+level*.53
    a.box(ROOF,(0,.12,0),(w+.34,.24,d+.4))
    a.wall(0,-d/2,w,h,.24,sign=-1,th=.34)
    for s in (-1,1):
        a.wall(s*w/2,0,d,h,.24,axis=1,sign=s,th=.32)
        # Divided facade allows the main door to sit in an opening.
        a.wall(s*(w+.98)/4,d/2,(w-.98)/2,h,.24,sign=1,th=.32)
        a.archway(s*w*.31,d/2+.19,1.22,.48,.72,.30,.18,closed=True)
    a.wall(0,d/2,1.02,max(.22,h-1.62),1.86,sign=1,th=.32)
    a.archway(0,d/2+.21,.24,.94,1.15,.48,.23,closed=True)
    a.box(ROOF,(0,h+.30,0),(w+.21,.26,d+.21))
    for s in (-1,1):
        battlements(a,0,s*d/2,w,h+.59)
        battlements(a,s*w/2,0,d,h+.59,1)
    for i in range(3):
        a.box(ROOF,(0,.06+i*.06,d/2+.54-i*.15),(1.52,.12+i*.12,.36))
    if level>=2:
        for s in (-1,1):
            tower(a,s*(w/2-.20),-d/2+.22,.92,h+.42+level*.12)
    if level>=3:
        # Recessed second storey on the roof terrace.
        a.room(0,-.25,w*.66,d*.60,1.46,y=h+.45,door=False,fancy=True)
        a.archway(0,d*.30+.03,h+.95,.72,.48,.31,.20,closed=True)
    if level>=4:
        for s in (-1,1):
            a.column(s*1.05,d/2+.71,.22,2.21,.11)
        a.box(MARBLE,(0,2.49,d/2+.42),(2.75,.19,.86))
        a.box(GOLD,(0,2.61,d/2+.43),(2.82,.055,.89))
    if level>=5:
        for s in (-1,1):
            a.archway(s*w*.31,d/2+.19,2.58,.58,.76,.32,.18,closed=True)
            a.box(GOLD,(s*.93,.95,d/2+.40),(.17,.22,.06))
        # A patterned stone parapet, not a second golden royal dome.
        for x in (-1,0,1):
            a.ornament(x,h+.29,d/2+.21,.11)
    return a.finish()

def paving(a,x,z,w,d):
    # Large irregular fitted sandstone paving blocks are historic and efficient.
    rows=max(1,round(d/.93)); cols=max(1,round(w/1.12))
    for j in range(rows):
        for i in range(cols):
            sx,sz=w/cols,d/rows
            shade=a.rng.uniform(.83,.97)
            a.box(ROOF,(x-w/2+(i+.5)*sx,.055,z-d/2+(j+.5)*sz),(sx-.018,.095,sz-.018),(shade,shade*.98,shade*.92,1))

def mine(a,x,z):
    # Genuine rough rock portal with a recessed, dark entrance (informational).
    for k in range(13):
        angle=k*tau/13
        r=2.35+.35*a.rng.random()
        xx=x+r*cos(angle); zz=z+r*sin(angle)*.7
        if zz>z+.65 and abs(xx-x)<1.45:continue
        h=a.rng.uniform(1.15,2.13)
        ellipsoid(a.m(STONE),(xx,h*.44,zz),.90,h*.60,.85,(.70,.66,.57,1),a.rng.randrange(1<<30),angle)
    ellipsoid(a.m(STONE),(x,1.87,z-.48),1.68,.89,1.53,(.70,.66,.58,1),a.rng.randrange(1<<30))
    a.box(WOOD,(x,.93,z-.2),(1.68,1.86,.12),(.21,.19,.17,1))
    for xx in (x-.98,x+.98):
        a.beam((xx,0,z+.72),(xx,1.87,z+.72),.16)
        a.beam((xx,1.87,z+.72),(xx,1.87,z-.38),.14)
    a.beam((x-1.15,1.91,z+.72),(x+1.15,1.91,z+.72),.18)
    for dx in (-.44,.44):
        a.box(WOOD,(x+dx,.09,z+2),(.10,.13,2.9))
    for i in range(6):
        a.box(WOOD,(x,.055,z+.75+i*.48),(1.18,.10,.16),(.56,.46,.34,1))
    for i in range(4):
        a.box(STONE,(x+1.6+.33*i,.22,z+1.8+.23*i),(.49,.43,.64),(.78,.70,.55,1))
    for i in range(3):
        a.box(GOLD,(x+1.66+i*.45,.39,z+1.79+i*.28),(.09,.10,.10))

def exterior_track(a,points,width,stone=False):
    """Continuous winding ground ribbon with irregular stone shoulders.
    Its actual geometry follows the local estate roads, no image backdrop."""
    from math import hypot
    for j in range(len(points)-1):
        x,z=points[j];xx,zz=points[j+1]
        dx,dz=xx-x,zz-z
        length=max(.001,hypot(dx,dz))
        side=(-dz/length,dx/length)
        w=width*.5*(.94+.05*sin(j*1.6))
        next_w=width*.5*(.94+.05*sin((j+1)*1.6))
        l=(x+side[0]*w,.045,z+side[1]*w)
        r=(x-side[0]*w,.045,z-side[1]*w)
        nl=(xx+side[0]*next_w,.045,zz+side[1]*next_w)
        nr=(xx-side[0]*next_w,.045,zz-side[1]*next_w)
        material=ROOF if stone else GROUND
        a.m(material).quad(l,nl,nr,r,(.92,.85,.72,1.0))
        for s in (-1,1):
            for f in (.2,.7):
                if not stone and a.rng.random()<.68:continue
                cx=x+dx*f+side[0]*w*s;cz=z+dz*f+side[1]*w*s
                size=a.rng.uniform(.18,.36)
                ellipsoid(a.m(STONE),(cx,.07,cz),size,.11,size*.68,(.85,.80,.72,1),a.rng.randrange(1<<30),a.rng.random()*pi)

def orchard_terrace(a,x,z,w,d,height=.34):
    """Raised agricultural terrace bounded by irregular historic dry stone."""
    a.box(GROUND,(x,height*.48,z),(w,height*.96,d),(.71,.60,.38,1))
    a.box(GRASS,(x,height+.02,z),(w-.28,.08,d-.28),(.77,.91,.67,1))
    for side in (-1,1):
        a.box(STONE,(x+side*w*.5,height*.45,z),(.27,height*.9,d+.26),(.89,.83,.74,1))
        a.box(STONE,(x,height*.45,z+side*d*.5),(w,height*.9,.27),(.84,.78,.68,1))
        for i in range(6):
            zz=z-d*.5+(i+.5)*d/6
            a.box(MORTAR,(x+side*w*.5,height+.025,zz),(.32,.13,d/6-.037),(.87,.80,.68,1))
        for i in range(5):
            xx=x-w*.5+(i+.5)*w/5
            a.box(MORTAR,(xx,height+.025,z+side*d*.5),(w/5-.035,.13,.32),(.86,.79,.67,1))

def exterior_estate(a):
    # The gate approaches a proper public road, then branches into small
    # stone neighborhoods. Blank river corridor is now a planted orchard.
    paving(a,0,19.0,5.0,7.85)
    exterior_track(a,[(0,22.7),(0.15,25.5),(.5,28.4),(.1,31.5),(-.5,34.8),(-.15,38.0),(1,41.5),(1.9,45),(3.0,49.0),(4.5,53.5)],4.1)
    for sign in (-1,1):
        exterior_track(a,[(0,21.7),(sign*4.0,21.7),(sign*10.0,20.4),(sign*15.5,18.3),(sign*17.8,15.4),(sign*17.8,10.5),(sign*17.2,4.5),(sign*16.9,-1.8),(sign*17.2,-8.5),(sign*17.6,-15.0),(sign*19.0,-22.0)],2.25,True)
        exterior_track(a,[(0,32.0),(sign*4.8,31.6),(sign*11.8,30.7),(sign*18.0,31.2),(sign*24.5,33.5),(sign*30,34.4)],2.0)
    # Western grove replaces the deleted river, and a smaller established
    # garden lies beyond the east hamlet. No economy or fake ownership.
    for x,z,w,d,h in [(-20.7,-10.5,6.0,7.0,.35),(-20.7,-1.6,6.0,7.0,.49),(-20.7,7.4,6.0,7.0,.37),(-20.7,16.0,6.0,6.3,.30),(20.9,-21.0,6.4,7.0,.43),(21.0,20.4,6.6,5.5,.27),(-11.2,38.6,7.0,6.2,.32),(12.2,38.0,7.3,6.7,.37)]:
        orchard_terrace(a,x,z,w,d,h)
    # Low weathered outcrops at the back edge deepen the horizon without
    # spawning a second castle, soldiers, or artificial decorative rivers.
    for x,z,s in [(-27,-24,1.0),(-24,-28,.7),(24,-29,.9),(28,-21,.72),(-30,18,.55),(29,24,.55)]:
        for k in range(7):
            angle=k*2.399
            rr=.5+1.7*a.rng.random()
            xx=x+rr*cos(angle)*s;zz=z+rr*sin(angle)*s
            hh=(.65+1.8*a.rng.random())*s
            ellipsoid(a.m(MOUNTAIN),(xx,hh*.38,zz),(.65+a.rng.random()*1.5)*s,hh,(.75+a.rng.random()*1.3)*s,(.84,.81,.76,1),a.rng.randrange(1<<30),angle)

def estate_gateway(a,z):
    for x in (-2.45,2.45):
        cylindrical_bastion(a,x,z,.84,2.62)
    pointed_portal(a,0,z+.21,.02,3.30,1.57,.80,.56,False)
    a.box(STONE,(0,2.83,z),(3.92,.25,.70),AGED)
    for i in range(5):
        a.box(STONE,(-1.54+i*.77,3.11,z),(.44,.35,.58),ASHLAR)

def round_plaza(a,x,z,radius,y=.092):
    # Radial worn stone sett pattern, geometric mortar joints and actual
    # irregular block top surfaces. The central basin is built separately.
    for row in range(4):
        rr=.88+row*(radius-.88)/4
        nr=.88+(row+1)*(radius-.88)/4
        n=max(12,round(tau*rr/.60))
        for j in range(n):
            q=tau*(j+.45*(row%2))/n;w=q+tau/n
            def p(a,r,yy):return(x+cos(a)*r,yy,z+sin(a)*r)
            sh=a.rng.uniform(.75,.94)
            a.m(ROOF).quad(p(q+.013,rr+.025,y),p(w-.013,rr+.025,y),p(w-.013,nr-.022,y),p(q+.013,nr-.022,y),(sh,sh*.95,sh*.86,1))
    for j in range(38):
        t=tau*j/38
        ellipsoid(a.m(STONE),(x+cos(t)*radius,y+.02,z+sin(t)*radius),.21,.052,.18,AGED,a.rng.randrange(1<<30),t)

def raised_planter(a,x,z,w,d,height=.43):
    # Historical stone-walled planted bed, individually dressed coping.
    a.box(GROUND,(x,height*.44,z),(w-.26,height*.88,d-.26),(.67,.55,.36,1))
    a.box(GRASS,(x,height+.013,z),(w-.34,.055,d-.34),(.85,.94,.75,1))
    for side in (-1,1):
        a.box(MORTAR,(x+side*w*.5,height*.42,z),(.30,height*.84,d+.32),AGED)
        a.box(MORTAR,(x,height*.42,z+side*d*.5),(w,height*.84,.30),AGED)
        for i in range(max(2,round(w/.65))):
            n=max(2,round(w/.65))
            xx=x-w*.5+(i+.5)*w/n
            a.box(STONE,(xx,height,z+side*d*.5),(w/n-.025,.16,.40),ASHLAR)
        for i in range(max(2,round(d/.65))):
            n=max(2,round(d/.65))
            zz=z-d*.5+(i+.5)*d/n
            a.box(STONE,(x+side*w*.5,height,zz),(.40,.16,d/n-.025),ASHLAR)

def court():
    a=Palace(231611)
    # One real terraced historical fortress courtyard. The front retaining
    # parapet is lower than the rear fortification so the fixed camera looks
    # across the actual architecture instead of into a wall.
    hx,hz=12.6,15.0
    a.box(GROUND,(0,.012,0),(25,.08,29.6),(.76,.70,.60,1))
    for side in (-1,1):
        wall(a,side*hx,0,2*hz,2.48,axis=1)
        wall(a,side*8.1,hz,8.55,1.20)
        cylindrical_bastion(a,side*hx,hz,.72,2.22)
        cylindrical_bastion(a,side*hx,-hz,1.04,3.68)
        for zz in [-11.3,-6.3,-1.3,3.7,8.7]:
            # Buttress courses weathered in exposed stone, no golden strips.
            a.box(STONE,(side*(hx-.31),1.05,zz),(.38,2.10,.74),AGED)
            a.box(MORTAR,(side*(hx-.34),2.15,zz),(.46,.16,.84),ASHLAR)
    wall(a,0,-hz,2*hx,2.73)
    estate_gateway(a,hz)
    # Connected hand-set plaza stones instead of the old glossy yellow grid.
    rough_paving(a,0,3.0,6.55,23.1)
    rough_paving(a,0,-3.75,20.4,3.70)
    rough_paving(a,-7.8,7.9,8.9,13.1)
    rough_paving(a,7.85,7.4,8.8,13.5)
    rough_paving(a,0,18.45,5.5,6.8)
    round_plaza(a,0,7.30,2.59)
    # Coarse low stone beds, deliberately clear of the walking route x=2.75
    # and the farm's optional extension x=-4.02.
    for x,z,w,d,hh in [(-10.6,-10.2,2.85,3.25,.29),(-7.55,-10.2,2.25,2.95,.31),(-10.6,-5.9,2.85,3.10,.27),(-7.55,-5.9,2.25,2.95,.34),(5.65,12.9,2.28,1.36,.32),(10.45,12.95,2.50,1.30,.38),(-10.25,14.0,2.35,.80,.25),(10.4,5.55,1.48,2.28,.31)]:
        raised_planter(a,x,z,w,d,hh)
    # Keep foundation and the side-bridge pavilion terrace belong to
    # the estate, not a fictitious upgrade; the building model itself
    # remains conditional on the authoritative receipt.
    a.box(STONE,(0,.14,-9.7),(10.5,.28,9.10),AGED)
    a.box(STONE,(5.5,.14,-6.65),(3.65,.28,3.15),AGED)
    # A rocky mine behind the east workshop, moved slightly away from
    # the arched raised bridge. Its portal stays in the mine hit region.
    mine(a,9.15,-9.75)
    # Farm stays genuinely gated by receipts. The exact previous soil/crop
    # grid and worker aisle are preserved under the weathered stone edges.
    for z in (3.2,7.2,11.2):
        a.box(GROUND,(-8.05,.10,z),(6.0,.16,2.92),(.59,.47,.31,1))
        for side in (-1,1):
            for j in range(5):
                zz=z-1.46+(j+.5)*2.92/5
                a.box(STONE,(-8.05+side*2.95,.18,zz),(.19,.31,2.92/5-.025),AGED)
            for j in range(10):
                xx=-11.07+(j+.5)*6.04/10
                a.box(STONE,(xx,.18,z+side*1.43),(6.04/10-.024,.31,.18),ASHLAR)
        for x in (-10.1,-8.05,-6.0):
            a.box(GROUND,(x,.20,z),(.65,.17,2.63),(.57,.45,.3,1))
    # Stone benches under the far planted beds, actual volumes.
    for x,z in [(-11.0,13.20),(10.9,12.0),(5.58,12.1)]:
        a.box(STONE,(x,.40,z),(1.28,.20,.46),AGED)
        for side in (-1,1):
            a.box(MORTAR,(x+side*.43,.20,z),(.22,.40,.45),AGED)
    exterior_estate(a)
    return a.finish()

INDIGO="LOTV_Woven_Indigo"
ASHLAR=(.94,.93,.88,1)
AGED=(.83,.82,.76,1)
DARK_CEDAR=(.63,.55,.43,1)

def rough_paving(a,x,z,w,d,y=.045):
    """Organic fitted irregular quarried slabs: staggered joints, chipped
    corners, slightly raised uneven tops. No tiled rectangular grid."""
    zz=z-d*.5
    row=0
    while zz<z+d*.5-.08:
        dz=min(a.rng.uniform(.42,.91),z+d*.5-zz)
        xx=x-w*.5
        while xx<x+w*.5-.08:
            dx=min(a.rng.uniform(.54,1.12)*(.60 if row%2 and xx==x-w*.5 else 1),x+w*.5-xx)
            lip=min(.08,dx*.15,dz*.18)
            corners=[(xx+lip,zz),(xx+dx-lip,zz),(xx+dx,zz+lip),(xx+dx,zz+dz-lip),(xx+dx-lip,zz+dz),(xx+lip,zz+dz),(xx,zz+dz-lip),(xx,zz+lip)]
            sh=a.rng.uniform(.69,.97)
            col=(sh*.98,sh*.94,sh*.85,1)
            ht=y+a.rng.uniform(.005,.035)
            inset=.021
            cx=xx+dx*.5;cz=zz+dz*.5
            pts=[(cx+(u-cx)*(1-inset/max(dx,.1)),ht,cz+(v-cz)*(1-inset/max(dz,.1))) for u,v in corners]
            mid=(cx,ht+.012,cz)
            mesh=a.m(ROOF)
            for i in range(len(pts)):
                q=pts[i];r=pts[(i+1)%len(pts)]
                mesh.triangle((mid,r,q),((.5,.5),(1,0),(0,1)),col)
                mesh.quad(q,r,(r[0],y-.032,r[2]),(q[0],y-.032,q[2]),(sh*.73,sh*.69,sh*.60,1))
            xx+=dx
        zz+=dz;row+=1

def blue_banner(a,x,z,y,w,h):
    """Original woven indigo standard: hanging folds on wooden beam."""
    a.beam((x-w*.63,y+h+.09,z-.10),(x+w*.63,y+h+.09,z-.10),.043)
    n=12
    for i in range(n):
        u=i/n;v=(i+1)/n
        x0=x-w*.5+u*w;x1=x-w*.5+v*w
        z0=z+.04*sin(u*tau*2.5);z1=z+.04*sin(v*tau*2.5)
        y0=y+abs(u-.5)*h*.12;y1=y+abs(v-.5)*h*.12
        a.m(INDIGO).quad((x0,y0,z0),(x1,y1,z1),(x1,y+h,z1),(x0,y+h,z0),(.81,.90,1,1))
    for s in (-1,1):
        a.box(WOOD,(x+s*w*.48,y+h*.50,z+.015),(.025,h*.94,.025),(.94,.83,.62,1))
    # Small, spare diamond embroidery as sculpted thread relief.
    for s in (-1,1):
        a.beam((x,y+h*.61,z+.08),(x+s*w*.18,y+h*.48,z+.08),.012)
        a.beam((x+s*w*.18,y+h*.48,z+.08),(x,y+h*.35,z+.08),.012)

def cylindrical_bastion(a,x,z,r,h,y=0):
    """Battered cylindrical watchtower in true circular rough ashlar.
    Individual wedge-shaped masonry courses and crenels are geometry."""
    rows=max(12,int(h/.35))
    rh=h/rows
    segments=max(16,int(tau*r/.35))
    # Slightly tapered structural core recessed behind projecting stones.
    a.lathe(MORTAR,x,z,y,[(0,r*1.12),(.28,r*1.08),(.52,r),(h*.82,r*.94),(h,r*.98),(h,0)],AGED,36)
    mesh=a.m(STONE)
    for j in range(rows):
        low=y+j*rh+.012;high=y+(j+1)*rh-.015
        rr=r*(1.035-.080*j/rows)
        for k in range(segments):
            start=tau*(k+.5*(j%2))/segments
            end=start+tau/segments
            gap=.013/r
            al=start+gap;ar=end-gap
            off=a.rng.uniform(-.021,.027)
            radi=rr+off
            color=a.rng.uniform(.79,.99)
            shade=(color,color*.96,color*.89,1)
            def p(theta,yy,rad):return (x+cos(theta)*rad,yy,z+sin(theta)*rad)
            # Narrow shaded arrow loop, carved around the exposed core.
            theta=(start+end)*.5
            front=abs((theta-pi*.5+pi)%tau-pi)<.14
            if front and h*.48<j*rh<h*.67:
                a.box(WOOD,(x,y+j*rh+rh*.48,z+rr-.075),(.11,rh*.98,.04),(.30,.25,.18,1))
                continue
            mesh.quad(p(al,low,radi),p(al,high,radi),p(ar,high,radi),p(ar,low,radi),shade)
            mesh.quad(p(al,high,radi),p(al,high,rr-.07),p(ar,high,rr-.07),p(ar,high,radi),shade)
    # Two substantial stone rings, a roof walk and projecting merlons.
    a.lathe(STONE,x,z,y,[(0,r*1.16),(.16,r*1.16),(.24,r*1.075)],AGED,36)
    cy=y+h
    a.lathe(STONE,x,z,cy-.31,[(0,r*.95),(.12,r*1.08),(.26,r*1.13),(.43,r*1.13),(.49,r*.99)],ASHLAR,36)
    a.lathe(ROOF,x,z,cy-.01,[(0,0),(0,r*1.02),(.12,r*1.02),(.12,0)],AGED,32)
    for k in range(12):
        t=tau*k/12
        arc=tau/12*.29
        ring=a.m(STONE)
        def p(theta,yy,rad):return(x+cos(theta)*rad,yy,z+sin(theta)*rad)
        # Each crenel is a wedge solid on the curved parapet.
        q=[p(t-arc,cy+.10,r*.82),p(t+arc,cy+.10,r*.82),p(t+arc,cy+.10,r*1.07),p(t-arc,cy+.10,r*1.07)]
        top=[(v[0],cy+.69,v[2]) for v in q]
        for i in range(4):
            j=(i+1)%4
            ring.quad(q[i],top[i],top[j],q[j],ASHLAR)
        ring.quad(top[0],top[1],top[2],top[3],ASHLAR)

def stone_parapet(a,x,z,w,d,y,merlon=.46):
    # Wide projecting sill and rough crenellated battlements, no gold.
    a.box(STONE,(x,y+.095,z),(w+.21,.19,d+.21),AGED)
    for s in (-1,1):
        a.box(MORTAR,(x,y+.28,z+s*d*.5),(w,.37,.25),ASHLAR)
        a.box(MORTAR,(x+s*w*.5,y+.28,z),(.25,.37,d),ASHLAR)
        n=max(3,round(w/.82))
        for i in range(n):
            xx=x-w*.5+(i+.5)*w/n
            a.box(STONE,(xx,y+.63,z+s*d*.5),(merlon,.35,.31),ASHLAR)
        n=max(3,round(d/.82))
        for i in range(n):
            zz=z-d*.5+(i+.5)*d/n
            a.box(STONE,(x+s*w*.5,y+.63,zz),(.31,.35,merlon),ASHLAR)

def pointed_portal(a,x,z,floor,width,jamb,rise,depth=.72,door=True,spandrel_top=None):
    """Recessed pointed arch with actual voussoir depth, timber leaf behind
    it and masonry spandrel infill, not an arch pasted onto a solid wall."""
    half=width*.5; ring=.24 if width<2 else .32
    start=floor+jamb
    def p(t,offset,zz):
        # Pointed cusp above round shoulders.
        return (x+cos(t)*(half+offset),start+(rise+offset)*pow(max(0,sin(t)),.70),zz)
    n=18
    for j in range(n):
        aa=pi*j/n;bb=pi*(j+1)/n
        v=p(aa,0,z);w=p(bb,0,z);u=p(aa,ring,z);q=p(bb,ring,z)
        vb=p(aa,0,z-depth);wb=p(bb,0,z-depth)
        shade=a.rng.uniform(.88,1.0)
        col=(shade,shade*.96,shade*.89,1)
        a.m(STONE).quad(v,u,q,w,col)
        a.m(MORTAR).quad(v,w,wb,vb,AGED)
        if spandrel_top is not None:
            # Actual stone around the arch crown, with a genuine hole below.
            high=spandrel_top
            a.m(STONE).quad(u,(u[0],high,z), (q[0],high,z),q,ASHLAR)
            a.m(MORTAR).quad((u[0],high,z-depth),(u[0],high,z),(q[0],high,z),(q[0],high,z-depth),AGED)
    for side in (-1,1):
        xx=x+side*(half+ring*.5)
        a.box(MORTAR,(xx,floor+jamb*.5,z-depth*.5),(ring,jamb,depth),AGED)
        nrows=max(1,int(jamb/.30))
        for j in range(nrows):
            h=jamb/nrows
            a.box(STONE,(xx,floor+(j+.5)*h,z+.015),(ring+.03,h-.018,.16),ASHLAR)
    # A double-leaf carved wooden gate sits deep behind the stone opening.
    if door:
        for i in range(14):
            xx=x-half+(i+.5)*width/14
            delta=(xx-x)/half
            height=jamb+rise*pow(max(0,1-delta*delta),.35)
            a.box(WOOD,(xx,floor+height*.50,z-depth-.08),(width/14-.014,height,.14),DARK_CEDAR)
        for yy in [.35,jamb*.50,jamb*.92]:
            a.box(WOOD,(x,floor+yy,z-depth+.012),(width*.94,.082,.07),(.44,.35,.26,1))
            for i in range(7):
                a.box(MORTAR,(x-width*.40+i*width*.13,floor+yy,z-depth+.065),(.044,.044,.036),(.66,.57,.45,1))
        for side in (-1,1):
            xx=x+side*width*.09
            a.box(MORTAR,(xx,floor+jamb*.52,z-depth+.073),(.050,.17,.08),(.47,.39,.30,1))

def fortress_wall(a,x,z,length,height,y=0,axis=0,sign=-1,th=.34):
    """Durable weathered structural stone, with economical irregular
    projecting ashlar on the exposed face. The scanned PBR material does
    the micro-detail, while hand-laid panels give genuine silhouette depth."""
    a.box(MORTAR,(x,y+height*.50,z),(length,height,th) if axis==0 else (th,height,length),AGED)
    rows=max(1,round(height/.39))
    rh=height/rows
    mesh=a.m(STONE)
    for row in range(rows):
        u=-length*.50
        while u<length*.50-.04:
            width=min(a.rng.uniform(.48,.79)*(.65 if row%2 and u==-length*.50 else 1),length*.50-u)
            shade=a.rng.uniform(.82,.98)
            col=(shade,shade*.96,shade*.89,1)
            lo=y+row*rh+.014
            hi=y+(row+1)*rh-.015
            depth=a.rng.uniform(.035,.074)
            # Faces and small return edges only; back is hidden in the wall.
            if axis==0:
                pos=z+sign*(th*.50+depth)
                p0=(x+u+.014,lo,pos);p1=(x+u+width-.014,lo,pos)
                p2=(p1[0],hi,pos);p3=(p0[0],hi,pos)
                s2=(p2[0],hi,z+sign*th*.50);s3=(p3[0],hi,z+sign*th*.50)
                vertices=(p0,p1,p2,p3)
                crown=(p3,p2,s2,s3)
                if sign<0:vertices=tuple(reversed(vertices));crown=tuple(reversed(crown))
            else:
                pos=x+sign*(th*.50+depth)
                p0=(pos,lo,z+u+.014);p1=(pos,lo,z+u+width-.014)
                p2=(pos,hi,p1[2]);p3=(pos,hi,p0[2])
                s2=(x+sign*th*.50,hi,p2[2]);s3=(x+sign*th*.50,hi,p3[2])
                vertices=(p0,p3,p2,p1)
                crown=(p3,s3,s2,p2)
                if sign<0:vertices=tuple(reversed(vertices));crown=tuple(reversed(crown))
            mesh.quad(*vertices,col)
            mesh.quad(*crown,col)
            u+=width

def recessed_wall(a,x,z,w,h,y,width,jamb,rise):
    """Build actual masonry façade around one open arch on the +Z side."""
    ring=.32 if width>=2 else .24
    half=width*.5+ring
    left=w*.5-half
    if left>0:
        fortress_wall(a,x-(half+left*.5),z-.23,left,h,y,sign=1,th=.46)
        fortress_wall(a,x+(half+left*.5),z-.23,left,h,y,sign=1,th=.46)
    pointed_portal(a,x,z+.08,y,width,jamb,rise,.65,True,spandrel_top=y+h)
    # Fill upper wall as thick mass behind arch spandrel; stops above apex.
    apex=y+jamb+rise+ring
    if y+h>apex+.10:
        a.box(MORTAR,(x,(apex+y+h)*.5,z-.24),(width+ring*2,y+h-apex,.49),AGED)

def timber_gallery(a,x,z,y,w,h):
    """Carved projected mashrabiya balcony with real open lattice."""
    depth=.69; left=x-w*.5
    a.box(WOOD,(x,y,z+depth*.5),(w+.18,.15,depth+.18),DARK_CEDAR)
    a.box(WOOD,(x,y+h+.07,z+depth*.5),(w+.27,.18,depth+.26),DARK_CEDAR)
    n=5
    for j in range(n+1):
        xx=left+w*j/n
        a.box(WOOD,(xx,y+h*.50,z+depth),(.12,h,.12),DARK_CEDAR)
    for j in range(n):
        x0=left+w*j/n+.09;x1=left+w*(j+1)/n-.09
        panelw=x1-x0
        for yy in (y+.18,y+h*.48,y+h-.15):
            a.box(WOOD,((x0+x1)*.5,yy,z+depth),(panelw,.066,.08),(.82,.70,.56,1))
        for k in range(4):
            xa=x0+panelw*k/4;xb=x0+panelw*(k+1)/4
            for m in range(4):
                ya=y+.23+(h-.45)*m/4;yb=y+.23+(h-.45)*(m+1)/4
                pipe(a.m(WOOD),[(xa,ya,z+depth),(xb,yb,z+depth)],.015,DARK_CEDAR,4)
                pipe(a.m(WOOD),[(xa,yb,z+depth),(xb,ya,z+depth)],.015,DARK_CEDAR,4)
    for side in (-1,1):
        xx=x+side*w*.5
        a.box(WOOD,(xx,y+h*.5,z+depth*.5),(.10,h,depth+.06),DARK_CEDAR)
        for k in range(4):
            a.box(WOOD,(xx,y+.12+k*h/4,z+depth*.5),(.14,.045,depth+.10),(.77,.65,.51,1))
    # Genuine timber braces back to the wall under the projected floor.
    for j in range(n+1):
        xx=left+w*j/n
        a.beam((xx,y-.56,z+.05),(xx,y-.04,z+depth),.075)
        a.box(STONE,(xx,y-.07,z+.15),(.22,.24,.35),AGED)

def bridge_pavilion(a,x,z,y,w=1.65,d=1.95):
    # Open raised pavilion on actual stone support and arched side passage.
    a.box(STONE,(x,y*.5,z),(w,y,d),AGED)
    a.box(ROOF,(x,y+.08,z),(w+.14,.16,d+.14),ASHLAR)
    for sx in (-1,1):
        for sz in (-1,1):
            xx=x+sx*w*.5;zz=z+sz*d*.5
            a.box(STONE,(xx,y+1.12,zz),(.29,2.08,.29),ASHLAR)
    for sz in (-1,1):
        pointed_portal(a,x,z+sz*d*.5,y+.18,w-.4,1.30,.43,.19,False)
    a.box(STONE,(x,y+2.27,z),(w+.31,.22,d+.31),AGED)
    stone_parapet(a,x,z,w+.08,d+.08,y+2.38,.30)
    blue_banner(a,x,z+d*.5+.19,y+.13,.56,1.36)

def arched_bridge(a,x0,x1,z,deck_y):
    """Raised connector spans a true open arch below a stone walkway."""
    center=(x0+x1)*.5; span=x1-x0; half=span*.5-.24
    crown=deck_y-.22; spring=.70
    if half<=.25:return
    width=1.16
    for j in range(18):
        aa=pi*j/18;bb=pi*(j+1)/18
        def pt(t,zz):return(center+cos(t)*half,spring+(crown-spring)*sin(t),zz)
        q=pt(aa,z+width*.5);r=pt(bb,z+width*.5)
        qb=pt(aa,z-width*.5);rb=pt(bb,z-width*.5)
        a.m(STONE).quad(q,(q[0],deck_y,q[2]),(r[0],deck_y,r[2]),r,ASHLAR)
        a.m(STONE).quad(rb,(rb[0],deck_y,rb[2]),(qb[0],deck_y,qb[2]),qb,ASHLAR)
        a.m(MORTAR).quad(q,r,rb,qb,AGED)
    for x in (x0+.15,x1-.15):a.box(STONE,(x,deck_y*.5,z),(.35,deck_y,width),ASHLAR)
    a.box(ROOF,(center,deck_y+.08,z),(span+.15,.16,width+.14),AGED)
    for side in (-1,1):
        a.box(STONE,(center,deck_y+.33,z+side*width*.5),(span,.40,.18),ASHLAR)
        a.box(MORTAR,(center,deck_y+.56,z+side*width*.5),(span+.12,.12,.26),AGED)

# --- Map castle: 242 sandstone courtyard enclosure and matching three-tier keep ---
# The visible relief, courses, lattice, merlons and emblems are meshes. Every
# material is one of the existing shared photogrammetric PBR materials; no images
# on cards, private textures, extra render nodes or dependency downloads.
_OUTER_PALE=(1.,.96,.87,1.)
_OUTER_SAND=(1.,.94,.83,1.)
_OUTER_BASALT=(.48,.47,.44,1.)
_OUTER_RELIEF=(.94,.88,.76,1.)
_OUTER_CEDAR=(.73,.60,.45,1.)
_OUTER_THREAD=(1.,.95,.64,1.)
_OUTER_CARVING="LOTV_CarvedStone"
_OUTER_EMBROIDERY="LOTV_EmbroideredGold"

def outer_pos(x,z,u,y,n,axis=0,sign=1):
    return (x+sign*u,y,z+sign*n) if axis==0 else (x+sign*n,y,z-sign*u)

def outer_box(a,mat,x,z,u,y,n,w,h,d,axis=0,sign=1,col=_OUTER_SAND):
    if min(w,h,d)<.009:return
    # Trim is deliberately straight-cut. A compact 12-triangle solid prism
    # avoids applying the heavy chipped-stone bevel routine to tiny rails.
    u0=u-w*.5;u1=u+w*.5;v0=y-h*.5;v1=y+h*.5;n0=n-d*.5;n1=n+d*.5
    f=[(u0,v0,n1),(u1,v0,n1),(u1,v1,n1),(u0,v1,n1)]
    b=[(u0,v0,n0),(u1,v0,n0),(u1,v1,n0),(u0,v1,n0)]
    for face in (f,[b[1],b[0],b[3],b[2]],[f[1],b[1],b[2],f[2]],[b[0],f[0],f[3],b[3]],[f[3],f[2],b[2],b[3]],[b[0],b[1],f[1],f[0]]):
        outer_face(a,mat,x,z,face,axis,sign,col)

def outer_face(a,mat,x,z,points,axis=0,sign=1,col=_OUTER_PALE):
    # Local u increases right on the viewed face, v up, n outward. Rotation
    # preserves glTF counter-clockwise winding for all four elevations.
    q=[outer_pos(x,z,u,v,n,axis,sign) for u,v,n in points]
    a.m(mat).quad(*q,col)

def outer_relief_stroke(a,x,z,u0,v0,u1,v1,n,width,axis=0,sign=1,col=_OUTER_PALE):
    """Bevelled projecting light sandstone carving with a shadowed edge."""
    du=u1-u0;dv=v1-v0;ll=(du*du+dv*dv)**.5
    if ll<.001:return
    ru=-dv/ll*width*.5;rv=du/ll*width*.5
    q=[(u0-ru,v0-rv,n),(u1-ru,v1-rv,n),(u1+ru,v1+rv,n),(u0+ru,v0+rv,n)]
    top=[(u,v,nn+.016) for u,v,nn in q]
    outer_face(a,_OUTER_CARVING,x,z,top,axis,sign,col)
    for k in (0,):
        j=(k+1)%4
        outer_face(a,_OUTER_CARVING,x,z,[q[k],q[j],top[j],top[k]],axis,sign,_OUTER_RELIEF)

def outer_rosette(a,x,z,u,y,n,rad,axis=0,sign=1):
    # Open interlaced eight-point stone ornament, carved on spandrel or lintel.
    pts=[(u+rad*(1 if j%2==0 else .45)*cos(j*pi/8),y+rad*(1 if j%2==0 else .45)*sin(j*pi/8)) for j in range(16)]
    for j,p in enumerate(pts):
        q=pts[(j+1)%16]
        outer_relief_stroke(a,x,z,*p,*q,n,max(.019,rad*.12),axis,sign)

def outer_frieze(a,x,z,length,y,axis=0,sign=1,n=.26,height=.24):
    """Repeating geometric band cut into pale sandstone, not gold paint."""
    if length<.18:return
    outer_box(a,STONE,x,z,0,y,n-.014,length,height,.065,axis,sign,(.70,.64,.53,1))
    for side in (-1,1):
        outer_box(a,_OUTER_CARVING,x,z,0,y+side*height*.45,n+.030,length+.025,height*.092,.058,axis,sign,_OUTER_PALE)
    count=max(1,round(length/max(.36,height*1.56)))
    pitch=length/count;rad=height*.31
    for i in range(count):
        u=-length*.5+(i+.5)*pitch
        # Interlocking lozenges of shallow, actual carved ribbons.
        pts=[(u-pitch*.47,y),(u,y+rad),(u+pitch*.47,y),(u,y-rad)]
        for j,p in enumerate(pts):
            q=pts[(j+1)%4]
            outer_relief_stroke(a,x,z,*p,*q,n+.025,height*.115,axis,sign)
        if height>=.24:
            pts=[(u-pitch*.17,y),(u,y+rad*.48),(u+pitch*.17,y),(u,y-rad*.48)]
            for j,p in enumerate(pts):
                q=pts[(j+1)%4]
                outer_relief_stroke(a,x,z,*p,*q,n+.025,height*.08,axis,sign)

def outer_masonry(a,x,z,length,h,y=0,axis=0,sign=1,th=.40,basal=0.):
    """Efficient coursed sandstone with staggered laid bevelled faces and
    contrasting dark basalt plinth. Only visible faces and bevel returns."""
    if length<.045 or h<.035:return
    a.box(MORTAR,(x,y+h*.5,z),(length,h,th) if axis==0 else (th,h,length),(.88,.81,.70,1))
    heights=[(0,basal,True),(basal,h,False)] if .06<basal<h-.04 else [(0,h,basal>=h-.04)]
    for y0,y1,dark in heights:
        if y1-y0<.035:continue
        rows=max(1,round((y1-y0)/(.33 if dark else .35)));rh=(y1-y0)/rows
        for r in range(rows):
            u=-length*.5
            while u<length*.5-.028:
                ww=min(a.rng.uniform(.44,.71)*(.62 if r%2 and u==-length*.5 else 1.),length*.5-u)
                if length*.5-u-ww<.086:ww=length*.5-u
                v0=y+y0+r*rh+.012;v1=y+y0+(r+1)*rh-.012
                uc=u+ww/2;bevel=min(.025,ww*.12,rh*.1)
                n=th*.5+a.rng.uniform(.026,.054)
                shade=a.rng.uniform(.88,1.)
                tint=tuple(t*shade for t in (_OUTER_BASALT if dark else _OUTER_SAND)[:3])+(1,)
                # Each exposed stone has real seam depth; no repeated cube volume behind wall.
                outer_face(a,STONE,x,z,[(u+.012+bevel,v0+bevel,n),(u+ww-.012-bevel,v0+bevel,n),(u+ww-.012-bevel,v1-bevel,n),(u+.012+bevel,v1-bevel,n)],axis,sign,tint)
                outer_face(a,STONE,x,z,[(u+.012+bevel,v1-bevel,n),(u+ww-.012-bevel,v1-bevel,n),(u+ww-.012,v1,th*.5+.005),(u+.012,v1,th*.5+.005)],axis,sign,tint)
                outer_face(a,STONE,x,z,[(u+ww-.012-bevel,v0+bevel,n),(u+ww-.012,v0,th*.5+.005),(u+ww-.012,v1,th*.5+.005),(u+ww-.012-bevel,v1-bevel,n)],axis,sign,tint)
                u+=ww

def outer_window(a,x,z,center,floor,w,jamb,rise,axis=0,sign=1,n=.25,depth=.24):
    """Narrow arched timber window with masonry jamb, inner reveal and
    inset darkness. Solid background sits behind the projected frame."""
    rr=w*.5;rim=.11 if w<.75 else .15;nn=n+.085
    def p(t,o,q):return(center+(rr+o)*cos(t),floor+jamb+(rise+o)*sin(t)**.70,q)
    # Archive ring and shadowed inner return. No dark rectangle outside arch.
    for i in range(12):
        t=pi*i/12;u=pi*(i+1)/12
        outer_face(a,_OUTER_CARVING,x,z,[p(t,0,nn),p(t,rim,nn),p(u,rim,nn),p(u,0,nn)],axis,sign,_OUTER_PALE)
        outer_face(a,MORTAR,x,z,[p(t,0,n-depth),p(t,0,nn),p(u,0,nn),p(u,0,n-depth)],axis,sign,(.61,.53,.40,1))
        p0=p(t,0,n-depth-.012);p1=p(u,0,n-depth-.012)
        outer_face(a,WOOD,x,z,[(p1[0],floor+jamb,p1[2]),(p0[0],floor+jamb,p0[2]),p0,p1],axis,sign,(.25,.20,.15,1))
    for side in (-1,1):
        outer_box(a,_OUTER_CARVING,x,z,center+side*(rr+rim*.5),floor+jamb*.5,nn-.025,rim,jamb,.16,axis,sign,_OUTER_PALE)
        outer_box(a,MORTAR,x,z,center+side*(rr-.012),floor+jamb*.5,n-depth*.5,.025,jamb,depth+.06,axis,sign,(.59,.51,.41,1))
    outer_box(a,WOOD,x,z,center,floor+jamb*.5,n-depth-.025,w,jamb,.048,axis,sign,(.25,.20,.14,1))
    outer_box(a,STONE,x,z,center,floor-.04,n-.015,w+rim*2+.09,.085,depth+.25,axis,sign,_OUTER_PALE)
    for s in (-1,0,1):
        outer_box(a,WOOD,x,z,center+s*w*.25,floor+jamb*.5,n-.035,.035,jamb,.045,axis,sign,_OUTER_CEDAR)
    outer_box(a,WOOD,x,z,center,floor+jamb*.51,n-.024,w-.05,.045,.05,axis,sign,_OUTER_CEDAR)

def outer_window_wall(a,x,z,length,h,y,centers,axis=0,sign=1,th=.40,basal=.0,window_floor=.8,window_w=.46,window_jamb=.62,window_rise=.28):
    # Cut real holes in the thick wall by splitting into vertical masonry
    # strips around each arched aperture. Dark recess backing is added behind.
    left=-length*.5;c=window_w*.5+.13;wy=y+window_floor
    for u in sorted(centers):
        lo=u-c;hi=u+c
        if lo<=left+.04 or hi>=length*.5-.03:continue
        # world position of each strip center, without shifting wall plane.
        p=outer_pos(x,z,(left+lo)*.5,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],lo-left,h,y,axis,sign,th,basal)
        p=outer_pos(x,z,u,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],2*c,window_floor,y,axis,sign,th,min(basal,window_floor))
        top=wy+window_jamb+window_rise+.13
        if y+h>top+.03:outer_masonry(a,p[0],p[2],2*c,y+h-top,top,axis,sign,th)
        # Fill spandrel to the lintel, retaining a genuine pointed arch hole.
        n=th*.5+.035
        for i in range(12):
            t=pi*i/12;v=pi*(i+1)/12
            def arch(q):return(u+c*cos(q),wy+window_jamb+(window_rise+.13)*sin(q)**.70,n)
            p0=arch(t);p1=arch(v)
            outer_face(a,STONE,x,z,[p1,p0,(p0[0],top,n),(p1[0],top,n)],axis,sign,_OUTER_SAND)
        # Side gaps are filled by the lighter carved jambs.
        outer_window(a,x,z,u,wy,window_w,window_jamb,window_rise,axis,sign,n,.24)
        left=hi
    if left<length*.5-.04:
        p=outer_pos(x,z,(left+length*.5)*.5,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],length*.5-left,h,y,axis,sign,th,basal)

def outer_parapet(a,x,z,w,d,y,height=.35,merlon=.40):
    """Continuous solid sandstone wall-walk cap, independent one-piece
    corner merlons. No duplicate overlapping caps or black z-fighting holes."""
    a.box(STONE,(x,y+.055,z),(w+.22,.15,d+.22),_OUTER_PALE)
    # Surrounding walls are continuous, corner merlons emitted exactly once.
    for axis,length in ((0,w),(1,d)):
        for side in (-1,1):
            px=x if axis==0 else x+side*w*.5;pz=z+side*d*.5 if axis==0 else z
            outer_box(a,STONE,px,pz,0,y+.18,0,length,.23,.23,axis,side,_OUTER_SAND)
            pitch=merlon*1.82
            n=max(1,int((length-merlon*2)/pitch)) if length>=merlon*2.7 else 0
            for j in range(n):
                u=-length*.5+merlon+(j+.5)*(length-merlon*2)/n
                # A single warm stone merlon, no detached gray top plate.
                outer_box(a,STONE,px,pz,u,y+.29+height*.5,0,merlon,height,.31,axis,side,_OUTER_SAND)
    for sx in (-1,1):
        for sz in (-1,1):
            a.box(STONE,(x+sx*w*.5,y+.29+height*.5,z+sz*d*.5),(merlon,height,merlon),_OUTER_SAND)

def outer_slit_wall(a,x,z,length,h,centers,axis=0,sign=1,th=.38,basal=.46,wy=.72,ww=.20,wh=.40):
    """Small dark arrow-window slots built around real openings. Minimal
    geometric trim, appropriate to the enclosure rather than palace windows."""
    left=-length*.5;half=ww*.5
    for u in sorted(centers):
        lo=u-half;hi=u+half
        if lo<left+.025 or hi>length*.5-.025:continue
        p=outer_pos(x,z,(left+lo)*.5,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],lo-left,h,0,axis,sign,th,basal)
        p=outer_pos(x,z,u,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],ww,wy,0,axis,sign,th,min(basal,wy))
        if h>wy+wh:outer_masonry(a,p[0],p[2],ww,h-wy-wh,wy+wh,axis,sign,th)
        # Deep timber darkness and narrow sandstone reveal for cutout.
        n=th*.5+.025
        outer_box(a,WOOD,x,z,u,wy+wh*.5,n-.16,ww,wh,.035,axis,sign,(.21,.18,.12,1))
        for side in (-1,1):
            outer_box(a,STONE,x,z,u+side*(half+.018),wy+wh*.5,n-.045,.035,wh+.02,.16,axis,sign,_OUTER_PALE)
        outer_box(a,STONE,x,z,u,wy+wh+.02,n-.025,ww+.10,.06,.16,axis,sign,_OUTER_PALE)
        outer_box(a,STONE,x,z,u,wy-.012,n-.025,ww+.10,.045,.16,axis,sign,_OUTER_PALE)
        left=hi
    if left<length*.5-.025:
        p=outer_pos(x,z,(left+length*.5)*.5,0,0,axis,sign)
        outer_masonry(a,p[0],p[2],length*.5-left,h,0,axis,sign,th,basal)

def outer_square_tower(a,x,z,w,h):
    for axis in (0,1):
        for side in (-1,1):
            px=x if axis==0 else x+side*w*.5;pz=z+side*w*.5 if axis==0 else z
            outer_slit_wall(a,px,pz,w,h,[0],axis,side,.30,.57,.88,.18,.48)
            outer_frieze(a,px,pz,w,h-.25,axis,side,.22,.18)
    outer_parapet(a,x,z,w,d=w,y=h,height=.30,merlon=.33)
    a.box(ROOF,(x,h-.015,z),(w-.10,.16,w-.10),_OUTER_SAND)

def outer_wall_section(a,x,z,length,h,axis=0):
    # A single masonry core with both exposed faces, not two overlapping boxes.
    # Slit windows face outward on all sides; courtyard inner face is plain.
    for sign in (-1,1):
        if axis==0:
            face=sign==1 if z>0 else sign==-1
        else:face=sign==1 if x>0 else sign==-1
        centers=tuple((-length*.25,length*.25) if length>3.2 else (0,)) if face else ()
        # Structural segments are assembled on each exposed face; reduce inner
        # use to just the stone cap and a narrow plaster skin. Windows come first.
        if face:outer_slit_wall(a,x,z,length,h,centers,axis,sign,.38,.46,.76,.13,.35)
        else:
            for y0,h0,col in ((.23,.46,_OUTER_BASALT),(h*.5+.23,h-.46,_OUTER_SAND)):
                outer_box(a,STONE,x,z,0,y0,.202,length,h0,.045,axis,sign,col)
        if face:outer_frieze(a,x,z,length,h-.22,axis,sign,.25,.16)
        else:outer_box(a,_OUTER_CARVING,x,z,0,h-.22,.25,length,.085,.045,axis,sign,_OUTER_PALE)
    outer_box(a,STONE,x,z,0,h+.035,0,length+.04,.12,.55,axis,1,_OUTER_PALE)
    num=max(2,round(length/.59))
    for j in range(num):
        outer_box(a,STONE,x,z,-length*.5+(j+.5)*length/num,h+.22,0,.33,.32,.39,axis,1,_OUTER_SAND)


def outer_arch_frame(a,x,z,floor,w,jamb,rise,facade_top,ring=.24,open_gate=False):
    """Pointed stone opening with dark real oak leaves or open gateway; two
    concentric pale carved stone archivolts and a rectangular geometric panel."""
    pointed_portal(a,x,z,floor,w,jamb,rise,.55,not open_gate,spandrel_top=facade_top)
    # Fine white archivolt bands follow the pointed outline. The corner
    # spandrels of the panel remain the same true structural wall behind.
    for offset,size,relief in ((ring+.035,.075,.055),(ring+.15,.042,.11)):
        def p(t,o):return(x+cos(t)*(w*.5+o),floor+jamb+(rise+o)*sin(t)**.70,z+relief)
        for j in range(18):
            t=j*pi/18;u=(j+1)*pi/18
            a.m(_OUTER_CARVING).quad(p(t,offset),p(t,offset+size),p(u,offset+size),p(u,offset),_OUTER_PALE)
        for side in (-1,1):
            xx=x+side*(w*.5+offset+size*.5)
            a.box(_OUTER_CARVING,(xx,floor+jamb*.5,z+relief),(size,jamb,.072),_OUTER_PALE)
    half=w*.5+ring+.40;top=floor+jamb+rise+ring+.34
    for side in (-1,1):
        outer_box(a,_OUTER_CARVING,x,z,side*half,(floor+top)*.5,.10,.065,top-floor,.085,0,1,_OUTER_PALE)
        outer_rosette(a,x,z,side*(half-.19),top-.26,.14,.115)
    outer_box(a,_OUTER_CARVING,x,z,0,top,.10,half*2,.065,.08,0,1,_OUTER_PALE)
    outer_frieze(a,x,z,half*2,top+.135,0,1,.09,.18)

def outer_tower(a,x,z,r,h):
    """Twin round front bastions: subtly battered masonry, basalt bottom,
    a continuous carved ring, projecting corbels and real curved crenels."""
    # Core leaves room for 3D stone faces and dark pointed slit recesses.
    a.lathe(MORTAR,x,z,0,[(0,r*1.035),(.64,r*1.01),(h-.50,r*.91),(h,r*.94),(h,0)],(.86,.78,.67,1),40)
    rows=max(10,round((h-.34)/.30));rh=(h-.34)/rows
    seg=max(16,round(tau*r/.42))
    for j in range(rows):
        lo=.02+j*rh;hi=.02+(j+1)*rh-.018
        rr=r*(1.065-.09*j/rows)
        for k in range(seg):
            ang=tau*(k+.5*(j%2))/seg;end=ang+tau/seg;mid=(ang+end)*.5
            # Tall slim reveal cut out of the +Z and outside-facing columns.
            is_slit=abs((mid-pi*.5+pi)%tau-pi)<.12 or abs((mid-(pi if x<0 else 0)+pi)%tau-pi)<.12
            q=a.rng.uniform(.88,1.0)
            col=tuple(t*q for t in (_OUTER_BASALT if j<max(2,round(.66/rh)) else _OUTER_SAND)[:3])+(1,)
            rr0=rr+a.rng.uniform(.007,.031);gap=.010/max(r,.2)
            l=ang+gap;b=end-gap
            def p(t,y,rad):return(x+rad*cos(t),y,z+rad*sin(t))
            if is_slit and h*.49<=lo<=h*.70:
                # Real dark return one course within the surface.
                a.m(WOOD).quad(p(l,lo,rr-.040),p(l,hi,rr-.040),p(b,hi,rr-.040),p(b,lo,rr-.040),(.23,.19,.13,1))
            else:
                a.m(STONE).quad(p(l,lo,rr0),p(l,hi,rr0),p(b,hi,rr0),p(b,lo,rr0),col)
                a.m(STONE).quad(p(l,hi,rr0),p(l,hi+.010,rr-.050),p(b,hi+.010,rr-.050),p(b,hi,rr0),col)
    # Frieze on cylindrical surface; actual interlocked light diamonds wrap
    # around the curved drum rather than painted or gold trim.
    cy=h-.53
    a.lathe(STONE,x,z,cy-.11,[(0,r*.978),(.09,r*1.035),(.41,r*1.035),(.49,r*1.10)],_OUTER_SAND,44)
    nr=round(tau*r/.46);rr=r*1.047;band_y=cy+.145
    # Piecewise-stroke ribbons mapped onto the cylinder in metre units.
    for j in range(nr):
        u=tau*j/nr;v=tau*(j+1)/nr;mid=(u+v)*.5
        pts=[(u,band_y),(mid,band_y+.093),(v,band_y),(mid,band_y-.093)]
        for k,p0 in enumerate(pts):
            p1=pts[(k+1)%4]
            da=(p1[0]-p0[0])*rr;dy=p1[1]-p0[1];norm=(da*da+dy*dy)**.5
            ra=-dy/norm*.016/rr;rh=da/norm*.016
            def p(t,y):return(x+rr*cos(t),y,z+rr*sin(t))
            # Radial front winding: theta decreasing turns outward after cross product.
            a.m(_OUTER_CARVING).quad(p(p0[0]-ra,p0[1]-rh),p(p0[0]+ra,p0[1]+rh),p(p1[0]+ra,p1[1]+rh),p(p1[0]-ra,p1[1]-rh),_OUTER_PALE)
    for yy in (cy+.012,cy+.277):a.lathe(_OUTER_CARVING,x,z,yy,[(0,r*1.055),(.046,r*1.055)],_OUTER_PALE,44)
    # Stone brackets under wall-walk and roof disc.
    for j in range(14):
        t=tau*j/14
        xx=x+cos(t)*r*.996;zz=z+sin(t)*r*.996
        a.box(STONE,(xx,h-.13,zz),(.23,.21,.23),_OUTER_PALE)
    a.lathe(STONE,x,z,h-.04,[(0,r*1.035),(.14,r*1.14),(.29,r*1.14),(.32,r*1.06),(.32,r*.84),(.17,r*.84),(.17,0)],_OUTER_SAND,40)
    a.lathe(ROOF,x,z,h+.12,[(0,0),(0,r*.91),(.07,r*.91),(.07,0)],_OUTER_SAND,40)
    for j in range(12):
        t=tau*j/12;arc=tau/12*.30
        def p(t,y,rad):return(x+cos(t)*rad,y,z+sin(t)*rad)
        q=[p(t-arc,h+.25,r*.82),p(t+arc,h+.25,r*.82),p(t+arc,h+.25,r*1.10),p(t-arc,h+.25,r*1.10)]
        top=[(v[0],h+.67,v[2]) for v in q]
        for i in range(4):
            k=(i+1)%4;a.m(STONE).quad(q[i],top[i],top[k],q[k],_OUTER_SAND)
        a.m(STONE).quad(top[0],top[1],top[2],top[3],_OUTER_PALE)


def outer_star(a,center_u,center_y,r,point):
    # Filled eight-point star, original common geometric heraldry. Surface
    # mapped to the actual cloth curve instead of adding a picture texture.
    rim=[(center_u+cos(j*pi/8)*(r if j%2==0 else r*.35),center_y+sin(j*pi/8)*(r if j%2==0 else r*.35)) for j in range(16)]
    for j,p in enumerate(rim):
        q=rim[(j+1)%16]
        a.m(_OUTER_EMBROIDERY).triangle((point(center_u,center_y),point(*p),point(*q)),((.5,.5),(0,0),(1,0)),_OUTER_THREAD)


def outer_banner(a,x,z,y,w,h):
    """Long navy standard with gold eight-point emblem and woven trim. Real
    cloth folds are kept low-poly; star/trim follow its curved surface."""
    a.beam((x-w*.62,y+h+.07,z-.03),(x+w*.62,y+h+.07,z-.03),.038)
    def p(u,v,out=.0):return(x+u,y+v,z+.045*cos(tau*(u/w+.15)*1.7)+out)
    for k in range(16):
        u0=-w*.5+k*w/16;u1=-w*.5+(k+1)*w/16
        bot0=h*.07*(1-abs(u0)*2/w);bot1=h*.07*(1-abs(u1)*2/w)
        a.m(INDIGO).quad(p(u0,bot0),p(u1,bot1),p(u1,h),p(u0,h),(.93,.98,1.,1))
    outer_star(a,0,h*.64,w*.31,lambda u,v:p(u,v,.010))
    for side in (-1,1):
        u=side*w*.445;dw=.020
        a.m(_OUTER_EMBROIDERY).quad(p(u-dw,.17,.010),p(u+dw,.17,.010),p(u+dw,h-.045,.010),p(u-dw,h-.045,.010),_OUTER_THREAD)
        # Lower two folded chevron tips echo embroidered geometric border.
        pts=[p(side*w*.36,h*.14,.011),p(side*w*.16,h*.29,.011),p(0,h*.20,.011)]
        pipe(a.m(_OUTER_EMBROIDERY),pts,.012,_OUTER_THREAD,4)


def outer_roof_flag(a,x,z,y):
    # Single freestanding pole and genuine waving mesh over highest terrace.
    pole_h=1.94
    a.box(STONE,(x,y+.10,z),(.29,.20,.29),_OUTER_PALE)
    a.beam((x,y+.15,z),(x,y+pole_h,z),.035)
    a.box(GOLD,(x,y+pole_h+.035,z),(.08,.10,.08))
    w=1.34;h=.65;f=y+pole_h-.12
    def p(u,v,out=0):return(x+u,f-h+v,z+.13*sin(u/w*tau*1.55)+out)
    for j in range(20):
        l=j*w/20;r=(j+1)*w/20
        a.m(INDIGO).quad(p(l,0),p(r,0),p(r,h),p(l,h),(.94,.98,1,1))
    outer_star(a,w*.48,h*.5,.235,lambda u,v:p(u,v,.011))
    for yy in (.025,h-.025):
        for j in range(20):
            l=j*w/20;r=(j+1)*w/20
            a.m(_OUTER_EMBROIDERY).quad(p(l,yy-.014,.012),p(r,yy-.014,.012),p(r,yy+.014,.012),p(l,yy+.014,.012),_OUTER_THREAD)


def outer_gallery(a,x,z,y,w,h):
    """Deep carved dark cedar mashrabiya, separated from the wall. Five
    projecting bays, shadowed recesses, sculpted brackets and lattices."""
    depth=.58;front=z+depth;left=x-w*.5
    a.box(WOOD,(x,y,z+depth*.5),(w+.19,.14,depth+.16),(.62,.48,.32,1))
    a.box(WOOD,(x,y+h+.07,z+depth*.5),(w+.26,.16,depth+.24),(.69,.50,.34,1))
    n=max(4,min(6,round(w/.59)))
    for j in range(n+1):
        xx=left+w*j/n
        a.box(WOOD,(xx,y+h*.50,front),(.105,h,.13),_OUTER_CEDAR)
        a.box(WOOD,(xx,y+h-.06,front+.028),(.18,.17,.12),(.90,.72,.50,1))
        # Cantilevered corbel and bracket like the worked timber in reference.
        a.box(WOOD,(xx,y-.15,z+depth*.42),(.14,.20,depth*.88),(.64,.49,.34,1))
        a.beam((xx,y-.42,z+.045),(xx,y-.05,front-.03),.050)
    for j in range(n):
        l=left+w*j/n+.07;r=left+w*(j+1)/n-.07;ww=r-l;cc=(r+l)*.5
        for yy in (y+.12,y+h*.39,y+h*.78,y+h-.06):
            a.box(WOOD,(cc,yy,front),(ww,.045,.08),(.84,.67,.47,1))
        # Lower carved relief screen, inset wood panel with tiny openings in
        # lattice above it; no solid rectangle on entire gallery front.
        a.box(WOOD,(cc,y+h*.247,front-.038),(ww,h*.22,.050),(.59,.43,.28,1))
        for k in range(3):
            uu=l+ww*(k+.5)/3
            a.box(WOOD,(uu,y+h*.57,front),(.035,h*.34,.055),(.83,.65,.43,1))
        for k in range(2):
            for m in range(2):
                xa=l+ww*k/2;xb=l+ww*(k+1)/2
                ya=y+h*(.40+.18*m);yb=ya+h*.18
                pipe(a.m(WOOD),[(xa,ya,front+.02),(xb,yb,front+.02)],.012,(.83,.66,.45,1),4)
                pipe(a.m(WOOD),[(xa,yb,front+.02),(xb,ya,front+.02)],.012,(.80,.61,.40,1),4)
        # Small pointed relief at top and rosette in lower panel.
        points=[(cc,y+h*.95,front+.045),(l+ww*.13,y+h*.80,front+.045),(cc,y+h*.85,front+.045),(r-ww*.13,y+h*.80,front+.045),(cc,y+h*.95,front+.045)]
        pipe(a.m(WOOD),points,.018,(.88,.67,.43,1),5)
        points=[(cc+ww*.21*cos(k*pi/4),y+h*.245+h*.075*sin(k*pi/4),front+.021) for k in range(9)]
        pipe(a.m(WOOD),points,.012,(.92,.72,.50,1),4)
    for side in (-1,1):
        xx=x+side*w*.5
        a.box(WOOD,(xx,y+h*.5,z+depth*.5),(.11,h,depth+.06),(.68,.50,.34,1))
        for j in range(4):a.box(WOOD,(xx,y+h*(j+.5)/4,z+depth*.5),(.14,.046,depth+.09),(.83,.65,.46,1))


def outer_upper(a,w,d,z,y,h,level,top=False):
    """One retreating square storey. Side openings are true recessed
    arches; cedar projecting gallery occupies the center of front facade."""
    for axis,length in ((0,w),(1,d)):
        for sign in (-1,1):
            xx=0 if axis==0 else sign*w*.5;zz=z+sign*d*.5 if axis==0 else z
            centers=[-length*.28,length*.28] if axis==1 or sign<0 else [-length*.39,length*.39]
            outer_window_wall(a,xx,zz,length,h,y,centers,axis,sign,.32,0,.40,.40 if top else .46,.60 if top else .77,.24 if top else .29)
            outer_frieze(a,xx,zz,length,y+h-.20,axis,sign,.22,.27)
            outer_box(a,STONE,xx,zz,0,y+h+.02,.21,length+.11,.12,.31,axis,sign,_OUTER_PALE)
    a.box(ROOF,(0,y+h+.03,z),(w+.13,.18,d+.15),_OUTER_SAND)
    outer_parapet(a,0,z,w,d,y+h+.075,height=.35,merlon=.40 if top else .44)
    outer_gallery(a,0,z+d*.5+.19,y+.38,w*(.67 if top else .71),min(1.42,h-.81))


def private_keep(level):
    """Exterior appearance assets: ground (1), two-storey (2), full (5).
    Use the approved complete fortress dimensions and identical random seed
    at each stage so lower masonry never changes when a storey is added."""
    stage=level
    level=5
    a=Palace(242187+level)
    w=6.85+.23*level;d=5.15+.13*level
    y=.19;h=3.60+.27*level
    z=-.66;front=z+d*.5
    a.box(STONE,(0,.09,z),(w+.38,.18,d+.36),_OUTER_BASALT)
    # Dark basalt ground course under sandstone; +Z front has a recessed
    # pointed double oak gate. The original bridge/pavilion has been removed.
    for sign in (-1,1):
        outer_window_wall(a,sign*w*.5,z,d,h,y,[-d*.25,d*.17],1,sign,.44,.65,1.00,.49,.86,.30)
    outer_window_wall(a,0,z-d*.5,w,h,y,[-w*.28,0,w*.28],0,-1,.44,.65,1.14,.49,.86,.30)
    doorway=2.05+.055*level;jamb=1.58+.065*level;rise=.90+.035*level
    # Real opening in the front wall, with separately cut arched windows.
    half=doorway*.5+.24;sidew=w*.5-half
    for side in (-1,1):
        xx=side*(half+sidew*.5)
        outer_window_wall(a,xx,front-.21,sidew,h,y,[0],0,1,.42,.65,1.0,.42,.70,.25)
    outer_arch_frame(a,0,front+.075,y,doorway,jamb,rise,y+h,ring=.24)
    a.box(MORTAR,(0,y+h*.5,z-.78),(w-1.0,h-.14,d-1.68),(.87,.79,.68,1))
    # Light relief band wraps every elevated floor and accentuates the square
    # shape in sunlight. Keep the ornate gate panel and bands visually distinct.
    for axis,length in ((0,w),(1,d)):
        for side in (-1,1):
            xx=0 if axis==0 else side*w*.5;zz=z+side*d*.5 if axis==0 else z
            outer_frieze(a,xx,zz,length,y+h-.25,axis,side,.29,.29)
    a.box(ROOF,(0,y+h+.045,z),(w+.13,.16,d+.13),_OUTER_SAND)
    outer_parapet(a,0,z,w,d,y+h+.075,height=.39,merlon=.43)
    # Round projecting watchtowers and long navy standards of same heraldic
    # house as free-standing top flag, dark basalt beneath both towers.
    r=1.09+.055*level;tower_h=y+h+.26
    for side in (-1,1):
        tx=side*(w*.50-.23);tz=front-.25
        outer_tower(a,tx,tz,r,tower_h)
        outer_banner(a,tx,tz+r*1.14+.055,.83,.69,2.35+.10*level)
    # Compact rectangular terrace in front of the door, three shallow steps.
    for j in range(3):
        hh=(j+1)*y/3
        a.box(ROOF,(0,hh*.5,front+.94-j*.28),(2.72,hh,.36),_OUTER_PALE)
    # Exact approved base floor is retained. Build only the earned storeys;
    # move the flag to the highest existing roof, never to a phantom floor.
    if stage==1:
        outer_roof_flag(a,-.19,z,y+h+.21)
        return a.finish()
    uw=w*.77;ud=d*.74;uy=y+h+.26;uh=2.11+.13*level;uz=z-.41
    outer_upper(a,uw,ud,uz,uy,uh,level)
    if stage==2:
        outer_roof_flag(a,-.19,uz,uy+uh+.21)
        return a.finish()
    rw=uw*.83;rd=ud*.79;ry=uy+uh+.25;rh=1.78+.12*level;rz=uz-.31
    outer_upper(a,rw,rd,rz,ry,rh,level,top=True)
    # Approved full silhouette stays bit-for-bit identical to build 245.
    outer_roof_flag(a,-.19,rz,ry+rh+.21)
    return a.finish()


def olive_planter(a,x,z,r):
    """Round, worn stone seat with a genuine open planting bed, no fountain."""
    a.lathe(MORTAR,x,z,0,[(0,r+.10),(.12,r+.13),(.26,r+.06),(.41,r+.06),(.49,r+.13),(.57,r+.13),(.57,r-.34),(.15,r-.34),(.15,0)],AGED,40)
    mesh=a.m(STONE)
    for j in range(36):
        q=tau*j/36+.008;w=tau*(j+1)/36-.008
        def p(t,rr,y):return(x+cos(t)*rr,y,z+sin(t)*rr)
        shade=a.rng.uniform(.72,.97)
        col=(shade,shade*.95,shade*.87,1)
        mesh.quad(p(q,r+.14,.58),p(w,r+.14,.58),p(w,r-.30,.58),p(q,r-.30,.58),col)
        mesh.quad(p(q,r+.14,.47),p(q,r+.14,.58),p(w,r+.14,.58),p(w,r+.14,.47),col)
    a.lathe(GROUND,x,z,.12,[(0,0),(0,r-.37),(.22,r-.37),(.22,0)],(.65,.54,.37,1),32)

def carved_arch_surround(a,x,z,floor,width,jamb,rise):
    """Layered carved archivolt made from solid stone voussoirs; each band
    projects from the surrounding wall and casts its own relief."""
    def p(t,offset,zz):return(x+cos(t)*(width*.5+offset),floor+jamb+(rise+offset)*pow(max(0,sin(t)),.70),zz)
    for band,thick,offset,deep in [(0,.12,.34,.08),(1,.17,.47,.13),(2,.085,.66,.19)]:
        for i in range(24):
            aa=pi*i/24+.004;bb=pi*(i+1)/24-.004
            inner=p(aa,offset,z+deep);outer=p(aa,offset+thick,z+deep)
            next_outer=p(bb,offset+thick,z+deep);next_inner=p(bb,offset,z+deep)
            sh=a.rng.uniform(.85,.99)
            col=(sh,sh*.96,sh*.90,1)
            a.m(STONE).quad(inner,outer,next_outer,next_inner,col)
            a.m(MORTAR).quad(outer,p(aa,offset+thick,z),p(bb,offset+thick,z),next_outer,AGED)
        for side in (-1,1):
            a.box(STONE,(x+side*(width*.5+offset+thick*.5),floor+jamb*.5,z+deep*.5),(thick,jamb,deep+.12),ASHLAR)
    # Corbelled imposts and a carved chevron frieze above the portal.
    apex=floor+jamb+rise+.85
    for side in (-1,1):
        a.box(MORTAR,(x+side*(width*.5+.49),floor+jamb-.09,z+.13),(.56,.20,.37),AGED)
    for j in range(9):
        xx=x-width*.62+j*width*1.24/8
        a.m(LIME).triangle(((xx-.095,apex,z+.22),(xx,apex+.14,z+.27),(xx+.095,apex,z+.22)),((0,0),(.5,1),(1,0)),(.85,.81,.72,1))

ESTATE_CARVED="LOTV_CarvedStone"
ESTATE_EMBROIDERED="LOTV_EmbroideredGold"

def estate_carved_frieze(a,x,z,length,y,axis=0,sign=1,height=.29):
    """Raised ivory carved stone interlace over warm sandstone. Real relief
    ribs, repeating eight-point rosettes and deep surrounding stone trim."""
    def p(u,v,depth=0.0):
        return (x+u,y+v,z+sign*depth) if axis==0 else (x+sign*depth,y+v,z+u)
    def face(u0,u1,v0,v1,d,color,material=ESTATE_CARVED):
        q=[p(u0,v0,d),p(u1,v0,d),p(u1,v1,d),p(u0,v1,d)]
        if (axis==0 and sign<0) or (axis==1 and sign>0):q.reverse()
        a.m(material).quad(*q,color)
    face(-length/2,length/2,-height*.50,height*.50,.015,(.69,.52,.34,1),MORTAR)
    for dy in (-height*.57,height*.57):
        face(-length*.5,length*.5,dy-.028,dy+.028,.040,(1,.96,.87,1))
    n=max(2,round(length/.42))
    for k in range(n):
        u=-length/2+(k+.5)*length/n
        r=min(height*.40,length/n*.42)
        # Relief carved in three dimensions with narrow bevelled stone ribs.
        star=[p(u+(r if j%2==0 else r*.48)*cos(j*pi/8), (r if j%2==0 else r*.48)*sin(j*pi/8), .04) for j in range(17)]
        pipe(a.m(ESTATE_CARVED),star,.016,(.99,.95,.86,1),4)
        if k<n-1:
            u2=u+length/n
            pipe(a.m(ESTATE_CARVED),[p(u+r,0,.04),p((u+u2)*.5,height*.29,.04),p(u2-r,0,.04),p((u+u2)*.5,-height*.29,.04),p(u+r,0,.04)],.014,(.98,.93,.83,1),4)


def estate_masonry_basalt_heel(a,x,z,w,d,h=.49,front_gap=0.0):
    """The reference's dark dressed volcanic stone footing, not an overall
    painted grey house. Per-face staggered raised blocks with visible joints."""
    for s in (-1,1):
        for axis,length in [(0,w),(1,d)]:
            n=max(3,round(length/.63))
            for row in range(2):
                for k in range(n+1):
                    l=max(-length*.5,-length*.5+(k-.5*(row%2))*length/n)
                    r=min(length*.5,-length*.5+(k+1-.5*(row%2))*length/n)
                    # Keep the real pointed entrance open: the dark base
                    # stops at the stone jambs rather than across the timber leaf.
                    if not axis and s==1 and front_gap>0:
                        if l>=-front_gap/2 and r<=front_gap/2:continue
                        if l<-front_gap/2<r:r=-front_gap/2
                        elif l<front_gap/2<r:l=front_gap/2
                    if r-l<.055:continue
                    shade=a.rng.uniform(.38,.51)
                    pos=(x+(l+r)*.5,(row+.5)*h/2,z+s*(d*.5+.045)) if not axis else (x+s*(w*.5+.045),(row+.5)*h/2,z+(l+r)*.5)
                    a.box(MORTAR,pos,(r-l-.017,h/2-.022,.16) if not axis else (.16,h/2-.022,r-l-.017),(shade,shade*.99,shade*.98,1))


def estate_heraldry(a,x,z,y,w,h):
    """Sewn indigo standard with scalloped hanging edge and warm eight-point
    embroidered sun/star. The emblem is geometry on the folded textile."""
    def depth(u):return z+.036*sin(u*tau*2.2)
    def lower(u):return y+(abs(u-.5)*.18+(.5-abs(u-.5))*.06)*h
    for k in range(18):
        u=k/18;v=(k+1)/18
        a.m(INDIGO).quad((x+(u-.5)*w,lower(u),depth(u)),(x+(v-.5)*w,lower(v),depth(v)),(x+(v-.5)*w,y+h,depth(v)),(x+(u-.5)*w,y+h,depth(u)),(.72,.82,.94,1))
    a.beam((x-w*.64,y+h+.065,z-.08),(x+w*.64,y+h+.065,z-.08),.038)
    for side in (-1,1):
        q=.05 if side<0 else .95
        pipe(a.m(ESTATE_EMBROIDERED),[(x+(q-.5)*w,lower(q)+.03,depth(q)+.035),(x+(q-.5)*w,y+h-.035,depth(q)+.030)],.011,(1,.95,.64,1),5)
        # Woven tassels at pointed hem.
        for j in range(5):
            u=(j+.5)/5
            xu=x+side*(.14+.29*u)*w
            yy=lower(.5+side*(.14+.29*u))
            pipe(a.m(ESTATE_EMBROIDERED),[(xu,yy+.065,z+.072),(xu,yy-.06,z+.075)],.009,(1,.95,.64,1),4)
    cy=y+h*.65;r=w*.34
    for j in range(16):
        a0=j*pi/8;a1=(j+1)*pi/8
        rr=r if j%2==0 else r*.42
        r1=r if (j+1)%2==0 else r*.42
        p0=(x+rr*cos(a0),cy+rr*sin(a0),z+.065)
        p1=(x+r1*cos(a1),cy+r1*sin(a1),z+.065)
        a.m(ESTATE_EMBROIDERED).triangle(((x,cy,z+.068),p0,p1),((.5,.5),(0,0),(1,1)),(1,.95,.64,1))


def estate_flag(a,x,z,y):
    """A physical folded roof pennant, not painted on the stone skyline."""
    a.lathe(WOOD,x,z,y,[(0,.095),(1.95,.046),(2.08,.037),(2.08,0)],(.72,.54,.30,1),10)
    a.lathe(GOLD,x,z,y+2.04,[(0,.043),(.04,.08),(.16,.045),(.20,0)],(1,.81,.39,1),10)
    w=1.28;h=.74
    def q(u,v):return (x+u*w,y+1.93-v*h+.10*sin(u*3.8)-.09*u,z+.105*sin(u*tau*1.25)+.035*v)
    for k in range(18):
        u=k/18;v=(k+1)/18
        a.m(INDIGO).quad(q(u,0),q(u,1),q(v,1),q(v,0),(.80,.88,.99,1))
    def emblem(u,v):return (q(u,v)[0],q(u,v)[1],q(u,v)[2]+.040)
    for j in range(16):
        t=j*pi/8;s=(j+1)*pi/8
        r=.17 if j%2==0 else .065
        rr=.17 if (j+1)%2==0 else .065
        tri=[emblem(.48,.50),emblem(.48+r*cos(t)/w,.50+r*sin(t)/h),emblem(.48+rr*cos(s)/w,.50+rr*sin(s)/h)]
        a.m(ESTATE_EMBROIDERED).triangle(tuple(reversed(tri)),((.5,.5),(0,0),(1,1)),(1,.95,.64,1))


def estate_keep(level):
    """Original replaceable keep of the reference sandstone estate: stepped
    rectilinear floors above paired round battered towers, tall pointed
    gate, ivory interlace and projecting dark timber balconies. The top
    foundation belongs to the immutable court, so account receipts keep
    changing ONLY the keep's model and not the hillside or economy."""
    stage=level
    level=5
    a=Palace(235209+level)
    w=8.30+.20*level;d=5.75+.17*level
    podium=.26;h=4.75+.21*level
    z=-.88;front=z+d*.5
    a.box(STONE,(0,.13,z),(w+.38,.26,d+.38),ASHLAR)
    estate_masonry_basalt_heel(a,0,z,w+.38,d+.38,.53,3.2)
    for j in range(2):
        step=.13*(j+1)
        a.box(ROOF,(0,step*.5,front+.62-j*.28),(3.60,step,.31),AGED)
    fortress_wall(a,0,z-d*.5,w,h,podium,sign=-1,th=.53)
    for side in (-1,1):
        fortress_wall(a,side*w*.5,z,d,h,podium,axis=1,sign=side,th=.53)
    doorway=2.58+.065*level
    recessed_wall(a,0,front,w,h,podium,doorway,2.12+.065*level,1.15+.05*level)
    carved_arch_surround(a,0,front+.115,podium,doorway,2.12+.065*level,1.15+.05*level)
    pointed_portal(a,0,front-.39,podium+.08,doorway-.21,2.09+.065*level,1.10+.05*level,.54,True)
    a.box(MORTAR,(0,podium+h*.5,z-.83),(w-.92,h-.18,d-1.76),AGED)
    # The broad real arch surround is surrounded by rectangular inset
    # ivory geometric panels, following the reference portal.
    for sx in (-1,1):
        for v in range(3):
            xx=sx*(doorway*.5+.89+v*.28)
            pz=front+.24
            for k in range(5):
                yy=podium+.44+k*.46
                # Repeating stone diamonds give relief instead of a new texture.
                rr=.112
                pipe(a.m(ESTATE_CARVED),[(xx-rr,yy,pz),(xx,yy+rr,pz),(xx+rr,yy,pz),(xx,yy-rr,pz),(xx-rr,yy,pz)],.018,(1,.96,.87,1),4)
    estate_carved_frieze(a,0,front+.14,w*.82,podium+h-.21,height=.35)
    for sx in (-1,1):
        estate_carved_frieze(a,sx*(w*.5+.29),z,d,podium+h-.21,axis=1,sign=sx,height=.35)
    a.box(ROOF,(0,podium+h+.08,z),(w+.12,.16,d+.12),ASHLAR)
    stone_parapet(a,0,z,w,d,podium+h)
    # Towers frame the gate with dark basal courses and restrained ivory
    # relief ring directly below the stone parapet.
    tower_h=podium+h+.73+level*.08
    r=1.55+.052*level
    for sx in (-1,1):
        tx=sx*(w*.50-.05);tz=front-.12
        cylindrical_bastion(a,tx,tz,r,tower_h)
        for row in range(3):
            rr=r*(1.105-.024*row);segments=max(18,round(tau*r/.53))
            for j in range(segments):
                q=tau*(j+.50*(row%2))/segments+.006;p=q+tau/segments-.012
                sh=a.rng.uniform(.41,.55)
                a.m(MORTAR).quad((tx+rr*cos(q),.025+row*.19,tz+rr*sin(q)),(tx+rr*cos(q),.185+row*.19,tz+rr*sin(q)),(tx+rr*cos(p),.185+row*.19,tz+rr*sin(p)),(tx+rr*cos(p),.025+row*.19,tz+rr*sin(p)),(sh,sh,sh*.95,1))
        a.lathe(MORTAR,tx,tz,.10,[(0,r*1.17),(.15,r*1.17),(.27,r*1.10)],(.49,.47,.44,1),32)
        for j in range(32):
            t=j*tau/32.;u=(j+1)*tau/32.;m=(t+u)*.5;rr=r*.98
            yy=tower_h-.55
            def pos(q,h):return(tx+rr*cos(q),yy+h,tz+rr*sin(q))
            pipe(a.m(ESTATE_CARVED),[pos(t,0),pos(m,.13),pos(u,0),pos(m,-.13),pos(t,0)],.017,(1,.97,.89,1),4)
        estate_heraldry(a,tx,tz+r+.14,podium+1.01,.95,2.82)
        for zz in [z-d*.26,z+d*.24]:a.side_window(sx*(w*.5+.08),zz,podium+1.40,.68,1.43,sx)
    if stage==1:
        # The same lower facade openings, but no unreal upper rooms.
        for sx in (-1,1):
            for k in range(2):
                xx=sx*(1.25+k*.83)
                a.archway(xx,front+.13,podium+h-1.59,.48,.77,.30,.17,closed=True)
        estate_flag(a,0,z-.35,podium+h+.16)
        return a.finish()
    uw=w*.75;ud=d*.72;uy=podium+h+.28;uh=2.62+.16*level;uz=z-.75
    a.box(MORTAR,(0,uy+uh*.5,uz),(uw,uh,ud),AGED)
    for sx in (-1,1):
        fortress_wall(a,sx*uw*.5,uz,ud,uh,uy,axis=1,sign=sx,th=.30)
        fortress_wall(a,0,uz+sx*ud*.5,uw,uh,uy,sign=sx,th=.30)
        estate_carved_frieze(a,sx*(uw*.5+.23),uz,ud,uy+uh-.18,axis=1,sign=sx,height=.27)
        # Tall side windows composed of stone arch and timber lattice.
        for zz in [uz-ud*.22,uz+ud*.22]:
            a.side_window(sx*(uw*.5+.24),zz,uy+.48,.55,1.16,sx)
    timber_gallery(a,0,uz+ud*.5+.19,uy+.56,uw*.82,1.64)
    estate_carved_frieze(a,0,uz+ud*.5+.235,uw,uy+uh-.17,height=.31)
    for j in range(7):
        xx=-uw*.34+j*uw*.68/6
        a.box(STONE,(xx,uy+.17,uz+ud*.5+.22),(.27,.31,.53),ASHLAR)
    stone_parapet(a,0,uz,uw,ud,uy+uh)
    for sx in (-1,1):
        for k in range(2):
            xx=sx*(1.25+k*.83)
            a.archway(xx,front+.13,podium+h-1.59,.48,.77,.30,.17,closed=True)
        a.archway(sx*uw*.45,uz+ud*.5+.17,uy+.51,.37,1.15,.30,.15,closed=True)
    # Later tiers add the highest crenellated audience floor and gradually
    # extend its width/height. Remain a single coherent reference skyline;
    # no extra alien roof domes, pinnacles or disconnected towers.
    top_y=uy+uh+.16
    flag_z=uz-.25
    if stage>=3:
        rw=uw*(.68+level*.016);rd=ud*.72;ry=uy+uh+.23;rh=1.72+.14*level;rz=uz-.34
        a.box(MORTAR,(0,ry+rh*.5,rz),(rw,rh,rd),AGED)
        for sx in (-1,1):
            fortress_wall(a,sx*rw*.5,rz,rd,rh,ry,axis=1,sign=sx,th=.26)
            fortress_wall(a,0,rz+sx*rd*.5,rw,rh,ry,sign=sx,th=.26)
            estate_carved_frieze(a,sx*(rw*.5+.19),rz,rd,ry+rh-.16,axis=1,sign=sx,height=.24)
            a.side_window(sx*(rw*.5+.23),rz,ry+.36,.56,.98,sx)
        timber_gallery(a,0,rz+rd*.5+.17,ry+.31,rw*.81,1.12+.045*level)
        estate_carved_frieze(a,0,rz+rd*.5+.21,rw,ry+rh-.17,height=.25)
        stone_parapet(a,0,rz,rw,rd,ry+rh)
        top_y=ry+rh+.18;flag_z=rz-.20
    estate_flag(a,0,flag_z,top_y)
    return a.finish()

def workbench(a,x,z,material=WOOD,w=2.3):
    # Front working face aligns with the live worker's +Z starting side.
    a.box(material,(x,.99,z),(w,.14,.75),DARK_CEDAR if material==WOOD else ASHLAR)
    for dx in (-w*.38,w*.38):
        a.box(WOOD,(x+dx,.52,z),(.19,.85,.61),DARK_CEDAR)


def estate_marble_hall(a,x,z):
    """Pale, open two-bay finishing hall with polished marble inventory.
    An artisan cuts and burnishes slabs on the unobstructed apron, not
    inside a dark, indistinguishable shed. No local resource generation."""
    w,d=5.7,4.6
    a.box(MARBLE,(x,.08,z),(w+.34,.16,d+.36),(.91,.92,.91,1))
    a.box(MORTAR,(x,1.45,z-d*.5),(w,2.68,.32),AGED)
    for side in (-1,1):
        fortress_wall(a,x+side*w*.5,z,d,2.66,.1,1,side,.28)
    for xx in (x-w*.5+.23,x,x+w*.5-.23):
        a.column(xx,z+d*.5,.12,2.69,.20)
        a.box(MARBLE,(xx,.23,z+d*.5),(.61,.27,.61),(.89,.94,.94,1))
        a.box(MARBLE,(xx,2.87,z+d*.5),(.62,.19,.60),ASHLAR)
    for xx in (x-w*.25,x+w*.25):
        pointed_portal(a,xx,z+d*.5+.08,.18,1.85,1.65,.65,.25,False,2.88)
    a.box(MARBLE,(x,2.99,z),(w+.42,.19,d+.44),(.98,.99,.96,1))
    a.box(ROOF,(x,3.15,z),(w+.27,.15,d+.24),ASHLAR)
    a.box(MARBLE,(x,3.26,z+d*.5+.15),(w+.36,.16,.30),(.92,.95,.94,1))
    # Distinct material stock: tall thin sawed pieces against the far wall,
    # stacked white marble plates and tiles at separate ends of the hall.
    for j in range(5):
        a.box(MARBLE,(x-2.05+j*.25,.94,z-1.63),(.17,1.66,1.04),(.94,.94,.91,1))
    for j in range(5):
        a.box(MARBLE,(x+1.87,.23+j*.15,z-1.37),(1.15,.13,1.24),(.94,.96,.96,1))
    for j in range(3):
        a.box(MARBLE,(x-1.95,.33+j*.42,z+.40),(.99,.39,.97),(.90,.92,.91,1))
    # Worker stands on clear stone apron and actually reaches the slab.
    workbench(a,x,z+2.93,MARBLE,2.18)
    a.box(MARBLE,(x+.27,1.10,z+2.93),(1.16,.10,.51),(.94,.96,.94,1))
    for i in range(3):a.box(MARBLE,(x+1.95+i*.31,.14,z+2.90),(.27,.25,.66),ASHLAR)


def _estate_rock_wedge(a,x,z,w,d,h,y=0,tint=(.85,.82,.77,1),top_scale=.72):
    """Angular bedrock with sloping strata and fractured facets, UVs in
    world metres. The irregular profile is real mesh, not a rock billboard."""
    from math import sqrt
    rng=a.rng
    sides=9
    phase=rng.uniform(0,tau)
    # Offset every layer rather than just shrinking a round boulder.
    outline=[(cos(tau*k/sides)*rng.uniform(.86,1.09),
              sin(tau*k/sides)*rng.uniform(.86,1.09)) for k in range(sides)]
    rings=[]
    for j,(yy,s) in enumerate([(0,.95),(.28,1.),(.43,.90),(.70,.85),(1.,top_scale)]):
        ring=[]
        for k,(u,v) in enumerate(outline):
            shift=.09*sin(k*2.6+j*.8+phase)
            ring.append((x+(u*s+shift+j*.014)*w*.5,
                         y+yy*h+(h*.054*sin(k*2.1+phase+j*.72) if j else 0),
                         z+(v*s+shift-j*.022)*d*.5))
        rings.append(ring)
    m=a.m(MOUNTAIN)
    # Each layer has coherent tint; alternating narrow faces read as bedding.
    for row in range(len(rings)-1):
        for k in range(sides):
            q=(k+1)%sides
            p= rings[row][k],rings[row+1][k],rings[row+1][q],rings[row][q]
            factor=(.94, .83, 1., .91)[row]*rng.uniform(.91,1.08)
            c=tuple(min(1,v*factor) for v in tint[:3])+(1,)
            # Stable UV based on dominant horizontal direction; no texture
            # stretched across individual faces or uniformly painted seams.
            ux=abs(p[3][0]-p[0][0])>=abs(p[3][2]-p[0][2])
            uv=[((v[0] if ux else v[2])*.67,v[1]*.67) for v in p]
            m.quad(*p,c,uv)
    summit=(x+.065*w,y+h*.97,z-.035*d)
    for k in range(sides):
        p=summit,rings[-1][(k+1)%sides],rings[-1][k]
        m.triangle(p,[(v[0]*.67,v[2]*.67) for v in p],tint)


def _estate_hoist(a,x,z,base,top,span=1.8,depth=1.55):
    """Four square timber legs with genuine lattice bracing and rope
    winding pulley, using aged acacia shared across the village."""
    half=span*.5; hd=depth*.5
    for s in (-1,1):
        for t in (-1,1):
            # Hewn tapering uprights and their footings.
            foot=(x+s*half,base,z+t*hd)
            crown=(x+s*half*.56,top,z+t*hd*.56)
            a.box(STONE,(foot[0],base+.075,foot[2]),(.40,.15,.42),AGED)
            a.beam((foot[0],base+.12,foot[2]),crown,.13)
        # Long diagonals brace the shaft frame without blocking the front.
        a.beam((x+s*half,base+.25,z-hd),(x+s*half*.63,top-.25,z+hd*.62),.085)
        a.beam((x+s*half,base+.25,z+hd),(x+s*half*.63,top-.25,z-hd*.62),.085)
        a.beam((x+s*half,base+.27,z-hd),(x+s*half,base+.27,z+hd),.087)
    for t in (-1,1):
        a.beam((x-half*.66,top-.12,z+t*hd*.60),(x+half*.66,top-.12,z+t*hd*.60),.139)
    a.beam((x-half*.90,top+.015,z),(x+half*.90,top+.015,z),.13)
    # Pulley wheel lies in the vertical plane; central spindle, spokes, cable.
    cy=top-.42
    for k in range(16):
        t=tau*k/16;q=tau*(k+1)/16
        u=(x,cy+.35*cos(t),z+.35*sin(t))
        v=(x,cy+.35*cos(q),z+.35*sin(q))
        a.beam(u,v,.044)
        if k%2==0:a.beam((x,cy,z),u,.027)
    a.beam((x-half*.63,cy,z),(x+half*.63,cy,z),.083)
    pipe(a.m(WOOD),[(x,cy+.26,z+.23),(x,cy,z+.35),(x,base+.36,z+.35)],.026,(.73,.58,.36,1),7)


def estate_stone_yard(a,x,z):
    """Open-air quarry: a limestone extraction face, separated battered stone
    terraces, working derrick and real inventory rather than a repeated shed."""
    a.box(GROUND,(x,.06,z),(6.2,.12,4.9),(.78,.70,.57,1))
    # Behind the worker: an exposed cut face with asymmetric bench courses;
    # rough angular blasted edges break the horizontal hand-hewn ledges.
    for j in range(5):
        xx=x-2.37+j*1.12
        _estate_rock_wedge(a,xx,z-1.78,1.38,1.35,1.0+a.rng.random()*.4,0,
                           (.98,.96,.86,1),.87)
    for j in range(4):
        xx=x-2.08+j*1.20
        _estate_rock_wedge(a,xx,z-2.02,1.44,1.02,.82+a.rng.random()*.25,1.0,
                           (.96,.92,.83,1),.71)
    # Layered ledges and cut scars are uneven relief on the quarry's exposed
    # face. Narrow cuts imply extracted blocks, with no perfectly tiled cliff.
    for j in range(8):
        xx=x-2.6+j*.66
        hh=.45+a.rng.random()*.35
        a.box(STONE,(xx,hh*.5,z-1.05+a.rng.uniform(-.10,.12)),
              (.58,hh,.54),(.93,.88,.79,1))
    # A traditional timber lifting frame loaded onto stone footings: upright,
    # rope wheel, angled boom and counter-braces. Keep worker's central apron free.
    _estate_hoist(a,x+1.98,z-.63,.14,3.32,1.42,1.12)
    a.beam((x+1.98,3.28,z-.63),(x+.95,2.88,z+.33),.112)
    pipe(a.m(WOOD),[(x+.95,2.86,z+.33),(x+.95,1.20,z+.33)],.021,(.71,.55,.32,1),6)
    # Squared stone and slab stock; each individual block has beveled faces.
    for j in range(6):
        xx=x-2.47+(j%2)*.84; zz=z-.62+(j//2%2)*.86
        a.box(STONE,(xx,.33+(j//4)*.57,zz),(.76,.53,.73),
              (.98-a.rng.random()*.09,.92,.82,1))
    for i in range(4):
        a.box(STONE,(x+2.02,.20+i*.16,z+.55),(1.04,.15,.74),(.92,.86,.76,1))
    workbench(a,x,z+1.25,WOOD,2.0)
    for j in range(3):
        a.box(STONE,(x-.55+j*.52,1.12,z+1.25),(.38,.16,.36),AGED)
    # Stone chisel, wooden mallet, and rough chips around the slab yard.
    a.beam((x+.50,1.225,z+1.04),(x+.82,1.225,z+1.14),.032)
    a.box(WOOD,(x+.82,1.26,z+1.14),(.13,.11,.18),DARK_CEDAR)
    for j in range(15):
        ang=j*2.399;r=.31+(j%5)*.085
        _estate_rock_wedge(a,x+2.13+r*cos(ang),z+1.56+r*sin(ang),
                           .16+(j%3)*.055,.16,.13+(j%2)*.06,0,(.93,.85,.70,1),.66)


def estate_timber_shed(a,x,z):
    """Wide airy carpentry barn, visible gabled reed/wood roof, open
    timber-framed sides, stacked logs and sawbucks. No masonry arch hall."""
    w,d=6.1,4.7
    a.box(ROOF,(x,.075,z),(w+.16,.15,d+.16),AGED)
    for xx in (x-w*.5+.15,x,x+w*.5-.15):
        for zz in (z-d*.5+.14,z+d*.5-.14):
            a.box(STONE,(xx,.20,zz),(.48,.39,.48),AGED)
            a.beam((xx,.36,zz),(xx,2.30,zz),.12)
    for side in (-1,1):
        xx=x+side*(w*.5-.11)
        for zz in (z-d*.5+.14,z+d*.5-.14):
            a.beam((xx,1.56,zz),(x+side*(w*.5-.78),2.29,zz),.064)
        a.beam((xx,2.28,z-d*.54),(xx,2.28,z+d*.54),.13)
    # Long ridge front-to-back; individually laid angled roof planks with
    # true gable depth and visible rafter ends.
    for k in range(12):
        zz=z-d*.58+k*d*1.16/11
        for side in (-1,1):a.beam((x,3.35,zz),(x+side*w*.56,2.24,zz),.091)
    for side in (-1,1):
        for j in range(10):
            zz=z-d*.57+j*d*1.14/10
            z2=zz+d*1.14/10-.019
            pts=[(x,3.39,zz),(x+side*w*.56,2.28,zz),(x+side*w*.56,2.28,z2),(x,3.39,z2)]
            if side>0:pts.reverse()
            a.m(WOOD).quad(*pts,(.71,.59,.43,1))
            a.m(WOOD).quad(*reversed([(xx,y-.075,zz) for xx,y,zz in pts]),(.56,.45,.33,1))
    a.beam((x,3.43,z-d*.59),(x,3.43,z+d*.59),.091)
    for i in range(12):
        xx=x-2.25+(i%4)*.37;yy=.25+(i//4)*.31
        a.beam((xx,yy,z-1.85),(xx+.10,yy,z+.28),.15)
    for i in range(5):
        a.box(WOOD,(x+1.75,.20+i*.13,z-.80),(1.25,.12,2.30),(.79,.65,.48,1))
    workbench(a,x,z+2.43,WOOD,2.4)
    a.box(WOOD,(x,1.12,z+2.43),(1.60,.11,.43),(.72,.56,.36,1))
    # Low trestle outside the working reach, indicating actual timber work.
    for xx in (x-2.08,x-1.31):
        a.beam((xx-.24,.15,z+1.57),(xx+.24,.88,z+1.57),.065)
        a.beam((xx+.24,.15,z+1.57),(xx-.24,.88,z+1.57),.065)
    a.beam((x-2.20,.92,z+1.57),(x-1.10,.92,z+1.57),.105)


def estate_fractured_outcrop(a,x,z,width,height,depth,seed_scale=1):
    """A connected low-sided fractured rock mass cut by irregular bedding,
    not a heap of smooth round primitives. The mine's geometry uses the
    same photographic rock PBR already on the surrounding mountains."""
    n=12;rows=[(0,1.0),(.27,.96),(.48,.82),(.70,.68),(.88,.41),(1.0,.13)]
    rings=[];phase=a.rng.uniform(0,tau)
    for j,(y,r) in enumerate(rows):
        ring=[]
        for k in range(n):
            t=tau*k/n;rr=r*(1+.14*sin(t*4+phase)+.09*sin(t*7+j*.74))
            yy=max(.025,height*y+(.14*sin(t*3+j*1.5+phase) if j else 0))
            ring.append((x+width*rr*cos(t)/2,yy,z+depth*rr*sin(t)/2))
        rings.append(ring)
    mesh=a.m(MOUNTAIN)
    for j in range(len(rings)-1):
        for k in range(n):
            sh=a.rng.uniform(.72,.99);c=(sh*.99,sh*.94,sh*.86,1)
            q=(k+1)%n
            mesh.quad(rings[j][k],rings[j+1][k],rings[j+1][q],rings[j][q],c)
    for k in range(n):
        mesh.triangle(((x,height,z),rings[-1][(k+1)%n],rings[-1][k]),((.5,.5),(0,0),(1,0)),(.87,.83,.77,1))


def estate_gold_mine(a,x,z):
    """Rock-cut tunnel with true opening and a large fractured crag rising
    over it. Timber posts, side walls, roof and floor extend well inside
    the mountain; mining railway runs beneath an authentic winding frame."""
    # Rock wedges create a connected layered mass. Their dimensions leave
    # the central corridor (+Z entrance to deep interior at z-2.65) clear.
    for xx,zz,w,d,h,c in [
       (-2.71,-.50,2.95,4.47,3.25,(.87,.84,.78,1)),
       (2.62,-.68,2.95,4.40,3.60,(.83,.80,.76,1)),
       (-2.29,-1.82,2.78,2.42,3.86,(.82,.79,.75,1)),
       (2.11,-1.77,2.62,2.57,3.90,(.88,.84,.78,1)),
       (.00,-2.97,4.46,.84,3.29,(.81,.77,.72,1))]:
        _estate_rock_wedge(a,x+xx,z+zz,w,d,h,0,c,.68)
    # Bridging strata are lifted above the tunnel, not intersected with its
    # open mouth. Central cap reaches the head-frame foundation.
    _estate_rock_wedge(a,x-.29,z-.77,4.38,3.56,1.67,2.14,(.91,.87,.81,1),.76)
    _estate_rock_wedge(a,x+.62,z-1.61,3.14,2.65,.72,3.16,(.88,.83,.76,1),.82)
    for xx,zz,w,d,h in [(-3.02,.82,1.04,1.38,.76),(2.97,.97,1.29,1.22,.99),
                         (-2.15,.77,.91,1.34,1.79),(2.07,.57,1.04,1.44,1.91)]:
        _estate_rock_wedge(a,x+xx,z+zz,w,d,h,0,(.90,.85,.78,1),.71)
    # Tunnel passage extends 3.52 m into the mountain; the only back wall is
    # at z-2.72. There is no black board directly behind the doorway.
    a.box(GROUND,(x,.035,z-.58),(2.10,.075,4.33),(.40,.36,.30,1))
    for side in (-1,1):
        a.box(MOUNTAIN,(x+side*1.17,1.01,z-.87),(.26,2.04,3.57),(.46,.42,.37,1))
    a.box(MOUNTAIN,(x,2.15,z-.87),(2.45,.27,3.53),(.46,.43,.40,1))
    a.box(MOUNTAIN,(x,1.01,z-2.72),(2.08,2.04,.17),(.18,.17,.15,1))
    # Three visibly receding portals with cross braces and long galleries.
    for i,zz in enumerate((.88,-.27,-1.53)):
        shade=(.75-.12*i,.60-.09*i,.43-.06*i,1)
        for s in (-1,1):
            a.box(WOOD,(x+s*1.07,1.02,z+zz),(.24,2.04,.31),shade)
            a.beam((x+s*1.10,1.43,z+zz),(x+s*.65,1.98,z+zz),.105)
        a.box(WOOD,(x,2.065,z+zz),(2.48,.25,.34),shade)
    for s in (-1,1):
        a.beam((x+s*1.06,1.94,z+1.0),(x+s*1.06,1.94,z-2.45),.105)
        a.beam((x+s*1.09,.23,z+.93),(x+s*1.09,.23,z-2.31),.060)
    # Small caged oil lamp hangs on the outer jamb, with a warm wick instead
    # of a huge artificial emissive surface or new realtime lights.
    lx=x-.81;lz=z+.99
    a.beam((lx-.21,1.67,lz),(lx,1.67,lz+.12),.026)
    a.box(WOOD,(lx,1.48,lz+.1),(.20,.05,.20),(.41,.35,.26,1))
    a.box(GOLD,(lx,1.58,lz+.1),(.075,.13,.074),(.98,.72,.29,1))
    for xx in (-.08,.08):
        for zz in (-.07,.07):a.beam((lx+xx,1.48,lz+.1+zz),(lx+xx,1.67,lz+.1+zz),.016)
    a.box(WOOD,(lx,1.69,lz+.1),(.19,.065,.19),(.40,.32,.22,1))
    # Headframe on a level timber sill keyed into the rock. Broad legs and
    # angled cross bracing clearly read against the sky.
    a.box(WOOD,(x,3.84,z-1.50),(2.60,.20,2.25),DARK_CEDAR)
    _estate_hoist(a,x,z-1.50,3.95,6.30,2.14,1.76)
    # Parallel rail bars stretch out of the mouth into clear ore-loading
    # apron. Weathered dark bars atop regularly spaced wooden sleepers.
    for dx in (-.47,.47):
        a.box(WOOD,(x+dx,.109,z+.12),(.065,.075,6.30),(.31,.29,.26,1))
    for i in range(15):
        a.box(WOOD,(x,.049,z-2.90+i*.43),(1.27,.10,.14),(.61,.50,.37,1))
    # Cart: visible separate tapered planked bin, axle and wheel hubs,
    # openings inside the rim, ore load and weathered iron/wood colors.
    cz=z+2.23
    for side in (-1,1):
        for j in range(3):
            yy=.40+j*.12
            a.box(WOOD,(x+side*(.40+j*.058),yy,cz),(.095,.115,.89+j*.09),
                  (.65,.52,.38,1))
            a.box(WOOD,(x,yy,cz+side*(.39+j*.045)),(.86+j*.11,.115,.09),
                  (.66,.54,.39,1))
        for j in (-.29,.29):
            for k in range(12):
                t=k*tau/12.;q=(k+1)*tau/12.
                p=(x+side*.56,.20+.17*cos(t),cz+j+.17*sin(t))
                qpt=(x+side*.56,.20+.17*cos(q),cz+j+.17*sin(q))
                a.beam(p,qpt,.039)
                if k%3==0:a.beam((x+side*.56,.20,cz+j),p,.025)
            a.box(WOOD,(x+side*.59,.20,cz+j),(.15,.13,.13),DARK_CEDAR)
    for zz in (-.29,.29):
        a.beam((x-.62,.20,cz+zz),(x+.62,.20,cz+zz),.057)
    a.box(WOOD,(x,.33,cz),(.91,.10,.90),DARK_CEDAR)
    for j in range(8):
        _estate_rock_wedge(a,x-.30+(j%4)*.20,cz-.22+(j//4)*.32,
                           .27,.28,.22,.51,(.94,.83,.59,1),.70)
    # Rubble low and outside the central walking/worker patch.
    for i in range(13):
        xx=x+1.53+(i%4)*.29;zz=z+1.13+(i//4)*.31
        _estate_rock_wedge(a,xx,zz,.28+(i%3)*.09,.30,.23+(i%2)*.14,0,
                           (.86,.81,.71,1),.72)


# Heights used by the runtime interactive court and camera targets. Keep
# this geometry/rule map synchronized with private_court.gd's constants.
COURT_LEVEL=2.0
KEEP_LEVEL=5.45
MINE_LEVEL=2.85
WORK_LEVEL=.85

def elevate(a,y,fn,*args,**kwargs):
    """Transform only newly generated triangles, retaining correct normals,
    local UVs and actual geometry. The existing materials remain shared."""
    starts={k:len(m.v) for k,m in a.s.items()}
    fn(a,*args,**kwargs)
    for k,m in a.s.items():
        start=starts.get(k,0)
        for i in range(start,len(m.v)):
            v=m.v[i];m.v[i]=(v[0],v[1]+y,*v[2:])

def terrace_deck(a,cx,cz,w,d,top,base=0.0,parapet=False):
    """Actual inhabited hillside masonry retaining terrace. The riser is a
    dressed structural wall with projecting quoins, corbel ledges and worn
    coping. A continuous deck supplies the exact walking-height datum."""
    h=top-base
    a.box(MORTAR,(cx,base+h*.5-.045,cz),(w-.34,h+.09,d-.34),(.75,.72,.66,1))
    for side in (-1,1):
        z=cz+side*d*.50
        x=cx+side*w*.50
        fortress_wall(a,cx,z-.13*side,w,h,base,axis=0,sign=side,th=.24)
        fortress_wall(a,x-.13*side,cz,d,h,base,axis=1,sign=side,th=.24)
        # Slight projecting toe at foot of rough ashlar, a dressed cap
        # supported by shallow stone corbels at regular masonry bays.
        a.box(STONE,(cx,base+.13,z),(w+.09,.24,.36),AGED)
        a.box(STONE,(x,base+.13,cz),(.36,.24,d+.09),AGED)
        a.box(STONE,(cx,top-.035,z),(w+.16,.16,.46),ASHLAR)
        a.box(STONE,(x,top-.035,cz),(.46,.16,d+.16),ASHLAR)
        for i in range(1,max(2,round(w/2.25))):
            xx=cx-w/2+i*w/max(2,round(w/2.25))
            a.box(STONE,(xx,top-.29,z),(.31,.34,.32),AGED)
        for i in range(1,max(2,round(d/2.25))):
            zz=cz-d/2+i*d/max(2,round(d/2.25))
            a.box(STONE,(x,top-.29,zz),(.32,.34,.31),AGED)
        for xx in (cx-w*.5,cx+w*.5):
            for j in range(max(2,round(h/.42))):
                rh=h/max(2,round(h/.42))
                a.box(STONE,(xx,base+(j+.5)*rh,z),(.38,rh-.02,.38),ASHLAR)
    a.box(ROOF,(cx,top-.065,cz),(w-.32,.13,d-.32),(.87,.82,.74,1))

def estate_stair(a,cx,cz,axis,sign,width,run,low,high,rails=True):
    """Broad communicating staircase with one continuous datum per step.
    cx,cz is the first/low edge; direction sign points up the hill."""
    count=max(4,round((high-low)/.19))
    depth=run/count
    for j in range(count):
        h=(high-low)*(j+1)/count
        advance=(j+.5)*depth
        x,z=(cx+sign*advance,cz) if axis else (cx,cz+sign*advance)
        # Structural rammed/masonry stair core; each exposed stone nosing
        # set independently, instead of an empty floating ramp.
        size=(depth+.025,h,width) if axis else (width,h,depth+.025)
        a.box(MORTAR,(x,low+h*.50,z),size,AGED)
        nosing=(depth+.037,.095,width+.02) if axis else (width+.02,.095,depth+.037)
        a.box(ROOF,(x,low+h-.025,z),nosing,(.89,.84,.76,1))
        for i in range(1,5):
            offset=-width*.5+i*width/5
            xx,zz=(x,z+offset) if axis else (x+offset,z)
            p=(.072,.015,.021) if axis else (.021,.015,.072)
            a.box(MORTAR,(xx,low+h+.023,zz),p,(.62,.59,.54,1))
        if rails:
            for side in (-1,1):
                offset=side*(width*.5+.15)
                xx,zz=(x,z+offset) if axis else (x+offset,z)
                rail_size=(depth+.04,h+.22,.40) if axis else (.40,h+.22,depth+.04)
                a.box(STONE,(xx,low+(h+.22)*.50,zz),rail_size,AGED)
                a.box(MORTAR,(xx,low+h+.28,zz),(depth+.065,.13,.49) if axis else (.49,.13,depth+.065),ASHLAR)
    if rails:
        for side in (-1,1):
            offset=side*(width*.5+.15)
            xx,zz=(cx,cz+offset) if axis else (cx+offset,cz)
            a.box(STONE,(xx,low+.52,zz),(.60,1.04,.60),ASHLAR)
            a.box(MORTAR,(xx,low+1.06,zz),(.69,.16,.69),AGED)

def balustrade(a,x,z,length,y,axis=0):
    # A low sculptured stone railing connects terrace garden and views; unlike
    # an opaque outer wall it allows the upper court to read from the camera.
    a.box(STONE,(x,y+.12,z),(length,.24,.38) if not axis else (.38,.24,length),AGED)
    a.box(STONE,(x,y+.71,z),(length,.17,.40) if not axis else (.40,.17,length),ASHLAR)
    n=max(2,round(length/.78))
    for i in range(n+1):
        u=-length/2+i*length/n
        xx,zz=(x,z+u) if axis else (x+u,z)
        a.box(MORTAR,(xx,y+.44,zz),(.23,.54,.23),AGED)
        a.box(STONE,(xx,y+.26,zz),(.31,.14,.31),ASHLAR)
        a.box(STONE,(xx,y+.63,zz),(.28,.11,.28),ASHLAR)
    for i in (-1,1):
        u=i*length*.50
        xx,zz=(x,z+u) if axis else (x+u,z)
        a.box(STONE,(xx,y+.49,zz),(.44,.98,.44),ASHLAR)
        a.box(MORTAR,(xx,y+1.0,zz),(.54,.12,.54),AGED)

def estate_loggia(a,cx,cz,y,w=5.5,d=2.3):
    """Open fixed cedar-shaded pavilion, free-standing mural gallery where
    the two upper terraces meet. Masonry arches have real open voids."""
    a.box(ROOF,(cx,y+.11,cz),(w+.30,.22,d+.28),ASHLAR)
    n=3
    bay=w/n
    for j in range(n+1):
        x=cx-w/2+j*bay
        for side in (-1,1):
            z=cz+side*d/2
            a.column(x,z,y+.22,2.12,.20)
            a.box(STONE,(x,y+2.40,z),(.52,.24,.54),ASHLAR)
    for j in range(n):
        x=cx-w/2+(j+.5)*bay
        for side in (-1,1):
            z=cz+side*d/2
            pointed_portal(a,x,z,y+.22,bay-.43,1.44,.51,.31,False)
    fortress_wall(a,cx,cz-d*.5,w,1.5,y+.23,sign=-1,th=.36)
    a.box(WOOD,(cx,y+2.60,cz),(w+.50,.22,d+.52),DARK_CEDAR)
    for j in range(9):
        a.beam((cx-w*.53+j*w*1.06/8,y+2.71,cz-d*.68),(cx-w*.53+j*w*1.06/8,y+2.71,cz+d*.68),.075)
    a.box(ROOF,(cx,y+2.83,cz),(w+.76,.18,d+.68),AGED)
    balustrade(a,cx,cz+d*.46,w,y+2.92,0)
    for sx in (-1,1):blue_banner(a,cx+sx*w*.45,cz+d*.50+.12,y+.55,.49,1.22)

def estate_marble_flagstones(a,x,z,w,d,y,accent=False):
    """Large, carefully fitted worn limestone-marble flags, unlike the
    jagged dirt cobbles in the countryside. Shared scanned marble/limestone
    roughness and normals; real visible stone joints, broad warm variations."""
    ny=max(1,round(d/1.14));nx=max(1,round(w/1.16))
    dz=d/ny;dx=w/nx
    for j in range(ny):
        for k in range(nx):
            x0=x-w/2+k*dx+.018;z0=z-d/2+j*dz+.018
            x1=x0+dx-.036;z1=z0+dz-.036
            h=y+.047+a.rng.uniform(0,.014)
            bevel=.020
            sh=a.rng.uniform(.84,.99)
            col=(sh,sh*.91,sh*.76,1)
            # Stone flags with real bevel edges. Texture is the same data-
            # shared marble scan, not a repeated new bitmap.
            mat=MARBLE if (j+k+(1 if accent else 0))%5 else ROOF
            m=a.m(mat)
            q0=(x0+bevel,h,z0+bevel);q1=(x1-bevel,h,z0+bevel)
            q2=(x1-bevel,h,z1-bevel);q3=(x0+bevel,h,z1-bevel)
            m.quad(q0,q3,q2,q1,col)
            ring=[(x0,h-.025,z0),(x1,h-.025,z0),(x1,h-.025,z1),(x0,h-.025,z1)]
            inner=[q0,q1,q2,q3]
            for n in range(4):
                m.quad(ring[n],inner[n],inner[(n+1)%4],ring[(n+1)%4],(sh*.83,sh*.77,sh*.64,1))


def estate_mosaic(a,x,z,y,size=5.7):
    """Flush laid eight-point stone mosaic. Independent physical colored
    marble pieces form inlaid geometric lines, contrast, and a broad square
    frame, without new texture or a decorative photo plane."""
    Y=y+.072
    r=size*.5
    pale=(.97,.91,.78,1);ochre=(.62,.40,.17,1);dark=(.40,.39,.35,1);amber=(.85,.64,.30,1)
    m=a.m(MARBLE)
    def p(u,v,off=0):return(x+u,Y+off,z+v)
    def quad(u,v,w,t,col,off=0):
        m.quad(p(u,v,off),p(u,t,off),p(w,t,off),p(w,v,off),col)
    quad(-r,-r,r,r,pale)
    # Thin dark double border and striped matching stone edge.
    for i,(s1,s2,col) in enumerate([(.97,.92,dark),(.90,.85,ochre),(.83,.80,amber)]):
        R=r*s1;N=r*s2;hh=.004+i*.001
        quad(-R,-R,R,-N,col,hh);quad(-R,N,R,R,col,hh)
        quad(-R,-N,-N,N,col,hh);quad(N,-N,R,N,col,hh)
    def star_point(i,rad,inner):
        t=i*pi/8
        rr=rad if i%2==0 else rad*inner
        return p(rr*cos(t),rr*sin(t),.008)
    # Layered thin strips meeting at real stone joins.
    for j in range(16):
        s=(j+1)%16
        # clockwise in XZ gives +Y normal (CCW seen from +Y)
        m.triangle((p(0,0,.007),star_point(s,r*.76,.57),star_point(j,r*.76,.57)),((.5,.5),(1,0),(0,1)),ochre if j%4<2 else amber)
        for inner,outer,col in [(r*.72,r*.79,dark),(r*.64,r*.70,pale),(r*.39,r*.43,dark)]:
            m.quad(star_point(j,inner,.57),star_point(s,inner,.57),star_point(s,outer,.57),star_point(j,outer,.57),col)
    # Central small medallion and corner carved stone diamonds.
    for i in range(8):
        t=i*pi/4;u=(i+1)*pi/4
        m.triangle((p(0,0,.013),p(r*.23*cos(u),r*.23*sin(u),.013),p(r*.23*cos(t),r*.23*sin(t),.013)),((.5,.5),(1,0),(0,1)),pale if i%2 else dark)
    for sx in (-1,1):
        for sz in (-1,1):
            xx=sx*r*.61;zz=sz*r*.61;rr=r*.125
            m.quad(p(xx,zz-rr,.01),p(xx-rr,zz,.01),p(xx,zz+rr,.01),p(xx+rr,zz,.01),dark)
            rr*=.61
            m.quad(p(xx,zz-rr,.013),p(xx-rr,zz,.013),p(xx,zz+rr,.013),p(xx+rr,zz,.013),amber)


def estate_border_paving(a,x,z,w,d,y):
    """A narrow inlaid ochre/dark stone continuous trim, matching the
    decorative star floor without its geometry sprawling across pathways."""
    mat=a.m(MARBLE)
    for sx in (-1,1):
        for dep in (.04,.13):
            xx=x+sx*(w/2-dep)
            z0=z-d/2;z1=z+d/2
            mat.quad((xx-.035,y+.071,z0),(xx-.035,y+.071,z1),(xx+.035,y+.071,z1),(xx+.035,y+.071,z0),(.47,.38,.27,1))
        for dep in (.04,.13):
            zz=z+sx*(d/2-dep)
            x0=x-w/2;x1=x+w/2
            mat.quad((x0,y+.071,zz-.035),(x0,y+.071,zz+.035),(x1,y+.071,zz+.035),(x1,y+.071,zz-.035),(.47,.38,.27,1))


def estate_coping(a,x,z,length,y,axis=0):
    """Low crenellated sandstone garden boundary yielding a much stronger
    historic terrace silhouette than a column balustrade. Short enough for
    a clear view and selectable objects behind it."""
    a.box(MORTAR,(x,y+.20,z),(length,.40,.34) if not axis else (.34,.40,length),AGED)
    a.box(STONE,(x,y+.38,z),(length+.07,.16,.45) if not axis else (.45,.16,length+.07),ASHLAR)
    n=max(1,round(length/.69))
    for k in range(n):
        u=-length/2+(k+.5)*length/n
        xx=x+u if not axis else x;zz=z if not axis else z+u
        a.box(STONE,(xx,y+.66,zz),(length/n*.56,.38,.43) if not axis else (.43,.38,length/n*.56),ASHLAR)
    for s in (-1,1):
        u=s*length/2
        xx=x+u if not axis else x;zz=z if not axis else z+u
        a.box(STONE,(xx,y+.46,zz),(.52,.92,.52),ASHLAR)
        a.box(MORTAR,(xx,y+.96,zz),(.63,.13,.63),AGED)


def estate_shallow_bastion(a,x,z,y,r=.88,h=1.25):
    """Low rounded stair-side end tower in the reference retaining wall."""
    elevate(a,y,cylindrical_bastion,x,z,r,h)


def estate_fountain_stonework(a,x,z):
    """Carved octagonal pool with warm stepped foot, patterned panelled
    coping, small dish/pedestal. Moving water supplied by the runtime shader."""
    # Eight-sided perimeter and actual open basin.
    a.lathe(MARBLE,x,z,0,[(0,0),(0,2.00),(.09,2.00),(.15,1.91),(.19,1.91),(.19,0)],(.87,.77,.61,1),8)
    a.lathe(STONE,x,z,.18,[(0,1.90),(.12,1.82),(.52,1.82),(.60,1.86),(.63,1.86),(.63,1.60),(.10,1.60),(.06,1.53)],(.98,.90,.72,1),8)
    for i in range(8):
        t=tau*i/8;p=tau*(i+1)/8;mid=(t+p)*.5;rr=1.82*cos(pi/8)+.045
        # Low relief patterned side inlaid warm ochre panel.
        center=(x+rr*cos(mid),.47,z+rr*sin(mid))
        side=(-sin(mid),0,cos(mid));normal=(cos(mid),0,sin(mid))
        def q(u,v):return(center[0]+side[0]*u+normal[0]*.027,center[1]+v,center[2]+side[2]*u+normal[2]*.027)
        pipe(a.m(ESTATE_CARVED),[q(-.49,0),q(0,.15),q(.49,0),q(0,-.15),q(-.49,0)],.021,(1,.96,.87,1),4)
        pipe(a.m(MORTAR),[q(-.25,0),q(0,.10),q(.25,0),q(0,-.10),q(-.25,0)],.013,(.58,.48,.35,1),4)
    a.lathe(MARBLE,x,z,.20,[(0,0),(0,.48),(.08,.48),(.13,.34),(.20,.24),(.37,.22),(.46,.27),(.52,.24),(.80,.16),(.85,.31),(.91,.38),(.98,.39),(1.03,.30),(1.03,.24),(1.00,.17),(.94,.13),(1.36,.08),(1.42,.035),(1.42,0)],(.97,.89,.72,1),24)


def estate_courtyard_house(a,x,z,w=5.5,d=4.1,h=2.78):
    """Modest real crenellated sandstone house, front stair, deep arched
    timber gate and shaded timber porch; matched to same keep stone language."""
    base=.19
    a.box(MARBLE,(x,.085,z),(w+.40,.17,d+.40),(.87,.80,.64,1))
    a.box(MORTAR,(x,base+h*.5,z-.55),(w-.28,h,d-1.10),AGED)
    fortress_wall(a,x,z-d/2,w,h,base,sign=-1,th=.32)
    for sx in (-1,1):fortress_wall(a,x+sx*w/2,z,d,h,base,axis=1,sign=sx,th=.29)
    front=z+d/2
    recessed_wall(a,x,front,w,h,base,1.06,1.25,.40)
    estate_masonry_basalt_heel(a,x,z,w,d,.43,1.30)
    for sx in (-1,1):
        xx=x+sx*w*.30
        a.archway(xx,front+.23,base+.85,.41,.58,.25,.16,closed=True)
        a.side_window(x+sx*(w*.5+.21),z,base+.92,.46,.92,sx)
        estate_carved_frieze(a,x+sx*(w*.5+.24),z,d,base+h-.15,axis=1,sign=sx,height=.22)
    estate_carved_frieze(a,x,front+.21,w,base+h-.15,height=.22)
    a.box(ROOF,(x,base+h+.07,z),(w+.12,.14,d+.12),ASHLAR)
    stone_parapet(a,x,z,w,d,base+h,merlon=.32)
    for i in range(3):
        hh=.06*(i+1)
        a.box(ROOF,(x,hh*.5,front+.80-.26*i),(1.68,hh,.30),ASHLAR)
    # Slatted real wooden shade on two stone-footed uprights.
    for sx in (-1,1):
        xx=x+sx*1.12;zz=front+1.42
        a.box(STONE,(xx,.13,zz),(.35,.26,.35),AGED)
        a.beam((xx,.25,zz),(xx,2.12,zz),.093)
        a.beam((xx,2.12,zz),(xx,2.26,front-.03),.075)
    a.beam((x-1.38,2.11,front+1.42),(x+1.38,2.11,front+1.42),.091)
    for k in range(12):
        xx=x-1.37+2.74*k/11
        a.beam((xx,2.18,front-.13),(xx,2.02,front+1.78),.062)


def estate_court():
    a=Palace(239615)
    # Unchanged authoritative levels and site coordinates, arranged as
    # the reference courtyard: elevated rear keep, open marble terrace,
    # front stair to an inhabited lower stone street, left orchard/farms,
    # rock mine and distinct material work yards on the right.
    terrace_deck(a,0,1.1,31.4,38.4,COURT_LEVEL)
    terrace_deck(a,-3.7,-11.95,19.4,10.9,KEEP_LEVEL,COURT_LEVEL)
    # The enlarged estate occupies natural land beyond the unchanged central
    # terrace: a separate grassy farming holding and four distinct work yards.
    # The narrow raised east walkway connects sites without a giant shared slab.
    terrace_deck(a,22.0,-23.8,13.2,12.8,MINE_LEVEL)
    terrace_deck(a,-26.7,8.15,12.0,19.1,WORK_LEVEL)
    terrace_deck(a,-18.5,8.15,4.4,14.8,WORK_LEVEL)
    terrace_deck(a,19.85,5.1,3.7,42.5,WORK_LEVEL)
    terrace_deck(a,27.5,-12.4,11.7,11.0,WORK_LEVEL)
    terrace_deck(a,28.5,4.7,13.6,11.4,WORK_LEVEL)
    terrace_deck(a,27.5,21.0,12.0,12.0,WORK_LEVEL)
    # Broad grand stairs; the exact court/keep approach datum is preserved.
    estate_stair(a,0,25.15,0,-1,4.65,4.85,.06,COURT_LEVEL)
    estate_stair(a,-3.6,-1.0,0,-1,5.70,5.50,COURT_LEVEL,KEEP_LEVEL)
    estate_stair(a,-18.8,15.2,1,1,2.6,3.14,WORK_LEVEL,COURT_LEVEL)
    estate_stair(a,18.8,7.35,1,-1,2.6,3.14,WORK_LEVEL,COURT_LEVEL)
    estate_stair(a,-25.9,20.15,0,-1,3.4,2.45,0,WORK_LEVEL)
    estate_stair(a,27.2,29.75,0,-1,3.3,2.75,0,WORK_LEVEL)
    estate_stair(a,20.2,-13.7,0,-1,2.7,3.70,WORK_LEVEL,MINE_LEVEL)
    # Ground-to-yard steps behind the marble store and across green gaps.
    estate_stair(a,26.5,-4.6,0,-1,2.6,2.3,0,WORK_LEVEL)
    estate_stair(a,27.6,13.0,0,-1,2.5,2.6,0,WORK_LEVEL)
    # Lower unobstructed gateway and matching crenellated retaining edges.
    # The clickable entrance remains here; a tall separate arch no longer
    # stands in front of the main keep and mosaic.
    for sx in (-1,1):
        estate_shallow_bastion(a,sx*2.80,20.05,COURT_LEVEL,.60,1.07)
        estate_shallow_bastion(a,sx*15.45,19.95,COURT_LEVEL,.92,1.42)
        estate_coping(a,sx*9.45,20.13,11.65,COURT_LEVEL)
        for z,length in ([(-.1,24.7),(18.2,2.6)] if sx<0 else [(-2.1,16.2),(14.7,9.6)]):
            estate_coping(a,sx*15.58,z,length,COURT_LEVEL,1)
        # Lower retaining wall facade, gentle shadowed arched niches and
        # occasional warm stone trim echo the upper keep. No fake resources.
        for xx in (sx*5.2,sx*11.4):
            pointed_portal(a,xx,20.30,.16,.66,.83,.35,.16,True)
        estate_carved_frieze(a,sx*9.55,20.34,10.3,COURT_LEVEL-.26,height=.22)
    for xx,length in [(-9.75,5.50),(2.20,5.60)]:
        estate_coping(a,xx,-6.55,length,KEEP_LEVEL)
    estate_coping(a,-13.34,-11.9,10.45,KEEP_LEVEL,1)
    estate_coping(a,5.93,-12.15,10.4,KEEP_LEVEL,1)
    estate_shallow_bastion(a,-12.75,-16.6,KEEP_LEVEL,.68,1.42)
    estate_shallow_bastion(a,5.35,-16.65,KEEP_LEVEL,.66,1.30)
    # Actual large stone flags on raised landings; sparse grass/planter beds
    # add green contrast. Fine marble inlay is flush to the same walkable
    # level, and not an image over the courtyard.
    estate_marble_flagstones(a,-3.7,-7.8,18.6,2.10,KEEP_LEVEL)
    estate_marble_flagstones(a,-11.65,-12.8,2.6,7.95,KEEP_LEVEL)
    estate_marble_flagstones(a,4.50,-12.15,2.30,7.95,KEEP_LEVEL)
    estate_marble_flagstones(a,0,8.75,29.9,22.0,COURT_LEVEL)
    estate_marble_flagstones(a,0,-4.05,29.3,3.5,COURT_LEVEL)
    estate_border_paving(a,0,8.75,29.6,21.7,COURT_LEVEL)
    estate_mosaic(a,0,3.25,COURT_LEVEL,5.65)
    estate_border_paving(a,0,3.25,7.1,7.1,COURT_LEVEL)
    # Green garden/olive seating is now arranged along the edge rather
    # than occupying the center of the reference octagram.
    elevate(a,COURT_LEVEL,olive_planter,-10.65,7.40,1.75)
    elevate(a,COURT_LEVEL,estate_fountain_stonework,8.2,4.6)
    # Arcades and stone-flower planters flank the broad staircase and front
    # corners. Individual beds and foliage stay outside horse/walker lanes.
    for x,z,w,d,hh in [(-10.8,-1.7,3.3,3.4,.38),(-10.8,-5.3,3.3,2.2,.34),(-7.8,-4.5,1.9,2.7,.32),(11.9,5.6,1.8,3,.34),(10.8,11.8,2.3,1.5,.32),(-11.8,11.2,1.8,2.7,.30),(-10.4,14,3.4,1.1,.25),(9.6,14,3.1,1.1,.25),(-13.0,17.0,3.8,2.5,.31),(12.0,17.0,3.4,2.6,.31)]:
        elevate(a,COURT_LEVEL,raised_planter,x,z,w,d,hh)
    for x,z,w,d in [(-8.5,-6.5,3.1,1.6),(1.3,-6.5,2.7,1.6)]:
        elevate(a,KEEP_LEVEL,raised_planter,x,z,w,d,.36)
    # The reference mine is a connected rocky slope and real timber lift
    # instead of an interchangeable hut.
    elevate(a,MINE_LEVEL,estate_gold_mine,22.0,-23.8)
    # Working yards keep their independent factory/worker coordinates.
    # Their distinct silhouettes and inventory remain visually unique.
    elevate(a,WORK_LEVEL,estate_marble_hall,27.5,-12.4)
    elevate(a,WORK_LEVEL,estate_stone_yard,28.5,4.7)
    elevate(a,WORK_LEVEL,estate_timber_shed,27.5,21.0)
    # Narrow stone walk in the green estate rather than one wide tiled yard.
    estate_marble_flagstones(a,19.85,5.1,3.0,41.9,WORK_LEVEL)
    for x,z,w,d in [(24.8,-8.80,5.0,2.3),(25.8,8.0,6.1,2.4),(25.0,25.2,5.2,2.1),(-18.5,8.15,3.30,14.2)]:
        estate_marble_flagstones(a,x,z,w,d,WORK_LEVEL)
    for x,z in [(31.8,-8.5),(33.0,8.3),(32.1,25.2)]:
        elevate(a,WORK_LEVEL,raised_planter,x,z,2.1,1.7,.32)
    # The earth gaps between workshop platforms are planted, not paved.
    for x,z,w,d,h in [(28.3,-4.0,8.0,4.2,.27),(29.6,12.5,8.2,4.2,.26),(-22.0,-2.6,5.2,5.5,.29),(14.0,-21.8,4.6,4.0,.30)]:
        orchard_terrace(a,x,z,w,d,h)
    # Noticeably lush walled farm basins with stone irrigation.
    for z in (3.2,7.2,11.2):
        x0=-25.9
        a.box(GROUND,(x0,WORK_LEVEL+.10,z),(6.0,.16,2.92),(.59,.47,.31,1))
        for side in (-1,1):
            for j in range(5):
                zz=z-1.46+(j+.5)*2.92/5
                a.box(STONE,(x0+side*2.95,WORK_LEVEL+.18,zz),(.19,.31,2.92/5-.025),AGED)
            for j in range(10):
                xx=x0-3.02+(j+.5)*6.04/10
                a.box(STONE,(xx,WORK_LEVEL+.18,z+side*1.43),(6.04/10-.024,.31,.18),ASHLAR)
        for x in (-27.95,-25.9,-23.85):
            a.box(GROUND,(x,WORK_LEVEL+.20,z),(.65,.17,2.63),(.57,.45,.3,1))
    estate_marble_flagstones(a,-31.5,8.0,1.6,17.0,WORK_LEVEL)
    estate_marble_flagstones(a,-22.0,8.0,1.70,17.0,WORK_LEVEL)
    a.box(MORTAR,(-28.94,WORK_LEVEL+.12,8.0),(.49,.24,15.8),AGED)
    for sx in (-1,1):
        a.box(STONE,(-28.94+sx*.22,WORK_LEVEL+.25,8.0),(.10,.19,15.8),ASHLAR)
    for z in (3.2,7.2,11.2):
        a.box(MORTAR,(-27.54,WORK_LEVEL+.13,z+1.57),(2.8,.26,.32),AGED)
    # Lower palm grove and sightline through three sandstone houses. These
    # fixed houses belong to landscape, not a new player/production site.
    for x,z,w,d,hh in [(-11.9,25.9,8.0,8.0,.27),(14.2,29.2,5.8,4.9,.26),(-4.3,35.0,3.2,2.0,.25),(-11,36.4,5.0,2.5,.29),(10.7,37.1,4.8,2.7,.29)]:
        orchard_terrace(a,x,z,w,d,hh)
    estate_marble_flagstones(a,0,28.8,5.5,7.4,0.0)
    estate_marble_flagstones(a,7.5,30.85,10.2,3.4,0.0)
    estate_marble_flagstones(a,-7.8,32.0,11.0,2.5,0.0)
    for x,z,w,d,h in [(-7.1,36.6,5.8,4.2,3.12),(8.2,34.6,5.4,4.1,2.78),(10.8,24.9,5.4,4.2,2.88)]:
        estate_courtyard_house(a,x,z,w,d,h)
    # Countryside trails away from the inhabited lower estate.
    for points in [[(0,25.9),(7,25.8),(15.0,25.85),(21.6,28.7),(27.2,29.75)],[(0,25.9),(-7,24.7),(-14.7,22.1),(-20.8,21.4),(-25.9,20.15)],[(0,31.5),(.2,37),(-.7,43),(1.4,49),(3.1,57)],[(27.2,30.0),(35.2,33.3),(40.4,25.4),(40.0,10),(38.7,-6.5),(34.8,-19.8)], [(-25.9,20.6),(-35.6,23.8),(-38.7,12.5),(-38.0,-7.0),(-31.5,-16.9)]]:
        exterior_track(a,points,2.6 if len(points)<6 else 3.9)
    for x,z,w,d,h in [(-25.2,-13.5,7.5,7.5,.35),(-30.8,26.5,7.0,6.2,.34),(34.8,-25.4,7.0,7.3,.37),(35.0,32.8,6.8,6.5,.30),(-11.3,41.6,7.0,6.2,.32),(12.2,41.0,7.3,6.7,.37),(-42.0,-4.0,7.0,7.0,.34),(42.0,2.0,7.7,7.4,.32)]:
        orchard_terrace(a,x,z,w,d,h)
    for x,z in [(-32,-27),(40,-32),(-40,33),(42,27)]:
        for k in range(8):
            angle=k*2.399;rr=.65+1.7*a.rng.random()
            hh=.75+1.65*a.rng.random()
            estate_fractured_outcrop(a,x+rr*cos(angle),z+rr*sin(angle),1.4+a.rng.random()*2.90,hh,1.6+a.rng.random()*2.36)
    return a.finish()
