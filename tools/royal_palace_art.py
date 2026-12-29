"""Original royal seat of the valley: a walk-around monumental historical palace.

Metre-scale carved marble, gilded metalwork, a three-storey secular royal keep,
stepped terraces, fortified square towers, twin water gardens and a fountain. Shared existing
CC0 PBR marble, masonry, plaster and timber textures; no new bitmap assets.
Local bounds [-13, 0, -15] to [13, 20, 15]. Front faces south (+Z).
"""
from math import sin, cos, pi, tau, sqrt
from reference_village_art import Art, MARBLE, GOLD, STONE, LIME, WOOD, CLOTH
from world_props import lathe, pipe
from world_realism import Mesh

GILT = "LOTV_RoyalGilt"
WATER = "LOTV_RoyalWater"
WHITE = (1., .99, .96, 1.)
CREAM = (.97, .94, .87, 1.)
DARKWOOD = (.63, .55, .46, 1.)

class Palace(Art):
    def lathe(self, material, x, z, y, profile, color=WHITE, sides=32):
        lathe(self.m(material),(x,y,z),profile,color,sides,self.rng.randrange(1<<30),0.0)

    def cylinder(self, material, x,z,y,r,h,color=WHITE,sides=24):
        self.lathe(material,x,z,y,[(0,0),(0,r),(h,r),(h,0)],color,sides)

    def ornament(self, x, y, z, radius=.25, horizontal=False):
        # Eight-point hammered metal star and central marble stud: volume
        # rather than a printed decorative motif.
        pts=[]
        for i in range(17):
            a=i*pi/8; r=radius if i%2==0 else radius*.47
            pts.append((x+r*cos(a),y+r*sin(a),z))
        pipe(self.m(GOLD),pts,.025,WHITE,5)
        self.box(GILT,(x,y,z+.012),(.075,.075,.055))

    def archway(self,x,z,y,width,jamb,rise,depth=.30,side=1,closed=False):
        """Pointed horseshoe ring, recessed real opening, projecting voussoirs."""
        half=width*.5; thickness=.25 if width<3 else .38; q=side
        def curve(t,offset,zz):
            # Smooth shoulders, gently peaked Islamic arch crown.
            xx=cos(t)*(half+offset); yy=(rise+offset)*pow(sin(t),.72)
            return (x+xx,y+jamb+yy,zz)
        front=z+q*depth*.5; back=z-q*depth*.5
        for k in range(20):
            a=k*pi/20;b=(k+1)*pi/20
            # Extruded stone arch voussoirs. Both orientations retain faces.
            f0=curve(a,0,front);f1=curve(b,0,front)
            g0=curve(a,thickness,front);g1=curve(b,thickness,front)
            bb0=curve(a,thickness,back);bb1=curve(b,thickness,back)
            c0=curve(a,0,back);c1=curve(b,0,back)
            col=WHITE if k%2 else CREAM
            for vertices in ((f0,g0,g1,f1),(c1,bb1,bb0,c0),(g0,bb0,bb1,g1),(c0,f0,f1,c1)):
                self.m(MARBLE).quad(*(vertices if q>0 else tuple(reversed(vertices))),col)
        for i in (-1,1):
            self.box(MARBLE,(x+i*(half+thickness*.5),y+jamb*.5,z),(thickness,jamb,depth),WHITE)
            self.box(GILT,(x+i*(half+.07),y+jamb*.5,front+q*.025),(.06,jamb,.065),WHITE)
        p=[curve(i*pi/30,thickness*.54,front+q*.025) for i in range(31)]
        pipe(self.m(GILT),p,.041,WHITE,6)
        if closed:
            # Deep carved timber double leaf fits the actual arched aperture.
            for i in range(14):
                px=x-half+(i+.5)*width/14
                frac=(px-x)/half
                hh=jamb+rise*pow(sqrt(max(0,1-frac*frac)),.72)
                self.box(WOOD,(px,y+hh*.5,z-q*.10),(width/14-.018,hh,.17),DARKWOOD)
            for h in (.40,jamb*.52,jamb-.14):
                self.box(GILT,(x,y+h,z-q*.10+q*.10),(width*.94,.09,.085))
                for i in range(10):
                    self.box(GOLD,(x-width*.45+i*width*.10,y+h,z+q*.038),(.078,.078,.052))
            for i in (-1,1):
                self.ornament(x+i*width*.25,y+jamb*.70,z+q*.03,width*.12)

    def column(self,x,z,y,h,r=.24):
        self.box(MARBLE,(x,y+.14,z),(r*3.25,.28,r*3.25),CREAM)
        self.lathe(MARBLE,x,z,y+.22,[(0,r*1.22),(.12,r*1.35),(.24,r), (h-.55,r*.84),(h-.38,r*.96),(h-.30,r*1.30),(h-.23,r*1.30)],WHITE,20)
        self.cylinder(GILT,x,z,y+.32,r*1.34,.08,sides=20)
        self.cylinder(GILT,x,z,y+h-.32,r*1.32,.08,sides=20)
        self.box(MARBLE,(x,y+h-.11,z),(r*3.0,.22,r*3.0))

    def cornice(self,x,z,w,d,y):
        self.box(MARBLE,(x,y,z),(w+.24,.22,d+.24),WHITE)
        self.box(GILT,(x,y+.13,z),(w+.29,.055,d+.29),CREAM)
        self.box(MARBLE,(x,y+.27,z),(w+.34,.22,d+.34),WHITE)

    def perimeter_wall(self,x,z,length,axis=0):
        h=3.85; thickness=.52
        size=(length,h,thickness) if axis==0 else (thickness,h,length)
        self.box(MARBLE,(x,h*.5,z),size,CREAM)
        for yy,hh,mat,depth in ((.22,.36,STONE,.78),(.48,.09,GILT,.79),(3.48,.24,STONE,.69),(3.65,.07,GILT,.72),(3.85,.27,MARBLE,.83)):
            sz=(length,hh,depth) if axis==0 else (depth,hh,length)
            self.box(mat,(x,yy,z),sz,CREAM)
        n=max(2,int(length/1.03))
        for k in range(n):
            u=-length*.5+(k+.5)*length/n
            xx=x+u if axis==0 else x;zz=z+u if axis==1 else z
            self.box(MARBLE,(xx,4.23,zz),(.49,.54,.65) if axis==0 else (.65,.54,.49),WHITE)
            self.box(GILT,(xx,4.5,zz),(.54,.065,.68) if axis==0 else (.68,.065,.54))
        # Large lower recessed stone panels make a visibly structured wall.
        for k in range(max(1,int(length/2.5))):
            u=-length*.5+(k+.5)*length/max(1,int(length/2.5))
            xx=x+u if axis==0 else x;zz=z+u if axis==1 else z
            for s in (-1,1):
                p=(xx,2.00,zz+s*.285) if axis==0 else (xx+s*.285,2.0,zz)
                self.box(LIME,p,(1.18,2.20,.08) if axis==0 else (.08,2.20,1.18),CREAM)
                self.box(GILT,(p[0],3.11,p[2]),(1.25,.066,.12) if axis==0 else (.12,.066,1.25))

    def battlement(self,x,z,w,d,y,mat=MARBLE):
        # Real crenels and stepped stone cap, rather than a spire.
        self.cornice(x,z,w,d,y)
        for side in (-1,1):
            self.box(mat,(x,y+.46,z+side*d*.5),(w,.42,.25),CREAM)
            self.box(mat,(x+side*w*.5,y+.46,z),(.25,.42,d),CREAM)
            for n in range(max(2,round(w/.83))):
                tx=x-w*.5+(n+.5)*w/max(2,round(w/.83))
                self.box(mat,(tx,y+.84,z+side*d*.5),(.42,.36,.33),WHITE)
                self.box(GILT,(tx,y+1.055,z+side*d*.5),(.48,.075,.39))
            for n in range(max(2,round(d/.83))):
                tz=z-d*.5+(n+.5)*d/max(2,round(d/.83))
                self.box(mat,(x+side*w*.5,y+.84,tz),(.33,.36,.42),WHITE)
                self.box(GILT,(x+side*w*.5,y+1.055,tz),(.39,.075,.48))

    def lattice_window(self,x,z,y,w,h,side=1):
        # Deeply shaded gridded wooden mashrabiya framed in carved marble.
        q=side
        self.box(LIME,(x,y+h*.5,z),(w+.37,h+.43,.16),CREAM)
        self.box(WOOD,(x,y+h*.5,z+q*.10),(w,h,.19),DARKWOOD)
        self.box(MARBLE,(x,y-.085,z+q*.16),(w+.40,.16,.31),WHITE)
        self.box(GILT,(x,y+h+.095,z+q*.15),(w+.29,.10,.20))
        for i in (-1,1):
            self.box(MARBLE,(x+i*(w*.5+.09),y+h*.5,z+q*.12),(.14,h+.15,.23),WHITE)
        for k in range(5):
            xx=x-w*.5+(k+.5)*w/5
            self.box(GILT,(xx,y+h*.5,z+q*.205),(.033,h,.032))
        for k in range(4):
            yy=y+(k+.5)*h/4
            self.box(WOOD,(x,yy,z+q*.225),(w,.045,.044),(.93,.84,.68,1))
        self.ornament(x,y+h+.26,z+q*.19,min(.15,w*.12))

    def side_window(self,x,z,y,w,h,s):
        self.box(LIME,(x,y+h*.5,z),(.16,h+.42,w+.34),CREAM)
        self.box(WOOD,(x+s*.105,y+h*.5,z),(.19,h,w),DARKWOOD)
        self.box(MARBLE,(x+s*.16,y-.085,z),(.30,.16,w+.37),WHITE)
        self.box(GILT,(x+s*.14,y+h+.12,z),(.19,.095,w+.20))
        for i in (-1,1):
            self.box(MARBLE,(x+s*.13,y+h*.5,z+i*(w*.5+.09)),(.23,h+.18,.13),WHITE)
        for k in range(5):
            self.box(WOOD,(x+s*.225,y+h*.5,z-w*.5+(k+.5)*w/5),(.035,h,.038),(.93,.84,.68,1))
        for k in range(3):
            self.box(GILT,(x+s*.235,y+(k+.5)*h/3,z),(.032,.038,w))

    def banner(self,x,z,y,w=1.0,h=2.5):
        # Sculpted cloth folds, crimson royal field and gilded borders.
        # The rectangular civic insignia is intentionally not a religious motif.
        self.box(GILT,(x,y+h+.11,z),(w+.24,.10,.17))
        for k in range(8):
            x0=x-w*.5+k*w/8; x1=x-w*.5+(k+1)*w/8
            z0=z+.055*sin(k*pi/2); z1=z+.055*sin((k+1)*pi/2)
            y0=y+.12*abs(k-4)/4; y1=y+.12*abs(k+1-4)/4
            self.m(CLOTH).quad((x0,y0,z0),(x1,y1,z1),(x1,y+h,z1),(x0,y+h,z0),(.79,.35,.30,1))
        for side in (-1,1):
            self.box(GILT,(x+side*w*.46,y+h*.5,z+.066),(.047,h,.027))
        self.box(GILT,(x,y+.16,z+.07),(w*.86,.075,.035))
        self.ornament(x,y+h*.61,z+.10,w*.22)

    def corner_tower(self,x,z):
        # Square fortified pavilion, not a narrow column or minaret.
        w=2.62;d=2.66
        self.box(STONE,(x,.25,z),(w+.28,.5,d+.28),CREAM)
        self.box(MARBLE,(x,3.45,z),(w,6.45,d),CREAM)
        self.box(MARBLE,(x,6.72,z),(w+.18,.24,d+.18),WHITE)
        self.battlement(x,z,w+.12,d+.12,6.90)
        for side in (-1,1):
            self.lattice_window(x,z+side*(d*.5+.01),3.00,.78,1.72,side)
            self.lattice_window(x,z+side*(d*.5+.01),.86,.53,1.10,side)
            self.side_window(x+side*(w*.5+.01),z,3.00,.78,1.72,side)
        for off in (-1,1):
            self.box(GILT,(x+off*(w*.5-.14),3.35,z+d*.5+.035),(.08,5.82,.06))

    def front_gate(self):
        # Tall square gatehouse with a walkable roof and projecting balconies.
        for x in (-4.2,4.2):
            self.box(STONE,(x,.24,13.1),(2.58,.48,2.55),CREAM)
            self.box(MARBLE,(x,3.10,13.1),(2.42,5.76,2.28),CREAM)
            self.column(x-.99,14.14,.20,5.27,.18)
            self.column(x+.99,14.14,.20,5.27,.18)
            self.lattice_window(x,14.27,2.80,.80,1.43)
            self.battlement(x,13.1,2.40,2.35,6.11)
        self.archway(0,13.25,0,6.4,3.35,2.13,.96)
        self.box(MARBLE,(0,5.82,13.25),(6.68,.64,.97))
        for x in (-3.1,3.1):
            self.box(MARBLE,(x,4.84,13.25),(1.28,1.70,.97))
        self.box(MARBLE,(0,6.20,13.25),(7.18,.25,1.30))
        self.box(GILT,(0,6.36,13.25),(7.25,.08,1.34))
        for x in (-2.7,-1.8,-.9,0,.9,1.8,2.7):
            self.box(MARBLE,(x,6.68,13.25),(.44,.46,.65))
            self.box(GOLD,(x,6.94,13.25),(.47,.07,.68))
        self.ornament(0,5.82,13.80,.23)
        self.banner(-4.2,14.43,.86,.72,1.85)
        self.banner(4.2,14.43,.86,.72,1.85)

    def courtyard(self):
        # Enclosed raised marble terrace with broad carpet-pattern stone inlay.
        self.box(STONE,(0,.065,0),(24.10,.13,27.4),CREAM)
        for iz in range(18):
            for ix in range(15):
                self.box(MARBLE,(-11.35+ix*1.60,.147,-12.6+iz*1.48),(1.579,.048,1.46),(.95+.045*((ix+iz)%3)/2,.97,.93,1))
        for x in (-3.55,3.55):
            self.box(GILT,(x,.179,7.05),(.075,.025,10.75))
        # Fountain, water surface and raised marble octagonal basin.
        self.lathe(MARBLE,0,7.3,.18,[(0,2.02),(.19,2.14),(.30,1.94),(.51,1.84),(.51,1.60),(.18,1.57)],WHITE,24)
        self.cylinder(WATER,0,7.3,.365,1.58,.028,(.88,.96,1.,1.),48)
        self.lathe(MARBLE,0,7.3,.38,[(0,.51),(.16,.53),(.28,.35),(.73,.23),(.92,.48),(1.02,.58),(1.10,.51),(1.08,.30)],WHITE,24)
        self.cylinder(GILT,0,7.3,1.48,.075,.15,sides=16)
        # The animated basin/jet and water surfaces are genuine Godot
        # geometry; static gold spout and carved stone here only.
        # Two axial water gardens frame the approach to the royal stair.
        for x in (-5.65,5.65):
            self.box(STONE,(x,.21,7.15),(1.46,.18,10.22),CREAM)
            for side in (-1,1):
                self.box(MARBLE,(x+side*.64,.36,7.15),(.21,.30,10.25),WHITE)
                self.box(GILT,(x+side*.64,.53,7.15),(.23,.046,10.28))
            for z in (2.07,12.23):
                self.box(MARBLE,(x,.36,z),(1.45,.30,.22),WHITE)
                self.box(GILT,(x,.53,z),(1.48,.046,.25))
            # Bridges let the player cross the actual recessed channels.
            for z in (4.40,9.85):
                self.box(MARBLE,(x,.60,z),(1.67,.17,.79),CREAM)
                self.box(MARBLE,(x,.77,z-.36),(1.69,.23,.14),WHITE)
                self.box(MARBLE,(x,.77,z+.36),(1.69,.23,.14),WHITE)
                for dz in (-.36,.36):
                    self.box(GILT,(x,.90,z+dz),(1.72,.055,.16))
        # Four marble planters, and gold embellished courtyard benches.
        for x in (-8.7,8.7):
            for z in (5.3,10.5):
                self.box(MARBLE,(x,.46,z),(2.4,.58,1.45),WHITE)
                self.box(STONE,(x,.77,z),(2.12,.045,1.16))
                self.box(GILT,(x,.68,z),(2.46,.08,1.56))
            self.box(MARBLE,(x,.42,7.8),(2.9,.30,.55),WHITE)
            for xx in (-1.0,1.0):
                self.box(STONE,(x+xx,.25,7.8),(.30,.27,.48))

    def balcony(self,x,z,w,y):
        # Balcony supported from the facade on stone corbels, an open balustrade.
        self.box(MARBLE,(x,y,z),(w,.28,1.16),WHITE)
        self.box(GILT,(x,y+.16,z+.58),(w+.10,.068,.095))
        for n in range(max(3,int(w/.45))):
            xx=x-w*.5+(n+.5)*w/max(3,int(w/.45))
            self.box(MARBLE,(xx,y+.48,z+.51),(.10,.60,.15),WHITE)
            self.box(GILT,(xx,y+.75,z+.51),(.12,.065,.17))
        self.box(MARBLE,(x,y+.84,z+.51),(w+.07,.16,.25),CREAM)
        self.box(GILT,(x,y+.93,z+.51),(w+.13,.055,.30))
        for side in (-1,1):
            self.box(MARBLE,(x+side*w*.5,y+.48,z),(.13,.62,1.08),CREAM)
            self.box(MARBLE,(x+side*w*.35,y-.27,z-.22),(.22,.45,.68),WHITE)

    def palace_body(self):
        # The solid stepped royal residence dominates the whole compound.
        # Three habitable stories, broad horizontal terraces, square corner
        # pavilions, absolutely no central onion dome or minaret silhouette.
        self.box(STONE,(0,.37,-5.3),(19.35,.70,13.65),CREAM)
        self.box(MARBLE,(0,.78,-5.1),(18.75,.24,13.25),WHITE)
        for i in range(6):
            self.box(MARBLE,(0,.08+.065*i,2.24-i*.24),(12.50,.16+.13*i,.88),CREAM)
        # Audience floor with a grand carved central timber doorway.
        self.box(MARBLE,(0,3.70,-7.83),(12.6,5.60,5.50),WHITE)
        self.box(MARBLE,(-4.32,3.70,-2.50),(3.96,5.60,5.15),WHITE)
        self.box(MARBLE,(4.32,3.70,-2.50),(3.96,5.60,5.15),WHITE)
        self.box(MARBLE,(0,5.92,-2.50),(4.68,1.16,5.15),WHITE)
        self.archway(0,.12,.90,4.60,2.72,1.28,.32,closed=True)
        for x in (-4.52,4.52):
            self.lattice_window(x,.18,2.25,1.48,2.22)
        # A broad portico of individual columns and gilded entablature.
        for x in (-6.05,-3.12,3.12,6.05):
            self.column(x,1.55,.90,4.95,.28)
        for x in (-4.58,0,4.58):
            self.archway(x,1.55,.90,2.15 if x else 5.35,3.05,1.12,.31)
        self.box(MARBLE,(0,5.85,1.55),(12.85,.34,.70),WHITE)
        self.box(GILT,(0,6.10,1.55),(12.90,.13,.76))
        self.box(MARBLE,(0,6.30,.78),(13.20,.28,3.02),CREAM)
        for x in (-5.2,-2.62,0,2.62,5.2):
            self.ornament(x,6.36,2.30,.15)
        self.cornice(0,-5.24,12.8,10.70,6.44)
        # Two substantial two-level residential wings, with distinct terraces.
        for side in (-1,1):
            x=side*8.06
            self.box(MARBLE,(x,3.42,-5.46),(3.80,5.18,11.52),CREAM)
            self.cornice(x,-5.46,3.88,11.62,6.12)
            self.lattice_window(x,.37,2.18,1.51,2.18)
            self.banner(x,.58,.9,1.02,1.80)
            self.box(MARBLE,(x,7.37,-7.20),(3.15,2.28,5.74),WHITE)
            self.battlement(x,-7.20,3.24,5.86,8.64)
            self.lattice_window(x,-4.32,6.60,1.31,1.22)
            for zz in (-9.6,-6.8,-3.6,-1.0):
                self.side_window(x+side*1.93,zz,2.10,1.16,2.25,side)
            for zz in (-8.6,-5.8):
                self.side_window(x+side*1.60,zz,6.55,1.03,1.25,side)
        # The second story is recessed, giving a true viewing terrace over
        # the audience floor rather than tall flat walls.
        self.box(MARBLE,(0,8.53,-5.68),(10.55,3.80,8.35),CREAM)
        self.cornice(0,-5.68,10.68,8.48,10.46)
        self.balcony(0,-.98,7.65,6.85)
        for x in (-3.62,0,3.62):
            self.lattice_window(x,-1.43,7.35,1.48,2.10)
        self.banner(-5.10,-1.29,7.10,.84,2.80)
        self.banner(5.10,-1.29,7.10,.84,2.80)
        for x in (-3.60,0,3.60):
            self.lattice_window(x,-9.88,7.35,1.48,2.10,-1)
        for s in (-1,1):
            for zz in (-8.0,-5.25,-2.6):
                self.side_window(s*5.30,zz,7.35,1.18,2.10,s)
        # Third story royal rooms and roof walk, flanked by squat square
        # tower stairwells. Crown the secular citadel with crenellations.
        self.box(MARBLE,(0,12.84,-5.96),(7.35,4.34,6.95),WHITE)
        self.battlement(0,-5.96,7.52,7.13,15.10)
        self.balcony(0,-2.08,5.63,10.88)
        for x in (-2.37,0,2.37):
            self.lattice_window(x,-2.45,11.60,1.21,2.26)
            self.lattice_window(x,-9.47,11.60,1.21,2.26,-1)
        for side in (-1,1):
            self.box(STONE,(side*4.50,10.96,-8.30),(2.18,.54,2.38),CREAM)
            self.box(MARBLE,(side*4.50,13.35,-8.30),(2.02,4.25,2.17),WHITE)
            self.battlement(side*4.50,-8.30,2.16,2.33,15.65)
            self.lattice_window(side*4.50,-7.19,12.17,.74,1.54)
            self.side_window(side*5.53,-8.30,12.17,.74,1.54,side)
        self.box(MARBLE,(0,16.22,-5.96),(3.90,.32,2.50),CREAM)
        # Low ornamental roof pavilion, a rectangular royal crown silhouette.
        self.box(MARBLE,(0,16.72,-5.96),(3.37,.73,2.06),WHITE)
        self.box(GILT,(0,17.14,-5.96),(3.62,.15,2.29))
        for x in (-1.36,-.68,0,.68,1.36):
            self.box(MARBLE,(x,17.37,-4.88),(.35,.36,.32),WHITE)
            self.box(GILT,(x,17.58,-4.88),(.40,.085,.38))
        self.ornament(0,16.75,-4.87,.24)
        # Rear story windows on the base floor complete the 360-degree asset.
        for x in (-4.9,-2.45,0,2.45,4.9):
            self.lattice_window(x,-10.60,2.20,1.38,2.35,-1)
        # Carved gold inlaid balustrades around lower roof terraces.
        for s in (-1,1):
            self.box(MARBLE,(s*6.26,6.85,-5.25),(.22,.38,10.56),CREAM)
            self.box(GILT,(s*6.26,7.08,-5.25),(.30,.065,10.62))

def palace():
    b=Palace(228197)
    b.courtyard()
    # Broad public gate open at +Z; no intersection with adjoining plots.
    for s in (-1,1):
        b.perimeter_wall(s*11.65,0,26.25,axis=1)
        b.perimeter_wall(s*7.65,13.1,8.0)
    b.perimeter_wall(0,-13.1,23.5)
    for x in (-11.35,11.35):
        for z in (-13.10,13.10):
            b.corner_tower(x,z)
    b.front_gate()
    b.palace_body()
    return b.finish()
