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
    def rotated_window_wall(self,x,z,w,h,y,angle):
        # A real recessed opening on every side; transform the authored masonry
        # and its normal/UV data rather than sticking a flat picture to a wall.
        other=Art(self.rng.randrange(1<<30))
        other.front(0,0,w,h,y,door=False)
        ca,sa=math.cos(angle),math.sin(angle)
        for key,mesh in other.s.items():
            dst=self.m(key);base=len(dst.v)
            dst.v.extend((x+px*ca+pz*sa,py,z-px*sa+pz*ca,nx*ca+nz*sa,ny,-nx*sa+nz*ca,u,v)
                         for px,py,pz,nx,ny,nz,u,v in mesh.v)
            dst.i.extend(base+i for i in mesh.i);dst.c.extend(mesh.c)
    def tower(self,x,z,r,h,ornate=False):
        # Polygonal historical bastion. Separate masonry faces, slightly
        # projecting limestone courses, rooftop terrace and raised merlons.
        sides=8
        def ring(a,rad,y):return(x+rad*math.cos(a),y,z+rad*math.sin(a))
        mortar=self.m(MORTAR);stones=self.m(STONE);lime=self.m(LIME)
        for j in range(sides):
            a=math.tau*j/sides+math.pi/8;b=a+math.tau/sides
            mortar.quad(ring(a,r,0),ring(a,r,h),ring(b,r,h),ring(b,r,0),(.88,.84,.77,1))
            rows=max(5,int(h/.27));pieces=max(2,int(2*r*math.sin(math.pi/8)/.29))
            def face(t,y,offset=.018):
                aa=ring(a,r+offset,y);bb=ring(b,r+offset,y)
                return tuple(aa[i]*(1-t)+bb[i]*t for i in range(3))
            for row in range(rows):
                bottom=row*h/rows+.009;top=(row+1)*h/rows-.009
                # stagger joints, keeping every stone within its individual face.
                cuts=[0.0]+[(k+.5*(row%2))/pieces for k in range(1,pieces)]+[1.0]
                for lo,hi in zip(cuts,cuts[1:]):
                    lo+=.012;hi-=.012;shade=self.rng.uniform(.82,1.0)
                    stones.quad(face(lo,bottom),face(lo,top),face(hi,top),face(hi,bottom),(shade,shade*.98,shade*.93,1))
            for height,rad in [(0.18,r+.065),(h-.20,r+.075)]:
                lime.quad(ring(a,rad,height-.06),ring(a,rad,height+.06),ring(b,rad,height+.06),ring(b,rad,height-.06),(.98,.95,.87,1))
            # A genuinely modeled parapet wall with eight solid raised merlons.
            lime.quad(ring(a,r+.035,h),ring(a,r+.035,h+.22),ring(b,r+.035,h+.22),ring(b,r+.035,h),(.94,.92,.84,1))
            roof=self.m(ROOF)
            roof.triangle(((x,h+.02,z),ring(b,r,h+.02),ring(a,r,h+.02)),((.5,.5),(1,0),(0,0)),(.94,.91,.85,1))
            pa=ring(a,r-.025,h+.33); self.box(STONE,pa,(.27,.25,.27),(.96,.92,.83,1))
            if ornate:
                metal=self.m(GOLD);rad=r+.082
                metal.quad(ring(a,rad,h-.37),ring(a,rad,h-.32),ring(b,rad,h-.32),ring(b,rad,h-.37),(.95,.9,.71,1))
    def room(self,x,z,w,d,h,y=0,door=True,fancy=False):
        front=z-d*.5;back=z+d*.5;left=x-w*.5;right=x+w*.5
        self.box(MORTAR,(x,y+.10,z),(w+.18,.20,d+.18))
        self.front(x,front,w,h,y,door,-w*.20 if door else 0)
        self.rotated_window_wall(x,back,w,h,y,math.pi)
        self.rotated_window_wall(left,z,d,h,y,math.pi/2)
        self.rotated_window_wall(right,z,d,h,y,-math.pi/2)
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
    # All five homes are different fortified historical courtyard plans. Their
    # outer envelope remains within 10.7 x 9.6 m; local +Z is the private farm side.
    a=Art(870+level)
    if level==1:
        a.room(0,1.43,6.25,4.55,3.05)
        a.yard(9.30,8.30,1.00)
        for x in (-3.53,3.53):a.tower(x,2.64,.83,3.55)
        a.shade(-2.64,-2.35,2.15,1.78)
    elif level==2:
        a.room(-1.24,1.34,5.88,4.68,3.35,fancy=True)
        a.room(3.08,1.73,2.42,3.48,2.88,door=False)
        a.yard(9.80,8.55,1.08)
        a.tower(-4.05,2.65,.93,4.06)
        a.tower(4.02,2.64,.78,3.26)
        a.shade(2.71,-2.28,2.58,1.91)
    elif level==3:
        a.room(-1.13,1.33,6.41,4.90,3.45,fancy=True)
        a.room(3.18,1.88,2.32,3.62,2.94,door=False)
        a.room(-1.38,1.82,4.35,3.25,2.67,y=3.57,door=False,fancy=True)
        a.yard(10.25,8.85,1.18)
        for x in (-4.08,4.01):a.tower(x,2.67,.95,4.42)
        a.shade(2.71,-2.30,2.58,2.16)
        for i in range(13):
            h=.263*(i+1);a.box(ROOF,(2.04,h/2,2.74-i*.27),(.82,h,.265),(.92,.89,.84,1))
    elif level==4:
        a.room(-1.48,1.36,6.15,5.04,3.62,fancy=True)
        a.room(3.02,1.45,2.66,4.30,3.13,door=False,fancy=True)
        a.room(-1.40,1.85,4.24,3.46,2.87,y=3.74,door=False,fancy=True)
        a.yard(10.42,9.05,1.32)
        for x in (-4.04,4.04):a.tower(x,2.76,1.00,4.91,True)
        a.luxury_court(5.95,2.4,[-2.3,0.0,2.3])
        a.shade(3.12,-2.43,2.25,2.04)
        for i in range(14):
            h=.255*(i+1);a.box(MARBLE,(2.05,h/2,2.81-i*.27),(.82,h,.26))
        a.box(GOLD,(-1.45,3.71,-1.28),(5.96,.06,.09))
    else:
        # Palace-like residence: high keep, broad side wings, octagonal towers,
        # carved stone symmetry and marble courtyard, gold only on ornate trims.
        a.room(0,1.30,6.42,5.05,3.80,fancy=True)
        a.room(-3.77,1.84,2.35,3.92,3.20,door=False,fancy=True)
        a.room(3.77,1.84,2.35,3.92,3.20,door=False,fancy=True)
        a.room(0,1.65,4.77,3.74,3.05,y=3.92,door=False,fancy=True)
        a.yard(10.60,9.25,1.42)
        for x in (-4.07,4.07):a.tower(x,2.76,1.03,5.57,True)
        a.luxury_court(6.50,2.65,[-2.55,-.85,.85,2.55])
        for x in (-3.82,3.82):a.shade(x,-2.49,1.75,1.95)
        for i in range(15):
            h=.25*(i+1);a.box(MARBLE,(3.35,h/2,2.82-i*.25),(.76,h,.245))
        for y in (3.82,6.95):
            a.box(GOLD,(0,y,-1.25),(6.28 if y<5 else 4.56,.07,.095))
        for x in (-2.67,2.67):a.box(GOLD,(x,2.65,-1.25),(.23,.23,.08))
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
    """A continuous valley with a level settled floor and layered, asymmetric
    mountain chains. Natural gullies and alternating weathered rock strata
    replace the old smooth circular hill profile; the approved map is unchanged."""
    n=221;ext=200;step=2*ext/(n-1)
    def height(x,z):
        d=max(abs(x)-95,abs(z)-93,0)
        if d<=0:return -.035
        a=math.atan2(z,x);r=math.hypot(x,z)
        ramp=fade(min(max((d-5)/27,0),1.))
        wx=x+8.0*fbm(x*.035,z*.035,251,n=3)
        wz=z+8.0*fbm(x*.035,z*.035,387,n=3)
        peak=156+12*math.sin(a*3+.7)+8*math.sin(a*7-1.8)+4*math.cos(a*13)
        back=186+9*math.cos(a*5-.8)
        crest=math.exp(-((r-peak)/19)**2)
        rear=math.exp(-((r-back)/25)**2)
        # Warped ridges make individually sculpted ribs and eroded gullies.
        rib=(1-abs(fbm(wx*.074,wz*.074,614,n=4)))**2
        fine=(1-abs(fbm(wx*.21,wz*.20,32,n=3)))**2
        asym=.66+.21*math.sin(a*5+1.1)+.12*math.cos(a*9-.6)
        h=(37+22*rib+7*fine)*crest*asym+(26+19*rib)*rear
        h+=3.3*fbm(wx*.18,wz*.18,141,n=3)+2*math.sin((wx*.17+wz*.08)+rib*2)*crest
        return -.035+ramp*max(0,h)
    heights=[]
    for j in range(n):
        z=-ext+j*step
        for i in range(n):
            x=-ext+i*step
            heights.append(height(x,z))
    def sample(i,j):return heights[max(0,min(n-1,j))*n+max(0,min(n-1,i))]
    v=[];colors=[]
    for j in range(n):
        z=-ext+j*step
        for i in range(n):
            x=-ext+i*step;y=sample(i,j)
            no=unit((sample(i-1,j)-sample(i+1,j),2*step,sample(i,j-1)-sample(i,j+1)))
            v.append((x,y,z,*no,x/3.7,z/3.7))
            fine=fbm(x*.115,z*.115,181,n=3)
            broad=fbm(x*.025,z*.025,791,n=3)
            g=.92+.10*fine+.09*broad
            if y>2.0:
                bands=.025*math.sin(y*.68+x*.018+z*.012)
                g*=.9+.11*no[1]+bands
            colors.append((max(.62,g),max(.62,g*.99),max(.58,g*.95),1))
    groups={GROUND:[],GRASS:[],MOUNTAIN:[]}
    for j in range(n-1):
        z=-ext+(j+.5)*step
        for i in range(n-1):
            x=-ext+(i+.5)*step;a=j*n+i;b=a+1;c=a+n;d=c+1
            hs=[heights[k] for k in (a,b,c,d)];edge=max(abs(x)/95,abs(z)/93)
            field=fbm(x*.031,z*.035,1927,n=3)
            # Irregular lush margins with winding clear earth paths, not a
            # perfect rectangular texture boundary. Keep house plots flat.
            grassy=edge>.90+.10*field or (edge>.71 and field>.19)
            if min(hs)>3.1 or (max(hs)>2.2 and max(hs)-min(hs)>1.25):k=MOUNTAIN
            elif grassy and max(hs)<3.3:k=GRASS
            else:k=GROUND
            groups[k].extend((a,c,b,b,c,d))
    out=[]
    for k,ind in groups.items():
        if not ind:continue
        used=sorted(set(ind));remap={old:new for new,old in enumerate(used)}
        scale=9.5 if k==MOUNTAIN else (4 if k==GRASS else 3.7)
        rows=[(*v[i][:6],v[i][0]/scale,v[i][2]/scale) for i in used]
        out.append((k,rows,[remap[i] for i in ind],[colors[i] for i in used]))
    return out
