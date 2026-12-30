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

def castle_walls():
    a=Palace(118301)
    hx,hz=4.75,4.10
    for s in (-1,1):
        wall(a,s*hx,0,hz*2,1.13,axis=1)
        wall(a,s*3.0,hz,3.45,1.13)
    wall(a,0,-hz,hx*2,1.13)
    gate(a,hz,2.12,1.61)
    for x in (-hx,hx):
        for z in (-hz,hz):tower(a,x,z,.86,1.77)
    a.box(GROUND,(0,.025,0),(9.2,.07,7.85),(.83,.79,.71,1))
    # Same material language and gate paving as the full private courtyard;
    # smaller map parcel representation retains visible arches, gilt and banners.
    paving(a,0,2.1,2.9,3.55)
    for sx in (-1,1):
        a.box(MARBLE,(sx*1.43,.14,2.1),(.10,.09,3.55))
        a.box(GOLD,(sx*1.43,.185,2.1),(.035,.023,3.50))
        a.box(MARBLE,(sx*4.73,1.00,0),(.55,.10,8.1))
        a.box(GOLD,(sx*4.73,1.10,0),(.57,.035,8.1))
        a.box(MARBLE,(sx*3.0,1.00,hz),(3.45,.10,.53))
        a.box(GOLD,(sx*3.0,1.10,hz),(3.45,.035,.55))
        a.banner(sx*3.0,hz+.24,.18,.43,.73)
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

def private_keep(level):
    """Genuine tiered historical stone fortress. Same model is instanced on
    the village map and the private estate; no bitmap, fake gold or duplicate
    low-detail silhouette. All geometry and materials are original/shared."""
    a=Palace(251187+level)
    w=7.00+.29*level;d=5.10+.20*level
    y=.94+.115*level
    h=4.05+.28*level
    z=-.72;front=z+d/2
    # Monumental weathered ashlar stepped podium, genuine broad stair.
    for n,(hh,extend) in enumerate([(.25,1.32),(.27,.92),(.26,.48)]):
        a.box(MORTAR,(0,hh*.5+n*.25,z),(w+extend,hh,d+extend),AGED)
    a.box(STONE,(0,y*.5,z),(w+.38,y,d+.38),ASHLAR)
    n=9+level
    for step in range(n):
        hh=y*(step+1)/n
        zz=front+3.00-step*2.70/n
        a.box(ROOF,(0,hh*.5,zz),(3.20,hh,.36),(0.92,.87,.79,1))
        for side in (-1,1):
            a.box(STONE,(side*1.78,hh*.63,zz),(.38,hh+.19,.39),AGED)
            a.box(MORTAR,(side*1.78,hh+.09,zz),(.45,.14,.43),ASHLAR)
    # Structural core: separate thick walls preserve the entrance recess.
    fortress_wall(a,0,z-d*.5,w,h,y,sign=-1,th=.48)
    for side in (-1,1):
        fortress_wall(a,side*w*.5,z,d,h,y,axis=1,sign=side,th=.46)
    arch_w=2.36+.07*level
    recessed_wall(a,0,front,w,h,y,arch_w,1.89+.06*level,.95+.04*level)
    # A dark hallway behind the actual arch, no solid plane on the face.
    a.box(MORTAR,(0,y+h*.5,z-.65),(w-.82,h-.14,d-1.37),AGED)
    # The recessed door is visually backed by a dark passage volume.
    a.box(ROOF,(0,y+h+.095,z),(w+.10,.19,d+.13),ASHLAR)
    stone_parapet(a,0,z,w,d,y+h)
    # Massive tapered cylindrical towers frame the portal from the front.
    r=1.14+.072*level
    tower_height=y+h+.62+level*.14
    for side in (-1,1):
        tx=side*(w*.50-.10);tz=front-.42
        cylindrical_bastion(a,tx,tz,r,tower_height)
        blue_banner(a,tx,tz+r+.12,y+1.35,.68,1.95+.10*level)
        # Small timber window and natural stone sill on side façades.
        for zz in [z-d*.25,z+d*.24]:
            a.side_window(side*(w*.5+.07),zz,y+1.31,.68,1.23,side)
    # Second storey is deliberately recessed, and its projecting cedar
    # mashrabiya shades a true upper chamber rather than gilded trim.
    uw=w*.72;ud=d*.72;uy=y+h+.28;uh=2.40+.21*level;uz=z-.62
    a.box(MORTAR,(0,uy+uh*.5,uz),(uw,uh,ud),AGED)
    for side in (-1,1):
        fortress_wall(a,side*uw*.5,uz,ud,uh,uy,axis=1,sign=side,th=.29)
        fortress_wall(a,0,uz+side*ud*.5,uw,uh,uy,sign=side,th=.29)
        blue_banner(a,side*uw*.39,uz+ud*.5+.18,uy+.28,.58,1.38)
    timber_gallery(a,0,uz+ud*.5+.18,uy+.52,uw*.66,1.48)
    a.box(ROOF,(0,uy+uh+.08,uz),(uw+.12,.16,ud+.13),ASHLAR)
    stone_parapet(a,0,uz,uw,ud,uy+uh)
    if level>=1:
        # Raised arched connection to a front-right pavilion. Its arch
        # remains visibly open, unlike a stretched solid corridor.
        bx=w*.50+.19;ex=bx+2.23; bz=front+.98
        deck=y+1.12
        arched_bridge(a,bx,ex,bz,deck)
        bridge_pavilion(a,ex+.66,bz,deck,1.58,1.73)
    if level>=3:
        # Revealed inner fortified tower on the highest retreating terrace.
        rw=uw*.66;rd=ud*.73;ry=uy+uh+.22;rh=1.63+.16*level;rz=uz-.35
        a.box(MORTAR,(0,ry+rh*.5,rz),(rw,rh,rd),AGED)
        fortress_wall(a,0,rz+rd*.5,rw,rh,ry,sign=1,th=.26)
        for side in (-1,1):fortress_wall(a,side*rw*.5,rz,rd,rh,ry,axis=1,sign=side,th=.26)
        timber_gallery(a,0,rz+rd*.5+.16,ry+.25,rw*.65,1.11)
        stone_parapet(a,0,rz,rw,rd,ry+rh)
    if level>=4:
        # Two small rear stair towers augment the fortified skyline.
        for side in (-1,1):
            cylindrical_bastion(a,side*(uw*.5-.14),uz-ud*.39,.70,tower_height+1.31)
    if level>=5:
        # A compact, secular rooftop audience pavilion caps the fort.
        top=uy+uh+.22+1.63+.16*level
        a.box(MORTAR,(0,top+.69,uz-.45),(2.85,1.38,2.04),AGED)
        fortress_wall(a,0,uz+.58,2.85,1.38,top,sign=1,th=.25)
        timber_gallery(a,0,uz+.73,top+.16,2.13,.96)
        stone_parapet(a,0,uz-.45,2.92,2.10,top+1.38,.34)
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

def estate_keep(level):
    """Private close-view cliff fortress. The public keep assets are not
    touched. Tall staggered sandstone masses, elevated terraces and a long
    stair give the lower perspective true height and depth."""
    a=Palace(235209+level)
    w=8.30+.20*level;d=5.75+.17*level
    # Every tier has the same local datum. The stepped hillside, grand
    # staircase, pavilion and plazas belong to the independent estate court
    # kit. A future castle skin replaces this building only.
    podium=.26
    h=4.75+.21*level
    z=-.88;front=z+d*.5
    a.box(STONE,(0,.13,z),(w+.38,.26,d+.38),ASHLAR)
    for j in range(2):
        step=.13*(j+1)
        a.box(ROOF,(0,step*.5,front+.62-j*.28),(3.60,step,.31),AGED)
    # Deep pointed gate and two heavy recessed structural towers.
    fortress_wall(a,0,z-d*.5,w,h,podium,sign=-1,th=.53)
    for side in (-1,1):fortress_wall(a,side*w*.5,z,d,h,podium,axis=1,sign=side,th=.53)
    doorway=2.58+.065*level
    recessed_wall(a,0,front,w,h,podium,doorway,2.12+.065*level,1.15+.05*level)
    carved_arch_surround(a,0,front+.115,podium,doorway,2.12+.065*level,1.15+.05*level)
    # Additional shadowed inner archivolt recessed 0.42m; actual stone
    # surfaces spaced apart instead of a printed or flush ornament.
    pointed_portal(a,0,front-.39,podium+.08,doorway-.21,2.09+.065*level,1.10+.05*level,.54,True)
    a.box(MORTAR,(0,podium+h*.5,z-.83),(w-.92,h-.18,d-1.76),AGED)
    a.box(ROOF,(0,podium+h+.08,z),(w+.12,.16,d+.12),ASHLAR)
    stone_parapet(a,0,z,w,d,podium+h)
    # Heavily battered circular towers project well in front of the gate;
    # they rise from ground level (not perched on the upper deck).
    tower_h=podium+h+1.00+level*.10
    r=1.55+.052*level
    for side in (-1,1):
        tx=side*(w*.50-.05);tz=front-.12
        cylindrical_bastion(a,tx,tz,r,tower_h)
        blue_banner(a,tx,tz+r+.13,podium+.95,.86,2.75)
        # Lower tower heel courses and visible weathered stone fillets.
        a.lathe(STONE,tx,tz,.08,[(0,r*1.18),(.29,r*1.15),(.49,r*1.10)],AGED,36)
        for zz in [z-d*.26,z+d*.24]:
            a.side_window(side*(w*.5+.08),zz,podium+1.40,.76,1.63,side)
    # Upper fortress rises in successive retreating tiers, richly textured
    # cedar mashrabiya balcony over actual projected beams.
    uw=w*.73;ud=d*.70;uy=podium+h+.25;uh=2.48+.15*level;uz=z-.87
    a.box(MORTAR,(0,uy+uh*.5,uz),(uw,uh,ud),AGED)
    for sx in (-1,1):
        fortress_wall(a,sx*uw*.5,uz,ud,uh,uy,axis=1,sign=sx,th=.30)
        fortress_wall(a,0,uz+sx*ud*.5,uw,uh,uy,sign=sx,th=.30)
        blue_banner(a,sx*uw*.39,uz+ud*.5+.16,uy+.18,.64,1.57)
    timber_gallery(a,0,uz+ud*.5+.19,uy+.43,uw*.76,1.72)
    # Stone corbels support upper projecting balcony level.
    for j in range(7):
        xx=-uw*.34+j*uw*.68/6
        a.box(STONE,(xx,uy+.17,uz+ud*.5+.22),(.27,.31,.53),ASHLAR)
    stone_parapet(a,0,uz,uw,ud,uy+uh)
    # Stone carved upper window frames over the entrance, genuine deep
    # jambs and timber lattice. These details belong to the replaceable keep
    # while the hillside and ancillary buildings do not.
    for sx in (-1,1):
        for k in range(2):
            xx=sx*(1.25+k*.83)
            a.archway(xx,front+.13,podium+h-1.59,.48,.77,.30,.17,closed=True)
        # Tall, narrow gilt-free decorative recessed panels by gallery.
        for xx in (sx*uw*.44,):
            a.archway(xx,uz+ud*.5+.17,uy+.51,.37,1.15,.30,.15,closed=True)
    for xx in [-w*.32,0,w*.32]:
        a.ornament(xx,podium+h+.38,front+.20,.16)
    if level>=2:
        rw=uw*.61;rd=ud*.67;ry=uy+uh+.19;rh=1.42+.13*level;rz=uz-.42
        a.box(MORTAR,(0,ry+rh*.5,rz),(rw,rh,rd),AGED)
        fortress_wall(a,0,rz+rd*.5,rw,rh,ry,sign=1,th=.26)
        for sx in (-1,1):fortress_wall(a,sx*rw*.5,rz,rd,rh,ry,axis=1,sign=sx,th=.26)
        timber_gallery(a,0,rz+rd*.5+.16,ry+.18,rw*.67,1.08)
        stone_parapet(a,0,rz,rw,rd,ry+rh)
    if level>=4:
        for sx in (-1,1):cylindrical_bastion(a,sx*(uw*.5-.12),uz-ud*.38,.80,tower_h+1.30)
    if level>=5:
        top=uy+uh+.19+1.42+.13*level
        a.box(MORTAR,(0,top+.57,uz-.44),(2.54,1.14,1.95),AGED)
        fortress_wall(a,0,uz+.535,2.54,1.14,top,sign=1,th=.25)
        timber_gallery(a,0,uz+.66,top+.13,1.90,.83)
        stone_parapet(a,0,uz-.44,2.62,2.03,top+1.14,.34)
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


def estate_stone_yard(a,x,z):
    """Open stone-dressing quarry yard with stepped cut face, dry-laid
    blocks, chipping debris and a low rear shade instead of a hall."""
    a.box(GROUND,(x,.06,z),(6.2,.12,4.9),(.70,.61,.48,1))
    for sx in (-1,1):
        fortress_wall(a,x+sx*3.0,z-1.28,2.45,1.0,.07,1,sx,.39)
    # Staggered quarry face and irregular boulders against the rear cut.
    for row,(yy,span) in enumerate([(.48,5.9),(1.14,5.05),(1.72,3.9)]):
        n=max(3,round(span/.77))
        for j in range(n):
            xx=x-span/2+(j+.5)*span/n
            a.box(STONE,(xx,yy,z-1.97-row*.18),(span/n-.036,.59+row*.025,.68),(.73+.03*row,.70+.03*row,.63+.02*row,1))
    for j in range(9):
        angle=j*2.399
        ellipsoid(a.m(MOUNTAIN),(x+1.93+(j%3)*.29,.29+(j%2)*.23,z-.94+(j//3)*.54),.31+a.rng.random()*.28,.34+a.rng.random()*.23,.36+a.rng.random()*.20,(.87,.83,.75,1),a.rng.randrange(1<<30),angle)
    for j in range(7):
        a.box(STONE,(x-2.05+(j%2)*.78,.31+(j//4)*.46,z-.88+(j//2%2)*.72),(.70,.44,.65),(.85,.80,.71,1))
    # An open-air cutter's bench on the sunlit front; a rear cedar shade
    # covers stored tools only. The silhouette reads as a quarry, not a shop.
    workbench(a,x,z+1.25,WOOD,2.0)
    for j in range(3):a.box(STONE,(x-.55+j*.52,1.12,z+1.25),(.38,.16,.36),AGED)
    for xx in (x-2.68,x-.95):
        for zz in (z-1.8,z-.30):a.beam((xx,.08,zz),(xx,2.07,zz),.081)
    for j in range(7):
        xx=x-2.76+j*.31
        a.beam((xx,2.12,z-2.03),(xx,2.12,z-.12),.058)
    a.box(CANVAS,(x-1.83,2.17,z-1.04),(2.10,.045,2.13),(.68,.64,.51,1))
    for j in range(8):
        angle=j*2.399
        ellipsoid(a.m(MOUNTAIN),(x+2.3+.55*cos(angle),.12,z+1.55+.56*sin(angle)),.12,.14,.17,(.88,.82,.70,1),a.rng.randrange(1<<30),angle)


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


def estate_gold_mine(a,x,z):
    """Existing rock portal with timber headframe, ore lift wheel, rail
    and small ore cart, unlike any masonry workshop."""
    mine(a,x,z)
    for side in (-1,1):
        xx=x+side*1.45
        a.beam((xx,0,z+.85),(x+side*.71,3.10,z-.13),.12)
        a.beam((xx,0,z-1.48),(x+side*.71,3.10,z-.13),.12)
    a.beam((x-.90,3.14,z-.13),(x+.90,3.14,z-.13),.15)
    # Rope winding drum with real circular wooden rim and radial spokes.
    for j in range(12):
        t=j*tau/12.;q=(j+1)*tau/12.
        u=(x-.12,2.69+.38*cos(t),z-.13+.38*sin(t))
        v=(x-.12,2.69+.38*cos(q),z-.13+.38*sin(q))
        a.beam(u,v,.044)
        if j%2==0:a.beam((x-.12,2.69,z-.13),u,.028)
    a.beam((x-.84,2.69,z-.13),(x+.84,2.69,z-.13),.065)
    # A low wooden ore cart on the existing track; worker still at side pile.
    a.box(WOOD,(x,.40,z+2.15),(1.11,.45,.93),DARK_CEDAR)
    for side in (-1,1):
        a.box(WOOD,(x+side*.58,.67,z+2.15),(.12,.35,1.03),(.61,.48,.35,1))
        a.box(WOOD,(x,.66,z+2.15+side*.49),(1.11,.33,.12),(.65,.50,.37,1))
        for j in (-.31,.31):
            for k in range(10):
                t=k*tau/10.;q=(k+1)*tau/10.
                a.beam((x+side*.58,.18+.16*cos(t),z+2.15+j+.16*sin(t)),(x+side*.58,.18+.16*cos(q),z+2.15+j+.16*sin(q)),.035)
    for j in range(5):a.box(GOLD,(x-.39+j*.18,.79,z+2.16+(.12 if j%2 else -.1)),(.13,.14,.15))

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

def estate_court():
    a=Palace(239615)
    # The landscape is a set of genuinely connected, ascending, independently
    # dressed historical terraces rather than a flat enclosure. The highest
    # stone base and stair remain unchanged at every castle receipt.
    terrace_deck(a,0,1.1,31.4,38.4,COURT_LEVEL)
    terrace_deck(a,-3.7,-11.95,19.4,10.9,KEEP_LEVEL,COURT_LEVEL)
    terrace_deck(a,10.55,-11.4,9.2,9.8,MINE_LEVEL,COURT_LEVEL)
    terrace_deck(a,-21.7,8.15,12.0,19.1,WORK_LEVEL)
    terrace_deck(a,22.6,3.85,13.8,35.5,WORK_LEVEL)
    # Grand entry and the long axial stair to the upper keep. Both are
    # structural geometry attached to the court, not any tier-specific keep.
    estate_stair(a,0,25.15,0,-1,4.65,4.85,0,COURT_LEVEL)
    estate_stair(a,-3.6,-1.0,0,-1,4.6,5.50,COURT_LEVEL,KEEP_LEVEL)
    estate_stair(a,-18.8,15.2,1,1,2.6,3.14,WORK_LEVEL,COURT_LEVEL)
    estate_stair(a,18.8,7.35,1,-1,2.6,3.14,WORK_LEVEL,COURT_LEVEL)
    estate_stair(a,-20.9,20.15,0,-1,3.4,2.45,0,WORK_LEVEL)
    estate_stair(a,22.0,24.35,0,-1,3.3,2.75,0,WORK_LEVEL)
    estate_stair(a,10.55,-4.05,0,-1,2.2,2.4,COURT_LEVEL,MINE_LEVEL)
    # Gate/corner bastions and retaining balustrades: divide the upper and
    # working levels without screening the whole estate behind tall walls.
    elevate(a,COURT_LEVEL,estate_gateway,20.2)
    for sx in (-1,1):
        elevate(a,COURT_LEVEL,cylindrical_bastion,sx*15.55,20.05,.82,2.18)
        balustrade(a,sx*9.35,20.13,12.30,COURT_LEVEL)
        for z,length in ([(-.1,24.7),(18.2,2.6)] if sx<0 else [(-2.1,16.2),(14.7,9.6)]):
            balustrade(a,sx*15.58,z,length,COURT_LEVEL,1)
        for z in (-5.8,5.7):
            a.box(STONE,(sx*15.52,COURT_LEVEL+.27,z),(.60,.54,.60),AGED)
    for xx,length in [(-9.75,6.30),(2.2,6.5)]:
        balustrade(a,xx,-6.55,length,KEEP_LEVEL)
    balustrade(a,-13.34,-11.9,10.45,KEEP_LEVEL,1)
    balustrade(a,5.93,-12.15,10.4,KEEP_LEVEL,1)
    elevate(a,KEEP_LEVEL,cylindrical_bastion,-12.75,-16.6,.68,2.2)
    elevate(a,KEEP_LEVEL,cylindrical_bastion,5.35,-16.65,.66,2.0)
    # Castle approach floor, stone plaza and varied organic cobble, true
    # olive tree seat centered in the lower court. Paths are elevated with
    # their architecture rather than floating through a retaining wall.
    # Only visible approaches get individual chipped paving; under the
    # replaceable keep we reuse the PBR terrace deck instead of drawing
    # thousands of permanently hidden stones.
    elevate(a,KEEP_LEVEL,rough_paving,-3.7,-7.8,18.6,2.10)
    elevate(a,KEEP_LEVEL,rough_paving,-11.65,-12.8,2.6,7.95)
    elevate(a,KEEP_LEVEL,rough_paving,4.50,-12.15,2.30,7.95)
    elevate(a,COURT_LEVEL,rough_paving,0,9.45,14.3,20.3)
    elevate(a,COURT_LEVEL,rough_paving,-10.15,8.8,7.5,21.3)
    elevate(a,COURT_LEVEL,rough_paving,10.15,8.8,7.5,21.3)
    elevate(a,COURT_LEVEL,rough_paving,0,-4.75,29.3,2.95)
    rough_paving(a,0,27.10,5.5,4.8)
    elevate(a,COURT_LEVEL,olive_planter,0,3.25,1.75)
    elevate(a,COURT_LEVEL,round_plaza,0,3.25,2.4)
    elevate(a,COURT_LEVEL,round_plaza,8.2,4.6,2.45)
    # Independent carved gallery at the rear-right of the upper keep.
    # It sits across a retaining-wall lookout, not within an upgrade mesh.
    estate_loggia(a,10.55,-15.0,MINE_LEVEL,w=4.6,d=2.0)
    # Resting bays and historic shady loggia along the western orchard.
    for x,z,w,d,hh in [(-10.8,-1.7,3.3,3.4,.38),(-10.8,-5.3,3.3,2.2,.34),(-7.8,-4.5,1.9,2.7,.32),(11.9,5.6,1.8,3,.34),(10.8,11.8,2.3,1.5,.32),(-11.8,11.2,1.8,2.7,.30),(-10.4,14,3.4,1.1,.25),(9.6,14,3.1,1.1,.25)]:
        elevate(a,COURT_LEVEL,raised_planter,x,z,w,d,hh)
    # Different levels support distinct economic work; the farm uses fixed
    # three soil basins/stone irrigation, production remains on its receipt.
    elevate(a,MINE_LEVEL,estate_gold_mine,10.6,-10.2)
    for z in (3.2,7.2,11.2):
        x0=-20.9
        a.box(GROUND,(x0,WORK_LEVEL+.10,z),(6.0,.16,2.92),(.59,.47,.31,1))
        for side in (-1,1):
            for j in range(5):
                zz=z-1.46+(j+.5)*2.92/5
                a.box(STONE,(x0+side*2.95,WORK_LEVEL+.18,zz),(.19,.31,2.92/5-.025),AGED)
            for j in range(10):
                xx=x0-3.02+(j+.5)*6.04/10
                a.box(STONE,(xx,WORK_LEVEL+.18,z+side*1.43),(6.04/10-.024,.31,.18),ASHLAR)
        for x in (-22.95,-20.9,-18.85):a.box(GROUND,(x,WORK_LEVEL+.20,z),(.65,.17,2.63),(.57,.45,.3,1))
    elevate(a,WORK_LEVEL,rough_paving,-26.5,8.0,1.6,17.0)
    elevate(a,WORK_LEVEL,rough_paving,-17.0,8.0,1.70,17.0)
    # Deliberately separate the three workplaces by wide walkable lanes
    # and stagger the building frontage. Each model has its own purpose,
    # roofline, structural material and viewable inventory.
    elevate(a,WORK_LEVEL,estate_marble_hall,22.0,-9.6)
    elevate(a,WORK_LEVEL,estate_stone_yard,23.4,1.9)
    elevate(a,WORK_LEVEL,estate_timber_shed,21.9,13.7)
    elevate(a,WORK_LEVEL,rough_paving,17.55,3.85,2.6,34.1)
    for x,z,w,d in [(20.4,-6.0,4.6,2.8),(21.2,5.2,6.8,3.0),(20.0,17.9,5.5,2.2)]:
        elevate(a,WORK_LEVEL,rough_paving,x,z,w,d)
    # Low planters visibly separate workshops without blocking the lanes.
    for x,z in [(26.8,-4.2),(26.7,8.0),(25.6,19.2)]:
        elevate(a,WORK_LEVEL,raised_planter,x,z,2.5,1.7,.35)
    # Farm's fixed irrigation apron includes dry cistern and water-channel
    # masonry; the actual crops still follow server receipts exactly.
    a.box(MORTAR,(-23.94,WORK_LEVEL+.12,8.0),(.44,.24,15.8),AGED)
    for z in (3.2,7.2,11.2):
        a.box(MORTAR,(-22.54,WORK_LEVEL+.13,z+1.57),(2.8,.26,.32),AGED)
    for points in [[(0,25.9),(7,25.8),(15.0,24.85),(18.5,24.35),(22.0,24.35)],[(0,25.9),(-7,24.7),(-14.7,22.1),(-18.8,20.15),(-20.9,20.15)],[(0,26.2),(.5,31),(.2,37),(-.7,43),(1.4,49),(3.1,57)]]:
        exterior_track(a,points,2.6 if len(points)<6 else 3.9)
    # Rich modest lower countryside remains fixed at the valley ground.
    for x,z,w,d,h in [(-22.0,-11.0,5.9,7.0,.35),(-24.6,24.8,6.3,5.0,.34),(24.4,-21.0,6.6,6.6,.37),(29.5,28.3,5.8,5.8,.30),(-11.3,41.6,7.0,6.2,.32),(12.2,41.0,7.3,6.7,.37)]:
        orchard_terrace(a,x,z,w,d,h)
    for x,z in [(-30,-24),(33,-29),(-32,27),(35,25)]:
        for k in range(8):
            angle=k*2.399;rr=.65+1.7*a.rng.random()
            hh=.75+1.65*a.rng.random()
            ellipsoid(a.m(MOUNTAIN),(x+rr*cos(angle),hh*.38,z+rr*sin(angle)),.70+a.rng.random()*1.45,hh,.80+a.rng.random()*1.18,(.83,.79,.72,1),a.rng.randrange(1<<30),angle)
    return a.finish()
