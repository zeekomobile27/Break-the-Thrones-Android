"""Original medieval figures, orthographic 35.45° camera; 16 bearings, 8 gait + idle.
blender -b -t 3 -P docs/art/render-world-legions.py -- /tmp/btt-legion-frames
Pack using render-world-legion-atlases.py. All units share scale, light and ground pivot.
"""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector
dest=Path(sys.argv[sys.argv.index('--')+1]);dest.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
s=bpy.context.scene;s.render.engine='BLENDER_WORKBENCH';s.render.resolution_x=144;s.render.resolution_y=144;s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.render.film_transparent=True
sh=s.display.shading;sh.light='STUDIO';sh.studiolight_rotate_z=0;sh.color_type='MATERIAL';sh.show_shadows=False;sh.show_cavity=True;sh.cavity_type='BOTH';sh.curvature_ridge_factor=1.15;sh.curvature_valley_factor=1.05;sh.show_specular_highlight=True
s.view_settings.view_transform='Standard';s.display.render_aa='8'
palette={'hair':'332822','skin':'ac7853','cloth':'9b8060','indigo':'4a5b66','mail':'777875','steel':'a3a4a0','gold':'cfaa61','leather':'634129','boot':'3b2c21','red':'8b322e','cream':'d9c39b','wood':'87603c','horse':'8e5835','horse2':'af7950','mane':'392820','hoof':'302c26','dark':'493b34'}
def mat(key):
    name='legion_'+key
    m=bpy.data.materials.get(name)
    if not m:
        m=bpy.data.materials.new(name); c=palette[key]
        m.diffuse_color=tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    return m
bpy.ops.object.camera_add()
cam=bpy.context.object;s.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=4.2
el=math.asin(.58);z0=(.84-.5)*4.2/math.cos(el)
cam.location=(0,-10*math.cos(el),z0+10*math.sin(el));cam.rotation_euler=(Vector((0,0,z0))-cam.location).to_track_quat('-Z','Y').to_euler()
root=None
def obj_finish(o,key):
    o.parent=root;o.data.materials.append(mat(key))
    for p in o.data.polygons:p.use_smooth=True
    return o
def ell(p,sc,key,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,location=p)
    o=bpy.context.object;o.scale=sc;o.rotation_euler=rot;return obj_finish(o,key)
def tube(a,b,ra,rb,key,vertices=12):
    a,b=Vector(a),Vector(b);v=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=ra,radius2=rb,depth=v.length,location=(a+b)/2)
    o=bpy.context.object;o.rotation_euler=v.to_track_quat('Z','Y').to_euler();return obj_finish(o,key)
def seg(a,b,r,key):return tube(a,b,r,r,key)
def poly(v,f,key,solid=0):
    m=bpy.data.meshes.new(key);m.from_pydata(v,[],f);m.update();o=bpy.data.objects.new(key,m);s.collection.objects.link(o);o.parent=root;m.materials.append(mat(key))
    if solid: mod=o.modifiers.new('thickness','SOLIDIFY');mod.thickness=solid
    return o
def cloth(x,y,z,width,height,key,phase):
    # curved banner, double-sided textile with sewn contrasting edge
    v=[]
    for i in range(12):
        u=i/11;xx=x-width*u;yy=y+.075*math.sin(u*6+phase)*u
        v.extend([(xx,yy,z+.035*math.sin(u*4+phase)),(xx,yy,z-height+.025*math.sin(u*5+phase))])
    poly(v,[(2*i,2*i+1,2*i+3,2*i+2) for i in range(11)],key,.008)
    for i in range(11):
        seg(v[2*i+1],v[2*(i+1)+1],.012,'gold')
def body(x,y,z,role,phase,mounted):
    # Anatomical clothing, layered mail coat, conical helmet with nasal and neck curtain.
    key='red' if role==0 else 'indigo' if role==3 else 'cloth'
    ell((x,y,z+.33),(.155,.205,.29),key)
    ell((x+.015,y,z+.39),(.145,.188,.23),'mail' if role!=3 else 'leather')
    ell((x,y,z+.12),(.15,.19,.09),'leather')
    for i in range(7):
        yy=(i-3)*.049
        poly([(x-.15,y+yy,z+.11),(x+.17,y+yy,z+.11),(x+.20,y+yy,z-.15),(x-.19,y+yy,z-.15)],[(0,1,2,3)],'mail' if role!=3 else key,.014)
    ell((x+.015,y,z+.66),(.12,.107,.145),'skin')
    ell((x+.10,y,z+.64),(.045,.035,.036),'skin')
    ell((x-.035,y,z+.63),(.089,.11,.10),'hair')
    ell((x+.005,y,z+.735),(.133,.121,.115),'steel')
    tube((x+.005,y,z+.72),(x+.005,y,z+.88),.12,.022,'steel')
    seg((x+.126,y,z+.75),(x+.13,y,z+.59),.019,'gold' if role==0 else 'steel')
    ell((x-.005,y,z+.73),(.14,.128,.023),'gold' if role==0 else 'leather')
    if role==0:ell((x-.035,y,z+.90),(.072,.027,.095),'red')
    for side in (-1,1):
        swing=.17*math.sin(phase+(math.pi if side==1 else 0))
        shoulder=(x,y+side*.18,z+.47);elbow=(x+.035 if mounted else x+swing*.55,y+side*.24,z+.25)
        hand=(x+.23,y+side*.20,z+.26) if mounted else (x+swing,y+side*.23,z+.06)
        if role==0 and side==-1:hand=(x+.12,y-.27,z+.50);elbow=(x-.03,y-.26,z+.27)
        if role==2 and side==-1:hand=(x+.18,y-.28,z+.27)
        if role==3 and side==1:hand=(x+.25,y+.20,z+.32);elbow=(x+.05,y+.24,z+.28)
        ell(shoulder,(.10,.105,.10),'mail' if role!=3 else key)
        seg(shoulder,elbow,.069,key);seg(elbow,hand,.05,'leather');ell(hand,(.052,.046,.05),'skin')
        if mounted:
            hip=(x,y+side*.13,z+.04);knee=(x+.19,y+side*.28,z-.24);foot=(x+.09,y+side*.28,z-.50)
        else:
            stride=.235*math.sin(phase+(math.pi if side==1 else 0));lift=max(0,.13*math.cos(phase+(math.pi if side==1 else 0))) if phase!=0 else 0
            hip=(x,y+side*.10,z+.03);knee=(x+stride*.45,y+side*.12,z-.36+lift*.4);foot=(x+stride,y+side*.11,.085+lift)
        seg(hip,knee,.092,'cloth');ell(knee,(.08,.077,.09),'leather');seg(knee,foot,.064,'boot');ell((foot[0]+.055,foot[1],foot[2]-.02),(.115,.069,.058),'boot')
    if role==0:
        seg((x+.12,y-.28,z-.26),(x+.12,y-.28,z+1.42),.021,'wood');ell((x+.12,y-.28,z+1.44),(.045,.045,.07),'gold');cloth(x+.12,y-.28,z+1.39,.61,.34,'red',phase)
    elif role==1:
        seg((x+.21,y-.20,z+.12),(x+.99,y-.20,z+1.02),.019,'wood');tube((x+.99,y-.20,z+1.02),(x+1.13,y-.20,z+1.18),.046,.002,'steel')
    elif role==2:
        # lenticular round shield, metal boss; sword on opposite arm
        a=(x+.15,y-.28,z+.22);b=(x+.15,y-.34,z+.22)
        tube(a,b,.245,.23,'wood',24);tube(b,(x+.15,y-.36,z+.22),.23,.225,'gold',24);tube((x+.15,y-.361,z+.22),(x+.15,y-.377,z+.22),.205,.205,'red',24);ell((x+.15,y-.40,z+.22),(.073,.057,.073),'steel')
        seg((x+.05,y+.23,z+.06),(x+.38,y+.23,z+.56),.025,'steel');tube((x+.38,y+.23,z+.56),(x+.43,y+.23,z+.65),.032,.001,'steel')
    else:
        points=[(x+.24+.17*math.sin(math.pi*i/12),y+.22,z+.32+.39*(i/6-1)) for i in range(13)]
        for a,b in zip(points,points[1:]):seg(a,b,.021,'wood')
        seg(points[0],points[-1],.006,'cream')
        seg((x-.10,y-.19,z+.04),(x-.26,y-.19,z+.64),.075,'leather')
        for i in range(4):seg((x-.26,y-.17+i*.027,z+.57),(x-.34,y-.17+i*.027,z+.82),.012,'wood')
def horse(role,phase,idle):
    coat='horse2' if role==0 else 'horse'
    for p,sc in [((-.13,0,1.12),(.61,.245,.34)),((-.55,0,1.1),(.31,.245,.32)),((.30,0,1.17),(.30,.225,.31))]:ell(p,sc,coat)
    nod=.025*math.sin(phase*2);ell((.48,0,1.45+nod),(.23,.17,.41),coat,(0,.40,0));ell((.67,0,1.72+nod),(.22,.138,.20),coat);ell((.85,0,1.59+nod),(.23,.117,.127),coat,(0,.4,0));ell((.97,0,1.54+nod),(.09,.108,.075),'mane')
    for side in (-1,1):
        ell((.74,side*.13,1.75+nod),(.027,.019,.026),'dark');ell((.60,side*.086,1.94+nod),(.048,.031,.11),coat,(side*.20,-.2,0));seg((.71,side*.143,1.69+nod),(.92,side*.115,1.55+nod),.022,'leather');seg((.92,side*.115,1.55+nod),(.17,side*.25,1.75),.012,'leather')
    for j in range(7):ell((.26+j*.045,0,1.40+j*.064+nod),(.074,.115,.12),'mane')
    for j in range(6):ell((-.78-j*.045,.025*math.sin(phase+j*.6),1.13-j*.108),(.075,.074,.13),'mane')
    for ix,(x,side,offset) in enumerate([(.3,-1,0),(.3,1,.5),(-.50,-1,.75),(-.50,1,.25)]):
        t=(phase/(2*math.pi)+offset)%1
        if idle:foot=x;lift=0
        elif t<.62:foot=x+.24-.48*t/.62;lift=0
        else:f=(t-.62)/.38;foot=x-.24+.48*f;lift=.19*math.sin(math.pi*f)
        y=side*.165;hip=(x,y,1.01);knee=(x+(foot-x)*.40+(-.05 if ix<2 else .075),y,.50+lift*.55);ankle=(foot,y,.12+lift)
        ell(hip,(.15,.12,.22),coat);seg(hip,knee,.095,coat);ell(knee,(.08,.074,.09),coat);seg(knee,ankle,.052,coat);ell((foot+.035,y,.07+lift),(.092,.069,.065),'hoof')
    for side in (-1,1):
        ell((-.10,side*.22,1.18),(.34,.038,.29),'red' if role==0 else 'indigo')
        seg((-.40,side*.254,1.03),(.21,side*.254,1.03),.023,'gold');seg((-.14,side*.235,1.40),(-.14,side*.235,.96),.035,'leather')
    ell((-.12,0,1.43),(.31,.24,.105),'leather')
def build(role,frame):
    global root
    for o in list(bpy.data.objects):
        if o!=cam:bpy.data.objects.remove(o,do_unlink=True)
    for m in list(bpy.data.meshes):
        if not m.users:bpy.data.meshes.remove(m)
    root=bpy.data.objects.new('pose',None);s.collection.objects.link(root)
    idle=frame==8;p=0 if idle else 2*math.pi*(frame+.25)/8
    if role<2:horse(role,p,idle);body(-.12,0,1.53+.025*math.sin(p*2),role,p,True)
    else:body(0,0,.85,role,p,False)
roles=list(range(4))
for role in roles:
    for frame in range(9):
        build(role,frame)
        for direction in range(16):
            file=dest/f'{role}-{direction:02d}-{frame}.png'
            if file.exists():continue
            root.rotation_euler[2]=math.pi/2-direction*math.pi/8
            s.render.filepath=str(file);bpy.ops.render.render(write_still=True)
        print('LEGION COMPLETE',role,frame,flush=True)
