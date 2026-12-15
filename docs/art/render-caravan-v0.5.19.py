import math,sys,pathlib
import numpy as np
from PIL import Image,ImageDraw
import vtk
from vtk.util.numpy_support import vtk_to_numpy
from functools import lru_cache
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
r=vtk.vtkRenderer();r.SetBackground(0,0,0);r.SetBackgroundAlpha(0);w=vtk.vtkRenderWindow();w.SetOffScreenRendering(1);w.SetAlphaBitPlanes(1);w.SetMultiSamples(0);w.SetSize(192,192);w.AddRenderer(r);r.AutomaticLightCreationOff()
for pos,col,i in [((-5,-7,11),(1,.91,.76),.85),((5,5,6),(.78,.86,1),.44),((0,-3,8),(1,1,1),.22)]:
 l=vtk.vtkLight();l.SetLightTypeToSceneLight();l.SetPosition(*pos);l.SetFocalPoint(0,0,0);l.SetColor(*col);l.SetIntensity(i);r.AddLight(l)
C={'coat':'81502e','coat2':'a56b39','mane':'32211a','hoof':'2c2724','wood':'81502c','wood2':'a76e35','wood3':'5c3620','metal':'b18a40','rim':'4b4140','sack':'ceb183','sack2':'aa8d63','rug':'a72c23','cream':'e2c899','leather':'43291e','gold':'d4a251','black':'1d1716'}
def color(c):return tuple(int(C[c][i:i+2],16)/255 for i in (0,2,4))
@lru_cache(None)
def mesh(t):
 if t=='s':s=vtk.vtkSphereSource();s.SetRadius(1);s.SetThetaResolution(20);s.SetPhiResolution(16)
 elif t=='b':s=vtk.vtkCubeSource();s.SetXLength(2);s.SetYLength(2);s.SetZLength(2)
 else:s=vtk.vtkCylinderSource();s.SetRadius(1);s.SetHeight(2);s.SetResolution(20)
 s.Update();m=vtk.vtkPolyDataMapper();m.SetInputData(s.GetOutput());return m
def obj(t,p,sc,c,rot=None):
 a=vtk.vtkActor();a.SetMapper(mesh(t));a.SetPosition(*p);a.SetScale(*sc);a.GetProperty().SetColor(*color(c));a.GetProperty().SetAmbient(.27);a.GetProperty().SetDiffuse(.72);a.GetProperty().SetSpecular(.15);a.GetProperty().SetSpecularPower(22)
 if rot:a.SetOrientation(*rot)
 r.AddActor(a);return a
def ell(p,s,c,rot=None):return obj('s',p,s,c,rot)
def box(p,s,c,rot=None):return obj('b',p,s,c,rot)
def seg(a,b,rad,c):
 a=np.array(a);b=np.array(b);d=b-a;n=np.linalg.norm(d);u=d/n;ac=obj('c',(a+b)/2,(rad,n/2,rad),c);axis=np.cross([0,1,0],u);dot=np.clip(u[1],-1,1)
 if np.linalg.norm(axis)>1e-7:ac.RotateWXYZ(math.degrees(math.acos(dot)),*axis)
 elif dot<0:ac.RotateX(180)
 return ac
def build(p,idle=False):
 r.RemoveAllViewProps();cyc=p*2*math.pi;nod=.035*math.sin(cyc*2)
 for pt,sc,c in [((1.07,0,1.12),(.57,.255,.36),'coat'),((.68,0,1.10),(.34,.26,.35),'coat2'),((1.44,0,1.17),(.28,.245,.34),'coat'),((1.22,0,1.18),(.34,.26,.28),'coat2')]:ell(pt,sc,c)
 ell((1.61,0,1.46+nod),(.24,.17,.41),'coat',(0,-24,0));ell((1.76,0,1.70+nod),(.24,.155,.205),'coat2',(0,20,0));ell((1.93,0,1.60+nod),(.25,.133,.135),'coat',(0,24,0));ell((2.045,0,1.55+nod),(.11,.123,.09),'mane')
 for s in [-1,1]:
  ell((1.83,s*.14,1.73+nod),(.038,.024,.035),'black');ell((1.76,s*.09,1.92+nod),(.058,.042,.13),'coat',(s*12,-15,0));ell((1.76,s*.091,1.95+nod),(.025,.02,.07),'mane',(s*12,-15,0))
 for j in range(7):ell((1.40+j*.038,-.035,1.40+j*.053+nod*.5),(.085,.13,.12),'mane',(0,-22,0))
 for j in range(6):ell((.35-j*.036,.025*math.sin(cyc+j*.5),1.16-j*.10),(.085,.085,.15),'mane',(0,-18,0))
 for ix,(x,s,o) in enumerate([(1.42,-1,0),(1.42,1,.5),(.68,-1,.75),(.68,1,.25)]):
  t=(p+o)%1;y=s*.175
  if idle:foot=x;lift=0
  elif t<.62:foot=x+.23-.46*t/.62;lift=0
  else:f=(t-.62)/.38;foot=x-.23+.46*f;lift=.19*math.sin(math.pi*f)
  hip=(x,y,.99);knee=(x+(foot-x)*.40+(-.05 if ix<2 else .06),y,.51+lift*.55);ankle=(foot,y,.115+lift)
  ell(hip,(.145,.13,.21),'coat');seg(hip,knee,.095,'coat');ell(knee,(.085,.075,.10),'coat2');seg(knee,ankle,.058,'coat');ell(ankle,(.063,.06,.07),'mane');ell((foot+.027,y,.062+lift),(.10,.072,.065),'hoof')
 for s in [-1,1]:
  y=s*.255;seg((.82,y,1.39),(.82,y,.91),.038,'leather');seg((1.33,y,1.37),(1.52,y,.92),.048,'rug');seg((1.48,y,.95),(1.40,y,1.33),.022,'gold');seg((1.81,s*.15,1.68+nod),(1.98,s*.125,1.59+nod),.027,'leather');seg((1.98,s*.125,1.59+nod),(.05,s*.29,1.22),.017,'leather');ell((1.94,s*.143,1.60+nod),(.035,.029,.035),'gold');seg((-1.18,s*.42,.66),(1.17,s*.32,.85),.052,'wood2');seg((.78,s*.32,.84),(1.38,s*.23,.92),.032,'leather')
 box((-1.15,0,.60),(.91,.48,.08),'wood3')
 for i in range(9):box((-1.96+i*.20,0,.70),(.095,.46,.033),'wood2')
 for s in [-1,1]:
  for i in range(3):box((-1.16,s*.48,.76+i*.12),(.92,.047,.055),'wood' if i%2==0 else 'wood2')
  for x in [-2.02,-1.57,-1.1,-.63,-.27]:box((x,s*.51,.88),(.047,.045,.24),'wood3');ell((x,s*.56,.92),(.028,.02,.028),'gold')
 for x in [-2.04,-.25]:
  for i in range(3):box((x,0,.77+i*.12),(.04,.48,.053),'wood2')
 for x,y,z,sc in [(-1.72,-.22,1.05,(.32,.25,.27)),(-1.30,.19,1.10,(.29,.26,.31)),(-.70,-.17,1.06,(.30,.25,.25)),(-1.56,.12,1.33,(.31,.28,.24)),(-.91,.10,1.36,(.30,.29,.23))]:ell((x,y,z),sc,'sack' if y>0 else 'sack2');ell((x-.10,y,z+sc[2]*.80),(.06,.065,.07),'cream')
 for s in [-1,1]:
  box((-1.18,s*.54,1.10),(.46,.025,.24),'rug');box((-1.18,s*.57,.88),(.47,.018,.025),'gold');box((-1.18,s*.57,1.31),(.47,.018,.025),'gold')
  for x in [-1.47,-1.18,-.89]:box((x,s*.57,1.10),(.065,.018,.065),'gold',(0,45,0))
  x,y,z=-1.22,s*.60,.50;tor=vtk.vtkParametricTorus();tor.SetRingRadius(.445);tor.SetCrossSectionRadius(.055);src=vtk.vtkParametricFunctionSource();src.SetParametricFunction(tor);src.SetUResolution(48);src.SetVResolution(12);src.Update();m=vtk.vtkPolyDataMapper();m.SetInputData(src.GetOutput());a=vtk.vtkActor();a.SetMapper(m);a.SetPosition(x,y,z);a.RotateX(90);a.GetProperty().SetColor(*color('rim'));a.GetProperty().SetAmbient(.3);r.AddActor(a)
  for j in range(10):
   ang=2*math.pi*(j/10+p*.3);seg((x,y,z),(x+.44*math.cos(ang),y,z+.44*math.sin(ang)),.024,'wood2');ell((x+.43*math.cos(ang),y,z+.43*math.sin(ang)),(.027,.029,.027),'gold')
  seg((x,y-.10,z),(x,y+.10,z),.12,'wood3');ell((x,y+s*.10,z),(.085,.045,.085),'gold')
  x=-1.97;y=s*.57;seg((x,y,1.17),(x,y,.98),.02,'metal');box((x,y,.92),(.067,.067,.09),'gold');box((x,y,.92),(.050,.073,.06),'cream')
cam=r.GetActiveCamera();cam.ParallelProjectionOn();cam.SetParallelScale(2.75);el=math.asin(.58);z0=(.69-.5)*2*2.75/math.cos(el);cam.SetFocalPoint(0,0,z0)
rd=vtk.vtkWindowToImageFilter();rd.SetInput(w);rd.SetInputBufferTypeToRGBA();rd.ReadFrontBufferOff()
N=160;F=9;atl=[Image.new('RGBA',(N*F,N*8)) for _ in range(3)]
for f in range(F):
 build((f%8)/8,idle=f==8)
 for i in range(24):
  az=math.pi+math.atan2(math.sin(math.radians(i*15))*.58,math.cos(math.radians(i*15)))
  cam.SetPosition(10*math.cos(az)*math.cos(el),10*math.sin(az)*math.cos(el),z0+10*math.sin(el));cam.SetViewUp(0,0,1);r.ResetCameraClippingRange();w.Render();rd.Modified();rd.Update();a=vtk_to_numpy(rd.GetOutput().GetPointData().GetScalars()).reshape(192,192,4)[::-1].copy();im=Image.fromarray(a,'RGBA').resize((N,N),Image.Resampling.LANCZOS);atl[i//8].paste(im,(f*N,i%8*N))
 print('rendered frame',f,flush=True)
for i,a in enumerate(atl):a.save(out/f'btt_world_cart_walk_{i}.webp',lossless=True,method=4)
pv=Image.new('RGB',(1200,930),'#bfa778');d=ImageDraw.Draw(pv)
for i in range(24):
 for f in [0,4]:
  im=atl[i//8].crop((f*N,i%8*N,(f+1)*N,(i%8+1)*N));im.thumbnail((145,135));j=i*2+f//4;x=j%8*150;y=j//8*155;pv.paste(im,(x+(150-im.width)//2,y),im);d.text((x+4,y+137),f'{i*15:03d} deg / {f}',fill='#3b2c1b')
if len(sys.argv)>2: pv.save(sys.argv[2],quality=90)
