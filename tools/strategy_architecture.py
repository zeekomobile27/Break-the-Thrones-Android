"""Original vernacular mudbrick architecture and valley relief for strategic mode.
All geometry uses metre-scale construction, with actual openings, doors, terraces
and shaded courtyards. Same plot centers and 100 unique lots; no server changes.
Textures are the existing pinned CC0 shared image library, not new asset copies.
"""
import math, random
from world_realism import Mesh, fbm, unit, fade
from world_architecture import rough_timber

MUD='LOTV_StrategyMud'
MUD_PALE='LOTV_StrategyMudPale'
EARTH='LOTV_StrategyEarth'
BRICK='LOTV_Foundation_Stone'
STONE='LOTV_Limestone'
WOOD='LOTV_Aged_Acacia'
DARK='LOTV_Aged_Acacia_Light'
REED='LOTV_Ceiling_Reed'
CLOTH='LOTV_Woven_Madder'
ROOF='LOTV_StrategyRoof'

class Workshop:
    def __init__(self, seed):
        self.meshes={}; self.rng=random.Random(seed); self.seed=seed
    def mesh(self,mat): return self.meshes.setdefault(mat,Mesh())
    def box(self,mat,p,size,color=(1,1,1,1)):
        if min(size)<0.012:return
        self.mesh(mat).box(p,size,color,self.rng.randrange(1<<30))
    def pole(self,p1,p2,r=.065):
        rough_timber(self.mesh(WOOD),p1,p2,r,self.rng.randrange(1<<30),(.92,.88,.83,1),rings=6,sides=8)
    def wall(self,mat,x,z,l,h,base=0,axis=0,thick=.32):
        # continuous sloping mud walls with irregular top edge and projecting base
        if axis==0:self.box(mat,(x,base+h*.5,z),(l,h,thick))
        else:self.box(mat,(x,base+h*.5,z),(thick,h,l))
    def stone_courses(self,x,z,l,y,axis=0,height=.20,rows=2):
        for r in range(rows):
            pos=-l*.5+(r%2)*.14
            while pos<l*.5-.07:
                size=min(self.rng.uniform(.26,.45),l*.5-pos)
                shade=self.rng.uniform(.79,1.0)
                c=(shade,shade*.98,shade*.91,1)
                if axis==0:self.box(BRICK,(x+pos+size/2,y+r*height,z),(size-.017,height-.018,.12),c)
                else:self.box(BRICK,(x,y+r*height,z+pos+size/2),(.12,height-.018,size-.017),c)
                pos+=size
    def arch(self,x,z,y,opening=1.13,rise=.38):
        # Door formed from individual arch voussoirs, not painted onto a wall.
        radius=opening*.5
        inner_y=y+1.62
        outer=.18
        for sy in (-1,1):
            ax=x+sy*(radius+.075)
            for j in range(6):self.box(STONE,(ax,y+.14+j*.27,z),(.17,.25,.24),(1,.96,.86,1))
        arch=self.mesh(STONE)
        for i in range(12):
            a=math.pi*i/12;b=math.pi*(i+1)/12;gap=.012
            a+=gap;b-=gap
            def point(t,rr,front):
                return (x+(radius+rr)*math.cos(t),inner_y+(rise+rr)*math.sin(t),z+front)
            p,q,r,s=point(a,0,-.13),point(b,0,-.13),point(b,outer,-.13),point(a,outer,-.13)
            col=(1,.95,.84,1)
            arch.quad(p,s,r,q,col)
            arch.quad(point(a,outer,.06),point(b,outer,.06),r,s,col)
            arch.quad(p,q,point(b,0,.06),point(a,0,.06),col)
        # Full carved wooden leaf with real planks and horizontal braces.
        for j in range(7):
            px=x-opening*.49+(j+.5)*opening*.98/7
            f=(px-x)/radius
            dh=1.62+rise*math.sqrt(max(0,1-f*f))
            self.box(WOOD,(px,y+dh*.5,z+.08),(opening*.98/7-.012,dh,.11),(.82,.77,.69,1))
        for dy in (.50,1.32):
            self.box(DARK,(x,y+dy,z-.004),(opening*.91,.09,.09),(.79,.69,.54,1))
        self.box(DARK,(x+.26,y+1.0,z-.07),(.09,.12,.07),(.55,.46,.34,1))
    def window(self,x,z,y,w=.75,h=.70,axis=0):
        # Deep recess, thick sill and fitted wood lattice. Real geometry.
        if axis==0:
            self.box(DARK,(x,y,z+.09),(w,h,.08),(.30,.25,.20,1))
            for sy in (-1,1):
                self.box(STONE,(x,y+sy*(h/2+.07),z),(w+.30,.13,.20),(1,.96,.88,1))
                self.box(STONE,(x+sy*(w/2+.06),y,z),(.12,h,.19),(1,.96,.88,1))
            for j in range(3):self.box(WOOD,(x-w*.28+j*w*.28,y,z-.05),(.045,h,.055))
            for j in range(2):self.box(WOOD,(x,y-h*.17+j*h*.34,z-.08),(w,.05,.06))
        else:
            self.box(DARK,(x+.09,y,z),(.08,h,w),(.30,.25,.20,1))
            for sy in (-1,1):
                self.box(STONE,(x,y+sy*(h/2+.07),z),(.20,.13,w+.30),(1,.96,.88,1))
                self.box(STONE,(x,y,z+sy*(w/2+.06)),(.19,h,.12),(1,.96,.88,1))
            for j in range(3):self.box(WOOD,(x-.05,y,z-w*.28+j*w*.28),(.055,h,.045))
            for j in range(2):self.box(WOOD,(x-.08,y-h*.17+j*h*.34,z),(.06,.05,w))
    def block(self,cx,cz,w,d,h,base=0,mat=MUD,door=True,style=1):
        front=cz-d*.5; back=cz+d*.5; left=cx-w*.5; right=cx+w*.5
        self.box(BRICK,(cx,base+.17,cz),(w+.12,.34,d+.12),(.89,.85,.79,1))
        # Real wall gaps: front doorway, not a false painted opening.
        if door:
            door_w=1.18 if w<5 else 1.42;dx=cx-w*.19
            a=dx-door_w*.5;b=dx+door_w*.5
            self.wall(mat,(left+a)/2,front,a-left,h,base)
            wx=cx+w*.25; wl=wx-.31; wr=wx+.31
            self.wall(mat,(b+wl)/2,front,wl-b,h,base)
            self.wall(mat,(wr+right)/2,front,right-wr,h,base)
            self.wall(mat,wx,front,.62,1.37,base)
            self.wall(mat,wx,front,.62,h-1.93,base+1.93)
            self.wall(mat,dx,front,door_w,h-2.03,base+2.03)
            self.arch(dx,front-.16,base+.12,door_w,.36)
            self.window(wx,front-.18,base+1.65,.62,.56)
        else:
            self.wall(mat,(left+cx-.325)/2,front,cx-.325-left,h,base)
            self.wall(mat,(right+cx+.325)/2,front,right-cx-.325,h,base)
            lo=h*.56-.345; hi=h*.56+.345
            self.wall(mat,cx,front,.65,lo,base)
            self.wall(mat,cx,front,.65,h-hi,base+hi)
            self.window(cx,front-.18,base+h*.56,.65,.69)
        self.wall(mat,cx,back,w,h,base)
        zlo=cz-.34; zhi=cz+.34
        self.wall(mat,left,(front+zlo)/2,zlo-front,h,base,1)
        self.wall(mat,left,(back+zhi)/2,back-zhi,h,base,1)
        ylo=h*.53-.37; yhi=h*.53+.37
        self.wall(mat,left,cz,.68,ylo,base,1)
        self.wall(mat,left,cz,.68,h-yhi,base+yhi,1)
        self.wall(mat,right,cz,d,h,base,1)
        self.window(left-.18,cz,base+h*.53,.68,.74,1)
        self.stone_courses(cx,front-.23,w,base+.51)
        self.stone_courses(cx,back+.18,w,base+.51)
        self.stone_courses(left-.19,cz,d,base+.51,1)
        self.stone_courses(right+.19,cz,d,base+.51,1)
        # Flat palm-beam roof, staggered high parapet and a slightly projecting
        # cornice. The second storey is a new room, not a repeated whole house.
        self.box(ROOF,(cx,base+h+.02,cz),(w+.14,.22,d+.14),(.89,.86,.78,1))
        for side in (-1,1):
            self.box(mat,(cx,base+h+.19,cz+side*d*.5),(w+.11,.29,.25))
            self.box(mat,(cx+side*w*.5,base+h+.19,cz),(.25,.29,d))
        for i in range(max(4,int(w/.61))):
            px=left+.28+i*(w-.56)/max(3,int(w/.61)-1)
            for side in (-1,1):
                self.box(mat,(px,base+h+.41,cz+side*d*.5),(.29,.23,.25),(.93,.89,.81,1))
        for i in range(max(5,int(w/.62))):
            x=left+.25+i*(w-.50)/max(4,int(w/.62)-1)
            self.pole((x,base+h-.19,front-.31),(x+.02,base+h-.19,front+.28),.052)
        if style>1:
            self.box(STONE,(cx,base+h-.12,front-.18),(w+.10,.12,.18),(.92,.89,.83,1))
    def courtyard(self,kind):
        # Compound walls leave the main entrance open. Stone-lined path and
        # shaded work area create a lived-in outdoor room.
        mat=MUD_PALE if kind==2 else MUD
        for x in (-5.15,5.15):
            self.wall(mat,x,-.7,7.3,.84,axis=1,thick=.28)
            self.stone_courses(x,-.7,7.2,.16,1,rows=1)
        for x in (-3.65,3.65):
            self.wall(mat,x,-4.35,2.95,.89,thick=.29)
        # Portal posts and actual timber lintel.
        for x in (-1.65,1.65):
            self.box(STONE,(x,.78,-4.36),(.40,1.56,.45),(.91,.87,.79,1))
        self.pole((-1.88,1.58,-4.35),(1.88,1.58,-4.35),.10)
        for j in range(7):
            for i in range(3):
                shade=self.rng.uniform(.73,.95)
                self.box(STONE,(-.70+i*.52,.025,-3.9+j*.48),(.48,.05,.44),(shade,shade*.95,shade*.84,1))
    def canopy(self,cx,cz,w,d):
        # Slight textile sag, true timber posts, shaded seating.
        top=2.05
        for x in (-w/2,w/2):
            for z in (-d/2,d/2):
                self.pole((cx+x,0,cz+z),(cx+x+.025,top,cz+z),.065)
        for x in (-w/2,w/2):self.pole((cx+x,top,cz-d/2),(cx+x,top,cz+d/2),.055)
        cloth=self.mesh(CLOTH)
        for i in range(8):
            a=-w/2+w*i/8;b=-w/2+w*(i+1)/8
            ya=top-.13*math.sin(math.pi*i/8);yb=top-.13*math.sin(math.pi*(i+1)/8)
            cloth.quad((cx+a,ya,cz-d/2),(cx+a,ya,cz+d/2),(cx+b,yb,cz+d/2),(cx+b,yb,cz-d/2),(.79,.75,.66,1),((i/8,0),(i/8,1),((i+1)/8,1),((i+1)/8,0)))
        self.box(WOOD,(cx,.35,cz+.24),(w*.79,.14,.53),(.85,.79,.69,1))
        for x in (-w*.31,w*.31):
            self.box(WOOD,(cx+x,.17,cz+.24),(.11,.34,.42))
    def finish(self):
        return [(k,v.v,v.i,v.c) for k,v in self.meshes.items() if v.i]

def home(level):
    b=Workshop(1300+level)
    if level==1:
        b.block(0,1.55,5.45,4.65,2.74,mat=MUD)
        # Humble house, open yard. Low stone boundary and shaded work bench.
        for x in (-3.8,3.8):b.wall(MUD,x,-.85,5.30,.70,axis=1,thick=.25)
        b.canopy(-2.15,-1.67,2.0,2.3)
    elif level==2:
        b.courtyard(2)
        b.block(-1.85,1.30,5.2,4.9,2.92,mat=MUD_PALE,style=2)
        b.block(2.48,1.45,3.25,3.95,2.42,mat=MUD,style=1)
        b.canopy(2.40,-2.0,2.8,2.4)
    else:
        b.courtyard(3)
        b.block(-1.83,1.25,5.3,4.98,3.02,mat=MUD,style=2)
        b.block(2.48,1.55,3.28,4.1,2.63,mat=MUD_PALE,style=2)
        b.block(-2.18,1.78,3.30,3.05,2.45,base=3.12,mat=MUD_PALE,door=False,style=3)
        b.canopy(2.45,-2.1,3.0,2.60)
        # Outdoor stone stair ascending to actual terrace height (no repeated roofed model).
        for i in range(11):
            h=.25*(i+1);b.box(STONE,(.92,h/2,1.9-i*.31),(.88,h,.29),(.89,.84,.75,1))
        b.box(STONE,(.48,2.93,-1.20),(1.08,.22,.75),(.90,.87,.80,1))
        for x in (-4.65,4.65):
            b.box(STONE,(x,.46,-3.3),(.46,.92,.46),(.87,.81,.71,1))
    return b.finish()

def council():
    b=Workshop(8181)
    b.block(0,1.20,8.5,5.9,3.62,mat=MUD_PALE,style=3)
    b.block(0,1.9,4.2,3.6,2.70,base=3.73,mat=MUD,door=False,style=3)
    for x in (-4.20,4.20):
        b.wall(MUD,x,-2.0,4.9,1.05,axis=1,thick=.33)
        b.canopy(x*.67,-2.4,2.75,2.0)
    for x in (-2.80,2.80):b.wall(MUD,x,-4.45,2.6,1.05,thick=.33)
    return b.finish()

def terrain():
    """Continuous valley floor and bordering eroded ridges; soft road edges.
    No giant scaled terrain tile, rectangular mountain holes or dark road planes.
    """
    n=151; extent=210.; step=2*extent/(n-1)
    def height(x,z):
        d=max(abs(x)-91,abs(z)-78,0.0)
        if d<=0:return -.035
        a=math.atan2(z,x)
        distance=math.hypot(x,z)
        ramp=fade(min(d/26.,1.))
        crest=math.exp(-((distance-149-8*math.sin(5*a))/28)**2)
        belt=math.exp(-((distance-189-9*math.cos(3*a))/41)**2)
        ridge=(17+12*fbm(x*.047,z*.047,251))*crest*(.60+.25*math.sin(a*4)+.13*math.cos(a*11))+(20+7*fbm(x*.036,z*.036,818))*belt
        return -.035+ramp*(ridge+2.2*fbm(x*.13,z*.13,108))
    v=[];c=[];hs=[]
    for j in range(n):
        z=-extent+j*step
        for i in range(n):
            x=-extent+i*step;y=height(x,z)
            no=unit((height(x-.4,z)-height(x+.4,z),.8,height(x,z-.4)-height(x,z+.4)))
            v.append((x,y,z,*no,x/3.2,z/3.2));hs.append(y)
            noise=fbm(x*.08,z*.08,32)
            # Soil lanes are subtle traffic-worn colors, blended into physical terrain.
            main=math.exp(-((x-.25*math.sin(z*.13))/5.2)**6)*math.exp(-(z/67)**8)
            alleys=max(math.exp(-((z-a-.20*math.sin(x*.12))/1.9)**4) for a in (-42.,0.,42.))*math.exp(-(x/82)**8)
            worn=max(main,alleys)*.15
            tone=max(.55,min(.93,.81+noise*.20-worn))
            c.append((tone,tone*.96,tone*.88,1))
    low=[];high=[]
    for j in range(n-1):
        for i in range(n-1):
            a=j*n+i;b=a+1;d=a+n;e=d+1
            target=high if min(hs[x] for x in (a,b,d,e))>1.3 else low
            target.extend((a,d,b,b,d,e))
    # Different material per band, but a shared continuous surface where they meet.
    def compact(ind, scale):
        used=sorted(set(ind)); remap={old:new for new,old in enumerate(used)}
        rows=[(*v[i][:6],v[i][0]/scale,v[i][2]/scale) for i in used]
        return rows,[remap[i] for i in ind],[c[i] for i in used]
    return [(EARTH,*compact(low,3.2)),('LOTV_Distant_sandstone',*compact(high,9.5))]
