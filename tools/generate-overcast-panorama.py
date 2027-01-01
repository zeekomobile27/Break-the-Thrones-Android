import numpy as np
from PIL import Image
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"godot/assets/sky/overcast-afternoon.jpg"
W,H=2048,1024
phi=(np.arange(W)+.5)*2*np.pi/W
theta=(np.arange(H)+.5)*np.pi/H
T,P=np.meshgrid(theta,phi,indexing='ij')
X=np.sin(T)*np.cos(P);Z=np.sin(T)*np.sin(P);Y=np.cos(T)
# Equirectangular, direction-noise cloud field; no sun disc, beams,
# hotspots, horizon obstructions or seam. Warping stretches cloud formations.
def noise(x,y,z,scale,seed):
 r=np.random.default_rng(seed)
 p=r.random((64,64,64),dtype=np.float32)
 xyz=[(q*scale+93.7)%64 for q in [x,y,z]]
 ix=[np.floor(q).astype(np.int32) for q in xyz]
 fx=[q-i for q,i in zip(xyz,ix)]
 fs=[f*f*(3-2*f) for f in fx]
 out=np.zeros_like(x)
 for a in (0,1):
  for b in (0,1):
   for c in (0,1):
    out+=p[(ix[0]+a)%64,(ix[1]+b)%64,(ix[2]+c)%64]*(fs[0] if a else 1-fs[0])*(fs[1] if b else 1-fs[1])*(fs[2] if c else 1-fs[2])
 return out
h=np.maximum(0,Y)
# Soft high stratus structure, low contrast. Scale compressed toward horizon.
ux=X/(.50+h*.63); uz=Z/(.50+h*.63)
warp=noise(ux,Y,uz,4,276)
f=.47*noise(ux+warp*.32,Y*.68,uz-warp*.19,5.7,18)+.27*noise(ux,Y,uz,11.5,41)+.15*noise(ux,Y,uz,23,63)+.075*noise(ux,Y,uz,39,47)+.035*noise(ux,Y,uz,53,9)
fade=np.clip(h/.13,0,1);fade=fade*fade*(3-2*fade)
cloud=np.clip((f-.35)/.31,0,1);cloud=cloud*cloud*(3-2*cloud)
# Horizon remains luminous neutral warm silver; blue-grey clouds, ivory tops.
horizon=np.array([218,218,212]); zenith=np.array([158,175,190])
sky=horizon[None,None,:]+(zenith-horizon)[None,None,:]*h[...,None]**.7
lit=np.array([30.,26.,20.])
variation=(cloud[...,None]-0.35)*lit+(f[...,None]-.48)*35.0
sky+=variation*(.30+.70*fade[...,None])
# Lower hemisphere contributes a muted earthy-blue bounce to IBL, not a
# black horizon or fake terrain. No style/radiance discontinuity.
lower=np.clip(-Y,0,1)[...,None]
sky=sky*(1-lower)+np.array([116,118,117])[None,None,:]*lower
sky=np.clip(sky,0,255).astype(np.uint8)
Image.fromarray(sky,'RGB').save(OUT,quality=92,subsampling=0,optimize=True)
print('Sky min/max/median RGB',sky.min(axis=(0,1)),sky.max(axis=(0,1)),np.median(sky,axis=(0,1)),'seam mean step',np.abs(sky[:,0].astype(float)-sky[:,-1]).mean())
