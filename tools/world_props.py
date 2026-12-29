"""Original modeled, period-appropriate village wares and fittings.
All new detail is within existing authoritative furniture/house/door/well envelopes,
or at safe overhead height on existing awnings. Geometry is visual only.
"""
import math, random
from world_realism import Mesh, add, sub, mul, cross, unit

# Scalars for naturally varying clay, date fruit, reed and copper alloys.
# No modern plastics, electronics, retail logos, painted imagery or proprietary asset sources.
PROP_MATERIALS={
    'LOTV_Sackcloth': {'color':[.72,.61,.43,1.],'roughness':.95,'metallic':0.},
    'LOTV_Date_Fruit': {'color':[.32,.12,.035,1.],'roughness':.57,'metallic':0.},
    'LOTV_Basket_Reed': {'color':[.63,.44,.21,1.],'roughness':.93,'metallic':0.},
    'LOTV_Burnished_Copper': {'color':[.48,.24,.10,1.],'roughness':.57,'metallic':.60},
    'LOTV_Glazed_Clay': {'color':[.13,.31,.27,1.],'roughness':.37,'metallic':0.},
    'LOTV_Grain': {'color':[.62,.49,.27,1.],'roughness':.88,'metallic':0.},
    'LOTV_Dry_Grass': {'color':[.54,.43,.21,1.],'roughness':.96,'metallic':0.},
    'LOTV_Lamp_Ember': {'color':[.95,.44,.10,1.],'roughness':.55,'metallic':0.},
}
WHITE=(1.,1.,1.,1.)
def tint(v):return (v,v,v,1.)
def part(name,mesh):return (name,mesh.v,mesh.i,mesh.c)

def lathe(mesh,p,profile,col,sides=24,seed=0,irregular=.012):
    """Open or closed hand-thrown vessel; profile includes internal wall and base,
    normals follow cross-section instead of lit polygon bands."""
    rng=random.Random(seed)
    base=len(mesh.v);phase=rng.random()*math.tau
    for j,(y,r) in enumerate(profile):
        a0=profile[max(0,j-1)];a1=profile[min(len(profile)-1,j+1)]
        dy=a1[0]-a0[0];dr=a1[1]-a0[1]
        for k in range(sides+1):
            a=k*math.tau/sides
            radius=r*(1+irregular*math.sin(a*3+phase)+irregular*.45*math.sin(a*7-j*.4))
            pt=(p[0]+radius*math.cos(a),p[1]+y,p[2]+radius*math.sin(a))
            n=unit((dy*math.cos(a),-dr,dy*math.sin(a)))
            mesh.v.append((*pt,*n,k/sides,j/max(len(profile)-1,1)))
            shade=0.95+.05*math.sin(2*a+phase)+rng.uniform(-.018,.018)
            if j==0:shade*=.86
            mesh.c.append(tuple(max(0,min(1,c*shade)) for c in col[:3])+(1.,))
    for j in range(len(profile)-1):
        for k in range(sides):
            a=base+j*(sides+1)+k;b=a+1;c=a+sides+1;d=c+1
            mesh.i.extend((a,c,b,b,c,d))

def pipe(mesh,points,radius,col,sides=7):
    """Circular section detail with actual volume for cast shadows: handles, rope, stitching."""
    base=len(mesh.v)
    for j,p in enumerate(points):
        t=unit(sub(points[min(j+1,len(points)-1)],points[max(j-1,0)]))
        ref=(0.,1.,0.) if abs(t[1])<.93 else (1.,0.,0.)
        u=unit(cross(t,ref));v=unit(cross(t,u))
        for k in range(sides+1):
            a=k*math.tau/sides;n=add(mul(u,math.cos(a)),mul(v,math.sin(a)))
            q=add(p,mul(n,radius));mesh.v.append((*q,*n,k/sides,j/(len(points)-1)));mesh.c.append(col)
    for j in range(len(points)-1):
        for k in range(sides):
            a=base+j*(sides+1)+k;b=a+1;c=a+sides+1;d=c+1
            mesh.i.extend((a,b,c,b,d,c))

def ring(mesh,p,r,t,col,axis='Y',seg=20):
    points=[]
    for j in range(seg+1):
        a=math.tau*j/seg
        q=(r*math.cos(a),0.,r*math.sin(a)) if axis=='Y' else (0.,r*math.cos(a),r*math.sin(a))
        points.append(add(p,q))
    pipe(mesh,points,t,col,5)

def vessel(mesh,p,r,h,col,seed,jug=True):
    if jug:
        prof=[(0,.48*r),(.04*h,.60*r),(.13*h,.83*r),(.36*h,r),(.58*h,.95*r),(.76*h,.72*r),(.87*h,.49*r),(.93*h,.46*r),(h,.53*r),(h+.012,.51*r),(h+.011,.42*r),(.93*h,.38*r),(.82*h,.44*r),(.65*h,.60*r),(.35*h,.82*r),(.13*h,.55*r),(.06*h,0.)]
    else:
        prof=[(0,.40*r),(.07*h,.58*r),(.24*h,.78*r),(.62*h,.95*r),(.92*h,r),(h,r*.98),(h+.008,r*.91),(.92*h,r*.85),(.6*h,r*.79),(.20*h,.52*r),(.10*h,0.)]
    lathe(mesh,p,prof,col,24,seed)
    if jug:
        # Curved handles remain attached around shoulder and just below mouth.
        for side in (-1,1):
            pts=[]
            for j in range(15):
                t=j/14; a=t*math.pi
                pts.append((p[0]+side*r*(.42+.29*t+.68*math.sin(a)),p[1]+h*(.83-.42*t),p[2]))
            pipe(mesh,pts,max(.016,r*.11),col,7)

def basket(mesh,p,r,h,seed):
    """Reed basket profile plus individual modeled raised woven bands."""
    rng=random.Random(seed)
    lathe(mesh,p,[(0,.70*r),(.06*h,.82*r),(.5*h,.96*r),(h,r),(h+.012,r*.97),(h+.01,.88*r),(.9*h,.85*r),(.08*h,.70*r),(.07*h,0)],(.92,.89,.79,1),22,seed)
    for j in range(6):
        t=(j+.5)/6
        rr=r*(.81+.18*t)
        ring(mesh,(p[0],p[1]+h*t,p[2]),rr,.009,tint(rng.uniform(.68,.92)),seg=20)
    ring(mesh,(p[0],p[1]+h+.009,p[2]),r*.97,.016,(.89,.80,.63,1.),seg=22)
    # Reed crossing pattern: restrained geometry at eye distance, no alpha cards.
    for j in range(16):
        a=j*math.tau/16
        pts=[]
        for k in range(6):
            t=k/5;rr=r*(.80+.17*t)
            aa=a+.038*math.sin(k*math.pi)
            pts.append((p[0]+rr*math.cos(aa),p[1]+.015+h*t,p[2]+rr*math.sin(aa)))
        pipe(mesh,pts,.0055,(.84,.75,.57,1),4)

def ellipsoid(mesh,p,rx,ry,rz,col,seed,rot=0.):
    """Small solid dates/fruit, actual geometry with slightly asymmetric skin."""
    rng=random.Random(seed);base=len(mesh.v);sides=9;rings=5
    for j in range(rings+1):
        theta=math.pi*j/rings
        for k in range(sides+1):
            a=math.tau*k/sides
            q=(math.cos(a)*math.sin(theta),math.cos(theta),math.sin(a)*math.sin(theta))
            x=rx*q[0];z=rz*q[2];off=1+.04*math.sin(3*a+j)
            pt=(p[0]+off*(x*math.cos(rot)-z*math.sin(rot)),p[1]+q[1]*ry,p[2]+off*(x*math.sin(rot)+z*math.cos(rot)))
            n0=unit((q[0]/rx,q[1]/ry,q[2]/rz))
            nn=(n0[0]*math.cos(rot)-n0[2]*math.sin(rot),n0[1],n0[0]*math.sin(rot)+n0[2]*math.cos(rot))
            mesh.v.append((*pt,*nn,k/sides,j/rings));mesh.c.append(col)
    for j in range(rings):
        for k in range(sides):
            a=base+j*(sides+1)+k;b=a+1;c=a+sides+1;d=c+1
            mesh.i.extend((a,b,c,b,d,c))

def sack(mesh,p,r,h,seed):
    # Bulging filled woven bag with gathering at the neck, all within the stall tabletop.
    prof=[(0,.53*r),(.02*h,.72*r),(.11*h,.94*r),(.37*h,r),(.63*h,.90*r),(.83*h,.60*r),(.91*h,.27*r),(.96*h,.31*r),(h,.37*r),(h+.01,.06*r)]
    lathe(mesh,p,prof,(.96,.91,.80,1),18,seed,irregular=.055)

def cushion(mesh,p,w,h,d,col,seed=0):
    # Smooth pillow with puffed central faces and a tight sewn hem.
    # Planar footprint deliberately fits the original bench/table.
    rng=random.Random(seed)
    top=[];bot=[];N=12
    for j in range(N+1):
        aa=j*math.tau/N;xx=math.copysign(abs(math.cos(aa))**.4,math.cos(aa));zz=math.copysign(abs(math.sin(aa))**.4,math.sin(aa))
        top.append((p[0]+w*.48*xx,p[1]+h*.22,p[2]+d*.48*zz));bot.append((p[0]+w*.48*xx,p[1]-h*.22,p[2]+d*.48*zz))
    for j in range(N):
        mesh.quad(bot[j],top[j],top[j+1],bot[j+1],col)
        q0=(p[0]+(top[j][0]-p[0])*.6,p[1]+h*.48,p[2]+(top[j][2]-p[2])*.6)
        q1=(p[0]+(top[j+1][0]-p[0])*.6,p[1]+h*.48,p[2]+(top[j+1][2]-p[2])*.6)
        mesh.quad(top[j],q0,q1,top[j+1],col)
        mesh.triangle((q0,(p[0],p[1]+h*.5,p[2]),q1),((0,0),(.5,.5),(1,1)),col)

def stall_architecture():
    linen=Mesh();madder=Mesh();rope=Mesh();iron=Mesh()
    # Woven valance follows the original awning hem (2.058 m at front/back).
    # Lowest point 1.96 m = visual only, safely above standing player's head.
    for side in (-1,1):
        z=side*1.269
        for k in range(28):
            x0=-1.4+.1*k;x1=x0+.1
            y0=1.965+.014*math.sin(k*1.65);y1=1.965+.014*math.sin((k+1)*1.65)
            m=madder if (k//3)%2==0 else linen
            m.quad((x0,2.061,z),(x0,y0,z+side*.006),(x1,y1,z+side*.006),(x1,2.061,z),
                   (.89,.87,.81,1),((0,0),(0,.4),(.4,.4),(.4,0)))
        # applied hem binding is real narrow cord, not a printed edge
        pipe(rope,[(x/10,1.975,z+side*.012) for x in range(-14,15)],.010,(.84,.76,.57,1),5)
    # Lashings around existing corner uprights near beams, inside visual post envelope.
    for x in (-1.305,1.305):
        for z in (-1.12,1.12):
            for j in range(4):
                ring(rope,(x,2.27+j*.018,z),.083,.008,(.90,.79,.60,1),seg=12)
    return [part('LOTV_Unbleached_Linen',linen),part('LOTV_Woven_Madder',madder),part('LOTV_Basket_Reed',rope)]

def market_props(kind):
    # Table surface (x: -1.10..1.10, z: -0.59..0.19, y: 0.99) exactly
    # inside the original blocked furniture rectangle. All supplemental wares rest on it.
    clay=Mesh();pale=Mesh();green=Mesh();copper=Mesh();reed=Mesh();dates=Mesh();cloth=Mesh();red=Mesh();blue=Mesh();linen=Mesh();grain=Mesh()
    if kind=='Pottery':
        # Left ware now uses the CC0 weathered clay model in world_builder.
        vessel(pale,(-.36,1.00,-.26),.19,.36,(.98,.92,.83,1),4)
        # Center ware replaced by scaled CC0 Ceramic Pot model.
        vessel(green,(.85,1.00,-.39),.15,.33,(.90,.93,.87,1),6)
        for j in range(3):vessel(pale,(.65,1.00+j*.067,.02),.14,.085,WHITE,10+j,False)
        ring(copper,(-.82,1.405,-.22),.09,.010,tint(.75))
    elif kind=='Dates':
        for i,(x,z,r) in enumerate([(-.74,-.22,.25),(-.15,-.22,.24),(.50,-.22,.26)]):
            basket(reed,(x,1.002,z),r,.115,100+i)
            lathe(dates,(x,1.01,z),[(0,r*.62),(.055,r*.80),(.086,r*.78),(.102,r*.40),(.103,0)],(.7,.62,.51,1),16,71+i)
            rng=random.Random(200+i)
            for j in range(30):
                a=j*2.39996;rad=r*.72*math.sqrt(j/30)
                p=(x+rad*math.cos(a),1.119+rng.uniform(0,.014),z+rad*math.sin(a))
                sh=rng.uniform(.72,1.)
                ellipsoid(dates,p,.023+rng.uniform(-.003,.003),.017,.032,(sh,sh*.85,sh*.70,1),j+100*i,rng.random()*math.tau)
        vessel(clay,(.93,1.0,-.38),.12,.265,WHITE,22)
    elif kind=='Textiles':
        # Three stacks of visibly padded hand-dyed cloth; low, irregular folds not cardboard boxes.
        for i,x in enumerate((-.73,-.10,.56)):
            for j in range(3):
                m=(red,linen,blue)[(j+i)%3]
                cushion(m,(x,1.035+j*.066,-.22),.48-j*.015,.066,.52-j*.025,
                        (.94,.89,.80,1),i*11+j)
        # Rolled piece, within tabletop footprint.
        lathe(blue,(.94,1.0,-.33),[(0,.095),(.02,.098),(.21,.096),(.23,.06)],WHITE,18,7)
    else: # Grains and spice stall
        for i,(x,r,h) in enumerate([(-.78,.21,.31),(-.30,.20,.26),(.18,.20,.32)]):
            sack(cloth,(x,1.0,-.22),r,h,i+56)
            ring(reed,(x,1.0+h*.90,-.22),r*.27,.009,(.90,.78,.55,1),seg=14)
        basket(reed,(.73,1.0,-.24),.25,.13,7)
        lathe(grain,(.73,1.01,-.24),[(0,.16),(.07,.2),(.11,.19),(.12,.1),(.125,0)],(.9,.88,.78,1),16,3)
        rng=random.Random(454)
        for j in range(32):
            a=j*2.39996;rad=.18*math.sqrt(j/32)
            ellipsoid(grain,(.73+rad*math.cos(a),1.136+rng.uniform(0,.014),-.24+rad*math.sin(a)),.018,.012,.025,
                       tint(rng.uniform(.75,1.)),j,rot=rng.random()*math.tau)
        vessel(copper,(.84,1.0,-.42),.11,.10,(.85,.78,.62,1),8,False)
    parts=[('LOTV_Terracotta',clay),('LOTV_Unglazed_Pottery',pale),('LOTV_Glazed_Clay',green),('LOTV_Burnished_Copper',copper),('LOTV_Basket_Reed',reed),('LOTV_Date_Fruit',dates),('LOTV_Sackcloth',cloth),('LOTV_Woven_Madder',red),('LOTV_Woven_Indigo',blue),('LOTV_Unbleached_Linen',linen),('LOTV_Grain',grain)]
    return [part(n,m) for n,m in parts if m.i]

def house_life():
    red=Mesh();blue=Mesh();linen=Mesh();reed=Mesh();clay=Mesh();wood=Mesh();ember=Mesh()
    # Cushions on top of original bench (x=1.18..2.73, z=1.17..1.74, y=.55).
    cushion(red,(1.55,.62,1.45),.60,.14,.47,(.89,.82,.75,1),42)
    cushion(blue,(2.28,.62,1.45),.56,.14,.47,(.85,.88,.98,1),43)
    # Woven geometric wall hanging over that bench, against existing rear wall (interior).
    # Back wall inner surface z=2.43; cloth stays flush and never approaches walkway.
    z=2.425
    x0,x1=1.22,2.55
    y0,y1=1.10,2.43
    for k in range(20):
        xa=x0+(x1-x0)*k/20;xb=x0+(x1-x0)*(k+1)/20
        m=blue if k in (1,2,17,18) else red
        m.quad((xa,y0,z),(xb,y0,z),(xb,y1,z),(xa,y1,z),(.86,.84,.77,1),((0,0),(1/20,0),(1/20,1),(0,1)))
    # Raised interwoven geometric diamonds in contrasting undyed thread, symmetric and non-symbolic.
    for cy in (1.33,1.78,2.19):
        cx=1.885;w=.29;h=.145;zd=2.419
        pts=[(cx-w,cy,zd),(cx,cy+h,zd),(cx+w,cy,zd),(cx,cy-h,zd),(cx-w,cy,zd)]
        pipe(linen,pts,.015,(.93,.88,.76,1),5)
        pts=[(cx-.12,cy,zd-.004),(cx,cy+.07,zd-.004),(cx+.12,cy,zd-.004),(cx,cy-.07,zd-.004),(cx-.12,cy,zd-.004)]
        pipe(blue,pts,.012,(.8,.76,.70,1),5)
    pipe(reed,[(x0-.04,y1+.025,z),(x1+.04,y1+.025,z)],.021,(.92,.84,.67,1),8)
    for j in range(25):
        x=x0+(x1-x0)*j/24
        pipe(linen,[(x,y0+.01,z),(x+.008*math.sin(j),y0-.045,z-.009)],.005,(.90,.83,.70,1),4)
    # Small clay oil lamp on a high wall-mounted timber shelf; above player head,
    # clear of the existing walkway and wall hanging.
    wood.box((.83,2.155,2.365),(.29,.045,.24),(.85,.81,.72,1),391)
    wood.box((.83,2.105,2.455),(.055,.12,.045),(.83,.80,.72,1),392)
    lathe(clay,(.83,2.18,2.32),[(0,.045),(.012,.075),(.028,.092),(.050,.087),(.058,.075),(.056,.063),(.026,.045),(.02,0.)],WHITE,18,817)
    lathe(ember,(.83,2.215,2.32),[(0,.008),(.012,.012),(.035,.009),(.057,.003),(.064,0.)],WHITE,9,819)
    return [part('LOTV_Woven_Madder',red),part('LOTV_Woven_Indigo',blue),part('LOTV_Unbleached_Linen',linen),part('LOTV_Basket_Reed',reed),part('LOTV_Terracotta',clay),part('LOTV_Aged_Acacia',wood),part('LOTV_Lamp_Ember',ember)]

def door_fittings():
    iron=Mesh()
    # Hand-forged strap plates are attached on existing timber braces behind their
    # existing nail heads. Door sweep and closed/open collision shapes are untouched.
    for y in (.332,1.212):
        iron.box((.56,y,-.092),(1.07,.064,.023),(.91,.86,.75,1),int(y*200))
        iron.box((.075,y,-.105),(.12,.112,.026),(.78,.76,.69,1),int(y*100))
        iron.box((1.045,y,-.104),(.10,.105,.023),(.78,.76,.69,1),int(y*110))
    return [part('LOTV_Forged_Iron',iron)]

def well_rope():
    reed=Mesh()
    for j in range(7):
        ring(reed,(j*.025-.075,2.555,0.),.106,.012,(.89,.78,.57,1),axis='X',seg=16)
    return [part('LOTV_Basket_Reed',reed)]
