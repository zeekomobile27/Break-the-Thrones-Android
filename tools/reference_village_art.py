"""New original historical village art. Real masonry, recessed timber
openings, courtyard paving and separate architectural upgrade meshes.

The owner reference is a target for realism/detail, NOT a copied house plan.
This module deliberately does not import or instance the earlier house meshes.
"""
import math, random
from world_realism import Mesh, fbm, unit, fade
from world_architecture import rough_timber

STONE='LOTV_RefStone'
MORTAR='LOTV_RefMortar'
LIME='LOTV_RefLime'
WOOD='LOTV_Aged_Acacia'
ROOF='LOTV_RefRoof'
GROUND='LOTV_RefEarth'
GRASS='LOTV_RefGrass'
MOUNTAIN='LOTV_RefMountain'
CANVAS='LOTV_RefCanvas'
CLOTH='LOTV_Woven_Madder'
MARBLE='LOTV_RefMarble'
GOLD='LOTV_RefGold'

class Art:
    def __init__(self,seed): self.s={};self.rng=random.Random(seed)
    def m(self,k):return self.s.setdefault(k,Mesh())
    def box(self,k,p,size,col=(1,1,1,1)):
        if min(size)>.009:self.m(k).box(p,size,col,self.rng.randrange(1<<30))
    def beam(self,a,b,r=.065):
        rough_timber(self.m(WOOD),a,b,r,self.rng.randrange(1<<30),(.93,.89,.82,1),rings=5,sides=8)
    def wall(self,x,z,L,H,y=0,axis=0,sign=-1,th=.31):
        if L<.035 or H<.03:return
        size=(L,H,th) if axis==0 else (th,H,L)
        self.box(MORTAR,(x,y+H*.5,z),size,(.92,.89,.84,1))
        # Coarse natural stone units project physically from the mortar. Slight
        # hand-built variation remains coherent with large-scale photo texture.
        rows=max(1,round(H/.275));rh=H/rows
        for r in range(rows):
            u=-L*.5
            while u<L*.5-.025:
                w=min(self.rng.uniform(.28,.54)*(0.76 if r%2 and u==-L*.5 else 1), L*.5-u)
                sh=self.rng.uniform(.86,1.0)
                color=(sh,min(1.,sh*.98),sh*.95,1)
                p=(x+u+w*.5,y+(r+.5)*rh,z+sign*(th*.5+.012)) if axis==0 else (x+sign*(th*.5+.012),y+(r+.5)*rh,z+u+w*.5)
                sz=(w-.014,rh-.015,.067) if axis==0 else (.067,rh-.015,w-.014)
                self.box(STONE,p,sz,color);u+=w
    def bands(self,x,z,L,y,axis=0,sign=-1):
        # White carved plaster lintel course; short raised diamond/chevron
        # ornaments are true 3D relief, not an image or a repeated old facade.
        p=(x,y,z+sign*.193) if axis==0 else (x+sign*.193,y,z)
        size=(L,.15,.07) if axis==0 else (.07,.15,L)
        self.box(LIME,p,size,(.94,.91,.83,1))
        n=max(1,int(L/.32))
        for i in range(n):
            u=-L*.5+(i+.5)*L/n
            if axis==0:
                for ds in (-1,1):self.m(LIME).triangle(((x+u,z*0+y+.05,z+sign*.238),(x+u+ds*.095,y-.035,z+sign*.238),(x+u+ds*.063,y+.038,z+sign*.24)),((0,0),(1,0),(.5,1)),(1,.98,.92,1))
            else:
                for ds in (-1,1):self.m(LIME).triangle(((x+sign*.238,y+.05,z+u),(x+sign*.238,y-.035,z+u+ds*.095),(x+sign*.24,y+.038,z+u+ds*.063)),((0,0),(1,0),(.5,1)),(1,.98,.92,1))
    def arch(self,x,z,y,w,h,door):
        # Recess is cut into the wall by the caller; this frame and leaf sit
        # inside the actual opening. Wedge masonry ring and ribbed plaster.
        ri=w/2;spring=y+h-ri*.72;rise=ri*.72;ring=.12 if w<1 else .17
        arch=self.m(LIME)
        for j in range(14):
            a=math.pi*j/14+.008;b=math.pi*(j+1)/14-.008
            def p(t,o,d):return(x+(ri+o)*math.cos(t),spring+(rise+o)*math.sin(t),z+d)
            arch.quad(p(a,0,-.065),p(a,ring,-.065),p(b,ring,-.065),p(b,0,-.065),(.99,.97,.91,1))
            arch.quad(p(a,ring,.058),p(b,ring,.058),p(b,ring,-.065),p(a,ring,-.065),(.91,.88,.83,1))
        for side in (-1,1):
            self.box(LIME,(x+side*(ri+ring*.48),(spring+y)/2,z), (ring,spring-y,.14),(1,.96,.87,1))
        # Dark recessed panel is made of carved planks, with fine rails.
        leaf_count=7 if door else 4
        for j in range(leaf_count):
            xx=x-ri+(j+.5)*w/leaf_count
            hh=(spring-y)+rise*math.sqrt(max(0,1-((xx-x)/ri)**2))
            self.box(WOOD,(xx,y+hh*.5,z+.085),(w/leaf_count-.009,hh,.075),(.78,.72,.65,1))
        if door:
            for h0 in (.43,.95,1.43):
                if h0<spring-y:self.box(WOOD,(x,y+h0,z+.018),(w*.93,.064,.048),(.61,.55,.47,1))
            self.box(WOOD,(x+.21,y+.96,z-.045),(.08,.11,.07),(.42,.33,.22,1))
        else:
            for j in range(3):self.box(WOOD,(x-w*.27+j*w*.27,y+(spring-y)*.5,z+.005),(.035,spring-y,.055))
            for j in range(2):self.box(WOOD,(x,y+(spring-y)*(.32+.32*j),z-.010),(w,.037,.055))
            # Fan-like carved ribs rather than a painted pattern.
            for j in range(1,8):
                a=math.pi*j/8; px=x+ri*.92*math.cos(a);py=spring+rise*.92*math.sin(a)
                self.m(LIME).triangle(((x,spring,z-.085),(px,py,z-.085),(px+.020,py-.015,z-.085)),((0,0),(1,1),(1,0)),(1,.98,.93,1))
            self.box(LIME,(x,y-.075,z),(w+.26,.12,.21),(.98,.95,.89,1))
    def front(self,cx,z,w,h,y=0,door=True,doorx=0):
        # Explicit cut apertures in wall. Every segment built around them.
        openings=[]
        if door:openings.append((cx+doorx,1.14,0.11,2.11,True))
        openings.append((cx+w*.26,.75,1.12,1.10,False))
        if not door:openings=[(cx,.82,.83,1.12,False)]
        left=cx-w*.5
        for x,ow,oy,oh,dr in sorted(openings):
            lo=x-ow*.5;hi=x+ow*.5
            if lo>left:self.wall((left+lo)/2,z,lo-left,h,y)
            if oy>0:self.wall(x,z,ow,oy,y)
            if h>oy+oh:self.wall(x,z,ow,h-oy-oh,y+oy+oh)
            self.arch(x,z-.20,y+oy,ow,oh,dr)
            left=hi
        if left<cx+w*.5:self.wall((left+cx+w*.5)/2,z,cx+w*.5-left,h,y)
    def room(self,x,z,w,d,h,y=0,door=True,fancy=False):
        front=z-d*.5;back=z+d*.5;left=x-w*.5;right=x+w*.5
        self.box(MORTAR,(x,y+.10,z),(w+.18,.20,d+.18))
        self.front(x,front,w,h,y,door,-w*.20 if door else 0)
        self.wall(x,back,w,h,y,sign=1)
        self.wall(left,z,d,h,y,axis=1,sign=-1)
        self.wall(right,z,d,h,y,axis=1,sign=1)
        # Roof terrace slab + a crenellated stone/parapet course (no stack copy).
        self.box(ROOF,(x,y+h+.06,z),(w+.17,.18,d+.17))
        for sign in (-1,1):
            self.wall(x,z+sign*d*.5,w,.26,y+h+.12,sign=sign,th=.24)
            self.wall(x+sign*w*.5,z,d,.26,y+h+.12,axis=1,sign=sign,th=.24)
            self.bands(x,z+sign*d*.5,w,y+h-.06,sign=sign)
            self.bands(x+sign*w*.5,z,d,y+h-.06,axis=1,sign=sign)
        for i in range(max(5,int(w/.56))):
            xx=left+.18+i*(w-.36)/max(4,int(w/.56)-1)
            for sign in (-1,1):
                self.box(LIME,(xx,y+h+.44,z+sign*d*.5),(.25,.19,.28),(.93,.90,.83,1))
        for i in range(max(4,int(d/.61))):
            zz=front+.25+i*(d-.50)/max(3,int(d/.61)-1)
            for sign in (-1,1):self.box(STONE,(x+sign*w*.5,y+h+.43,zz),(.28,.19,.28),(.93,.88,.78,1))
        for i in range(max(4,int(w/.66))):
            xx=left+.23+i*(w-.46)/max(3,int(w/.66)-1)
            self.beam((xx,y+h-.20,front-.28),(xx+.018,y+h-.20,front+.16),.052)
        if fancy:
            self.bands(x,front,w,y+h-.43)
            self.box(LIME,(x,y+.25,front-.19),(w,.095,.10))
    def paving(self,x,z,w,d):
        row=0; zz=z-d/2
        while zz<z+d/2-.04:
            ds=min(self.rng.uniform(.42,.58),z+d/2-zz)
            xx=x-w/2
            while xx<x+w/2-.04:
                ws=min(self.rng.uniform(.48,.72),x+w/2-xx);sh=self.rng.uniform(.78,.99)
                self.box(ROOF,(xx+ws/2,.022,zz+ds/2),(ws-.014,.055,ds-.014),(sh,sh*.98,sh*.91,1))
                xx+=ws
            zz+=ds;row+=1
    def yard(self,w,d,h=.9):
        for sign in (-1,1):self.wall(sign*w*.5,-.45,d,h,axis=1,sign=sign,th=.26)
        gap=1.65
        for sign in (-1,1):
            length=w/2-gap/2;self.wall(sign*(gap/2+length/2),-.45-d/2,length,h,th=.26)
            self.box(LIME,(sign*(gap/2+.14),.75,-.45-d/2),(.32,1.52,.34),(.94,.92,.85,1))
        self.paving(0,-2.2,w*.72,2.8)
    def shade(self,x,z,w,d,canopy=True):
        h=2.02
        for a in (-1,1):
            for b in (-1,1):self.beam((x+a*w/2,0,z+b*d/2),(x+a*w/2+.02,h,z+b*d/2),.071)
        for a in (-1,1):self.beam((x+a*w/2,h,z-d/2),(x+a*w/2,h,z+d/2),.07)
        for j in range(7):
            zz=z-d/2+.12+j*(d-.24)/6
            self.beam((x-w/2-.09,h+.05,zz),(x+w/2+.09,h+.05,zz),.045)
        if canopy:
            m=self.m(CANVAS)
            for i in range(8):
                a=-w/2+w*i/8;b=-w/2+w*(i+1)/8
                ya=h+.10-.17*math.sin(math.pi*i/8);yb=h+.10-.17*math.sin(math.pi*(i+1)/8)
                m.quad((x+a,ya,z-d/2),(x+a,ya,z+d/2),(x+b,yb,z+d/2),(x+b,yb,z-d/2),(.91,.87,.77,1),((i/8,0),(i/8,1),((i+1)/8,1),((i+1)/8,0)))
        self.box(WOOD,(x,.32,z+.26),(w*.79,.16,.65))
        for a in (-.30,.30):self.box(WOOD,(x+a*w,.14,z+.26),(.11,.28,.53))
        self.box(CLOTH,(x,.425,z+.26),(w*.75,.085,.59),(.81,.75,.69,1))
    def luxury_court(self,w,d,columns):
        # A raised marble courtyard, with individual slabs and polished metal
        # inlays. Ornament stays small and consistent with historical stonework.
        for iz in range(5):
            for ix in range(8):
                dx=w/8;dz=d/5
                self.box(MARBLE,(-w/2+(ix+.5)*dx,.080,-2.0-d/2+(iz+.5)*dz),(dx-.015,.065,dz-.015),(.98,.97,.91,1))
        self.box(GOLD,(0,.124,-2.0-d/2+.08),(w,.016,.038),(.98,.94,.82,1))
        for x in columns:
            for z in [-1.1]:
                self.box(MARBLE,(x,.19,z),(.61,.28,.61))
                self.box(MARBLE,(x,1.25,z),(.34,1.86,.34))
                self.box(GOLD,(x,.39,z),(.40,.052,.40))
                self.box(GOLD,(x,2.13,z),(.40,.052,.40))
                self.box(MARBLE,(x,2.23,z),(.56,.16,.56))
        # Real decorative panels rather than painted text. Gilded metal bosses.
        for x in (-3.5,3.5):
            self.box(GOLD,(x,.99,-4.3),(.19,.19,.065),(.94,.92,.78,1))
            self.box(MARBLE,(x,1.13,-4.3),(.34,.09,.35))
    def finish(self):return [(k,m.v,m.i,m.c) for k,m in self.s.items() if m.i]

def residence(level):
    # Independent new architectural plans rather than old-house tint/scale.
    a=Art(870+level)
    if level==1:
        a.room(0,1.70,4.92,4.32,2.68)
        a.yard(7.5,7.5,.77)
        a.shade(-2.45,-1.55,1.85,1.85)
    elif level==2:
        a.room(-1.58,1.50,4.75,4.78,2.90,fancy=True)
        a.room(2.46,2.18,3.01,3.20,2.47,door=False)
        a.yard(9.3,8.10,.94)
        a.shade(2.25,-1.66,2.58,2.25)
    elif level==3:
        a.room(-1.37,1.35,5.62,4.96,3.10,fancy=True)
        a.room(2.66,1.95,2.60,3.78,2.55,door=False)
        a.room(-1.65,2.0,3.43,2.90,2.46,y=3.22,door=False,fancy=True)
        a.yard(10.25,8.8,1.07)
        a.shade(2.10,-2.15,2.82,2.5)
        for i in range(12):
            h=.252*(i+1);a.box(ROOF,(1.76,h/2,2.50-i*.27),(.82,h,.265),(.92,.89,.84,1))
        a.box(LIME,(1.30,3.05,-.50),(1.10,.19,.83))
    elif level==4:
        # A larger manor, two linked reception wings and a decorated porch.
        a.room(-1.65,1.30,5.72,4.96,3.36,fancy=True)
        a.room(2.40,1.48,3.09,4.22,2.83,door=False,fancy=True)
        a.room(-1.50,1.92,3.50,3.15,2.62,y=3.48,door=False,fancy=True)
        a.yard(10.35,8.80,1.16)
        a.luxury_court(5.9,2.4,[-2.3,0.0,2.3])
        a.shade(2.6,-2.15,2.78,2.28)
        for i in range(13):
            h=.263*(i+1);a.box(MARBLE,(1.51,h/2,2.81-i*.28),(.84,h,.27))
        a.box(GOLD,(-1.55,3.51,-1.22),(5.53,.06,.09))
    else:
        # Distinguished historical villa: taller central reception, symmetric
        # side wings, furnished shaded terrace, marble paving and restrained
        # gilded trim. Fits within the approved parcel; no neighboring land.
        a.room(0,1.30,6.30,4.89,3.48,fancy=True)
        a.room(-3.78,2.0,1.78,3.62,2.73,door=False,fancy=True)
        a.room(3.78,2.0,1.78,3.62,2.73,door=False,fancy=True)
        a.room(0,1.68,4.12,3.74,2.78,y=3.60,door=False,fancy=True)
        a.yard(10.65,9.25,1.25)
        a.luxury_court(6.45,2.60,[-2.55,-.85,.85,2.55])
        for x in [-3.8,3.8]:
            a.shade(x,-2.14,1.7,1.96)
        for i in range(14):
            h=.255*(i+1);a.box(MARBLE,(3.55,h/2,2.66-i*.26),(.77,h,.25))
        for y in [3.50,6.36]:
            a.box(GOLD,(0,y,-1.10),(6.1 if y<5 else 4.02,.07,.095))
        for x in (-2.67,2.67):
            a.box(GOLD,(x,2.45,-1.17),(.23,.23,.08))
    return a.finish()

def council():
    a=Art(29)
    a.room(0,1.45,8.8,5.65,3.55,fancy=True)
    a.room(-.75,2.0,4.25,3.15,2.60,y=3.67,door=False,fancy=True)
    a.yard(10.8,9.25,1.02)
    a.shade(-3.12,-2.13,2.35,2.25);a.shade(3.12,-2.13,2.35,2.25)
    return a.finish()

def stall():
    a=Art(51);a.shade(0,0,3.2,2.45)
    # Market work table at front, shelf in the shade; physical timber joints.
    a.box(WOOD,(0,.88,-.60),(2.65,.13,.72),(.88,.83,.73,1))
    for x in (-1.11,1.11):
        for z in (-.84,-.34):a.beam((x,0,z),(x,.84,z),.065)
    a.box(WOOD,(0,.45,-.60),(2.25,.09,.55))
    return a.finish()

def valley():
    """A continuous three-dimensional mountain basin with varied folded strata.

    The surveyed village rectangle remains exactly level. The foreground
    alluvial apron transitions into irregular rounded foothills, a connected
    inner range, and a taller broad range behind it. A non-uniform indexed grid
    concentrates triangles on the relief rather than the flat town or horizon.
    """
    # Long, coarse cells on the entirely flat floor; relief sampled every
    # ~2 m on the closest ranges, ~4 m at far distance. Shared boundaries
    # and central-difference normals prevent seams between material groups.
    pos=[float(i) for i in range(0,89,8)]+[93.,95.]
    pos.extend(float(i) for i in range(97,240,2))
    pos.extend(float(i) for i in range(241,322,4))
    coord=[-v for v in pos[:0:-1]]+pos
    n=len(coord)

    # Local mountain groups, not repeating radial sine ridges. Broad
    # neighbouring massifs overlap to make elongated crests, lower saddles
    # and open passages. Their orientations and proportions vary individually.
    rng=random.Random(726914)
    masses=[]
    for count,radius,height_lo,height_hi,w_lo,w_hi in [
        (11,163.,32.,55.,26.,45.),
        (13,246.,46.,74.,33.,54.),
        (8,306.,30.,53.,27.,45.),
    ]:
        phase=rng.uniform(0,math.tau)
        for j in range(count):
            a=phase+math.tau*j/count+rng.uniform(-.18,.18)
            r=radius+rng.uniform(-19.,17.)
            # A mass is stretched along its own folded geological direction.
            heading=a+math.pi/2+rng.uniform(-.65,.65)
            masses.append((r*math.cos(a),r*math.sin(a),math.cos(heading),math.sin(heading),
                rng.uniform(w_lo,w_hi),rng.uniform(17.,31.),rng.uniform(height_lo,height_hi)))

    def height(x,z):
        # The surveyed town, plots, roads and fountains never change level.
        d=max(abs(x)-95.,abs(z)-93.,0.)
        if d<=0.:return -.035
        # Eroded alluvial fans blend gradually into the outer hills.
        foot=fade(min(d/34.,1.))
        wx=x+9*fbm(x*.020,z*.021,331,n=3)
        wz=z+9*fbm(z*.025,x*.020,827,n=3)
        weights=[]
        for cx,cz,dx,dz,major,minor,top in masses:
            vx=wx-cx;vz=wz-cz
            u=(vx*dx+vz*dz)/major
            v=(-vx*dz+vz*dx)/minor
            q=u*u+v*v
            if q<8.5:
                # Continuous raised landforms with gentler lower skirt.
                weights.append(top*math.exp(-q*.72))
        largest=max(weights,default=0.)
        joined=largest+min(16.,max(0.,sum(weights)-largest)*.16)
        # Broad asymmetrical shoulders and shallow natural drainage.
        # Low-amplitude smooth noise, no sharp folded abs() creases or
        # excessive micro-elevation on a mountain-scale surface.
        shape=fbm(wx*.034,wz*.034,614,n=3)
        detail=fbm(wx*.087,wz*.071,141,n=2)
        wash=fbm(wx*.026+wz*.009,wz*.044,915,n=3)
        relief=(8.5*shape+2.8*detail-3.5*max(0.,wash))*min(1.,joined/24.)
        return -.035+foot*max(0.,joined+relief)

    heights=[height(x,z) for z in coord for x in coord]
    # Weathering: four diffusion passes round sharp crests while preserving
    # connected large-scale erosion valleys. Weighted slopes are continuous
    # across the adaptive grid; the flat town is an immutable boundary.
    for _ in range(4):
        softened=heights[:]
        for j in range(1,n-1):
            z=coord[j]
            for i in range(1,n-1):
                x=coord[i]
                if abs(x)<=95. and abs(z)<=93.:continue
                k=j*n+i
                h=heights[k]
                mean=.25*(heights[k-1]+heights[k+1]+heights[k-n]+heights[k+n])
                softness=.21*fade(min(max(abs(x)-95.,abs(z)-93.,0.)/12.,1.))
                softened[k]=max(-.035,h+(mean-h)*softness)
        heights=softened
    v=[];colors=[]
    for j,z in enumerate(coord):
        ja=max(0,j-1);jb=min(n-1,j+1)
        for i,x in enumerate(coord):
            ia=max(0,i-1);ib=min(n-1,i+1)
            y=heights[j*n+i]
            gx=(heights[j*n+ib]-heights[j*n+ia])/(coord[ib]-coord[ia])
            gz=(heights[jb*n+i]-heights[ja*n+i])/(coord[jb]-coord[ja])
            no=unit((-gx,1.,-gz))
            v.append((x,y,z,*no,x/3.7,z/3.7))
            g=.91+.12*fbm(x*.09,z*.09,181,n=3)
            colors.append((g,g*.99,g*.95,1))
    groups={GROUND:[],GRASS:[],MOUNTAIN:[]}
    for j in range(n-1):
        z=(coord[j]+coord[j+1])*.5
        for i in range(n-1):
            x=(coord[i]+coord[i+1])*.5;a=j*n+i;b=a+1;c=a+n;d=c+1
            if min(heights[k] for k in (a,b,c,d))>1.25:k=MOUNTAIN
            elif (abs(x)>95 or abs(z)>93) and max(heights[t] for t in (a,b,c,d))<1.6:k=GRASS
            else:k=GROUND
            groups[k].extend((a,c,b,b,c,d))
    assert 50.<max(heights)<95. and min(heights)>=-.035
    assert len(v)<48000, "Terrain vertex budget"
    out=[]
    for k,ind in groups.items():
        if not ind:continue
        used=sorted(set(ind));remap={old:new for new,old in enumerate(used)}
        scale=9.5 if k==MOUNTAIN else (4 if k==GRASS else 3.7)
        rows=[(*v[i][:6],v[i][0]/scale,v[i][2]/scale) for i in used]
        out.append((k,rows,[remap[i] for i in ind],[colors[i] for i in used]))
    return out
