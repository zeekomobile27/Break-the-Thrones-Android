"""Original private estate construction kit. All surfaces reuse the valley's
existing shared CC0 PBR textures. Keep tiers are genuine architectural stages,
not a scale/tint of the public royal palace. Rendered geometry is illustrative
only; unlocks and resource balances stay in the authoritative client receipt.
"""
from math import sin, cos, pi, tau
from reference_village_art import Art, STONE, MORTAR, LIME, WOOD, ROOF, GROUND, CLOTH, MARBLE, GOLD, CANVAS, GRASS, MOUNTAIN
from royal_palace_art import Palace
from world_props import ellipsoid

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

def court():
    a=Palace(921344)
    # 26 x 31 m interior representation. Front and rear gates, buttressed
    # towers, broad shaded work spaces, pavers and real planted beds.
    hx,hz=12.6,15.0
    a.box(GROUND,(0,.012,0),(25,.08,29.6),(.91,.86,.79,1))
    for s in (-1,1):
        wall(a,s*hx,0,2*hz,2.35,axis=1)
        wall(a,s*8.1,hz,8.55,2.35)
    wall(a,0,-hz,2*hx,2.35)
    gate(a,hz,3.75,3.14)
    for x in (-hx,hx):
        for z in (-hz,hz):tower(a,x,z,2.05,3.85)
    # Wide fitted avenue and a refined marble-bordered main court.
    paving(a,0,5.9,6.7,17.2)
    for sx in (-1,1):
        a.box(MARBLE,(sx*3.25,.14,5.9),(.15,.09,17.2),(.96,.92,.82,1))
        a.box(GOLD,(sx*3.25,.19,5.9),(.052,.023,17.05))
        # Stone-edged irrigated gardens and deep inset paving to workshops.
        for z in [-.2,3.0,11.0]:
            paving(a,sx*5.05,z,3.4,1.30)
        for z in [-11.4,-5.8,4.9,10.7]:
            a.box(STONE,(sx*11.45,.19,z),(1.38,.36,1.64),(.94,.89,.77,1))
            a.box(MARBLE,(sx*11.45,.39,z),(1.50,.12,1.76))
            a.box(GROUND,(sx*11.45,.48,z),(1.20,.06,1.40),(.59,.48,.37,1))
        # Recessed lime and marble courses over defensive walls.
        for z in [-10.6,-5.9,-1.2,3.5,8.2,12.9]:
            a.box(MARBLE,(sx*12.30,1.16,z),(.13,1.70,.66),(.93,.88,.79,1))
            a.box(GOLD,(sx*12.22,2.04,z),(.095,.06,.69))
        a.box(MARBLE,(sx*12.32,2.15,0),(.15,.18,29.4),(.95,.90,.79,1))
        a.box(GOLD,(sx*12.22,2.28,0),(.10,.045,29.35))
        for x in (sx*3.65,sx*6.95,sx*10.25):
            a.banner(x,14.68,.48,.74,1.52)
    # Paving breaks into human-scale stone blocks with warm age variations.
    paving(a,0,-2.70,12.5,3.0)
    paving(a,0,-10.85,13.0,6.6)
    paving(a,-7.75,8.3,6.5,9.0)
    paving(a,7.8,8.3,6.5,9.0)
    # Resource landmarks; no working mine or orchard economy in this visual batch.
    mine(a,8.15,-8.7)
    for x in (-10.5,-5.3):
        for z in (-10.6,-5.9):
            a.box(GROUND,(x,.09,z),(3.65,.14,3.60),(.66,.55,.38,1))
    # Shaded storage for farm produce and irrigation tools only.
    # Farm earth beds bounded by low stone edges, no fake crops/resources.
    for z in (3.2,7.2,11.2):
        a.box(GROUND,(-8.05,.10,z),(6.0,.16,2.92),(.61,.52,.39,1))
        for dx in (-2.95,2.95):
            a.box(STONE,(-8.05+dx,.18,z),(.17,.25,2.94))
        for dz in (-1.43,1.43):
            a.box(STONE,(-8.05,.18,z+dz),(6.04,.25,.17))
        for x in (-10.1,-8.05,-6.0):
            a.box(GROUND,(x,.20,z),(.65,.17,2.63),(.57,.45,.3,1))
    # Central meeting area, free of troops or fictional combat systems.
    a.box(ROOF,(0,.065,.65),(5.6,.09,4.2),(.88,.82,.70,1))
    # Foundation of the keep exists from the first land grant.
    a.box(STONE,(0,.14,-9.7),(10.15,.28,9.0),(.86,.82,.76,1))
    exterior_estate(a)
    return a.finish()

def private_keep(level):
    """Interior estate keep at close-view scale: carved masonry and matched tier progression.
    Original fort architecture with actual stairs, arches, lattice, relief, towers
    and stepped terraces; no image planes or exterior courtyard simulation."""
    a=Palace(97100+level)
    white=(.96,.92,.83,1); warm=(.86,.79,.66,1)
    w=6.65+level*.27
    d=4.55+level*.17
    y=.67+level*.10
    h=3.75+level*.22
    z=-.60
    front=z+d/2
    # Raised ashlar podium, clean marble cap, broad carpeted stone stair.
    a.box(STONE,(0,y*.45,z),(w+1.32,y*.9,d+1.20),warm)
    a.cornice(0,z,w+1.12,d+1.04,y-.12)
    n=8+level
    for step in range(n):
        hh=y*(step+1)/n
        zz=front+3.20-step*2.75/n
        a.box(MARBLE,(0,hh*.5,zz),(3.64,hh,.40),white)
        a.box(CLOTH,(0,hh+.022,zz),(1.80,.044,.39),(.79,.25,.18,1))
        for sx in (-1,1):
            a.box(GOLD,(sx*.88,hh+.035,zz),(.055,.028,.39))
            a.box(STONE,(sx*1.95,hh*.63,zz),(.31,hh+.23,.41))
            a.box(MARBLE,(sx*1.95,hh+.09,zz),(.42,.14,.43),white)
    # Solid stone volume, visibly recessed timber opening and arched windows.
    a.box(STONE,(0,y+h*.5,z-.12),(w,h,d-.24),warm)
    a.box(LIME,(0,y+h*.5,front),(w,h,.13),(.87,.82,.71,1))
    a.archway(0,front+.11,y,2.22,2.02,.84,.33,closed=True)
    for sx in (-1,1):
        a.archway(sx*2.36,front+.13,y+1.04,1.06,1.05,.51,.23,closed=True)
        a.lattice_window(sx*2.32,front+.22,y+1.11,.74,.80)
        a.column(sx*3.10,front+.41,y,3.20,.19)
        a.column(sx*1.48,front+.41,y,3.20,.18)
        a.banner(sx*(w*.45),front+.28,y+.38,.52,1.45)
        for zz in [z-d*.29,z+d*.28]:
            a.side_window(sx*(w*.5+.08),zz,y+1.02,.78,1.72,sx)
        a.archway(sx*2.12,z-d*.5-.10,y+1.04,1.00,1.08,.43,.24,-1,True)
    a.inlay_band(0,front+.24,y+3.43,w-.27,height=.30)
    a.cornice(0,z,w+.15,d+.17,y+h)
    a.battlement(0,z,w+.17,d+.20,y+h+.18,STONE)
    # The stair tower silhouette remains broad and secular; no minarets.
    for sx in (-1,1):
        cx=sx*(w*.5-.22)
        tz=z-d*.38
        tw=1.34+level*.07
        th=y+h+.28+level*.24
        a.box(STONE,(cx,th*.5,tz),(tw,th,tw),warm)
        a.cornice(cx,tz,tw,tw,th)
        a.battlement(cx,tz,tw+.04,tw+.04,th+.20)
        a.archway(cx,tz+tw*.5+.08,th-1.72,.36,.82,.31,.17,closed=True)
        for yy in (.36,th-2.13):
            a.box(MARBLE,(cx,yy,tz),(tw+.14,.13,tw+.14),white)
    if level>=2:
        # Portico spans the entry and rewards tier upgrades with usable depth.
        for sx in (-1,1):
            for x in (1.68,3.20):a.column(sx*x,front+1.12,y,3.55,.20)
            a.archway(sx*2.44,front+1.12,y,1.20,2.23,.66,.32)
        a.archway(0,front+1.12,y,2.52,2.36,.72,.32)
        a.cornice(0,front+.68,w+.34,1.52,y+3.67)
    if level>=3:
        uw=w*.66; ud=d*.66
        uy=y+h+.35; uh=2.32+level*.18
        uz=z-.33
        a.box(STONE,(0,uy+uh*.5,uz),(uw,uh,ud),warm)
        a.battlement(0,uz,uw+.09,ud+.09,uy+uh)
        for x in (-uw*.30,0,uw*.30):
            a.archway(x,uz+ud*.5+.10,uy+.51,.83,1.12,.45,.20,closed=True)
        a.balcony(0,uz+ud*.5+.60,uw*.80,uy+.30)
        a.inlay_band(0,uz+ud*.5+.2,uy+uh-.44,uw-.23,height=.23)
        for sx in (-1,1):
            a.side_window(sx*(uw*.5+.08),uz,uy+.5,.90,1.42,sx)
    if level>=4:
        # Carved raised side terraces and richer broad crown towers.
        for sx in (-1,1):
            cx=sx*(w*.5+.49);tz=z+.65;tw=1.56
            ht=y+h+.66
            a.box(STONE,(cx,ht*.5,tz),(tw,ht,tw),warm)
            a.cornice(cx,tz,tw,tw,ht)
            a.battlement(cx,tz,tw,tw,ht+.18,MARBLE)
            a.archway(cx,tz+tw*.5+.12,y+.74,.59,1.43,.43,.21,closed=True)
            a.banner(cx,tz+tw*.5+.21,y+2.70,.65,1.20)
    if level>=5:
        # Gilded upper pavilion, windows and carved frieze, not a religious dome.
        hh=y+h+.35+2.32+level*.18
        a.box(MARBLE,(0,hh+.72,z-.50),(3.15,1.44,2.20),white)
        for x in (-.98,0,.98):
            a.archway(x,z+.68,hh+.25,.51,.60,.23,.17,closed=True)
        a.battlement(0,z-.5,3.30,2.38,hh+1.48,MARBLE)
        a.inlay_band(0,z+.77,hh+1.24,2.95,height=.20)
    return a.finish()
