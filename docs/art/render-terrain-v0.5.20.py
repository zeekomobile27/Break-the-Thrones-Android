"""Original repeatable flat desert material, periodic on both axes. No baked buildings.
Run: python docs/art/render-terrain-v0.5.20.py app/src/main/res/drawable-nodpi
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
n=2048;rng=np.random.default_rng(5020)
noise=rng.normal(size=(n,n)).astype(np.float32)
def band(s):
    a=gaussian_filter(noise,s,mode='wrap');return a/(a.std()+1e-6)
y,x=np.mgrid[:n,:n].astype('float32')
large=band(90); medium=band(20); small=band(4.5); fine=band(1.0)
# Wind ripples with a slow phase warp and localized weathering, not a regular checkerboard.
phase=2*np.pi*(19*x/n+83*y/n)+.85*large+.36*medium
ripples=(np.sin(phase)+.24*np.sin(phase*2+.3))*(1.9+.65*np.tanh(medium))
patch=np.clip((medium+.45*large-.65)*1.4,0,1)
val=4.6*large+4.2*medium+2.8*small+1.5*fine+.85*noise+ripples
base=np.array([193,163,112],dtype='float32')
color=base+val[:,:,None]*np.array([1.0,.95,.80])+patch[:,:,None]*np.array([-8,-9,-7])
im=Image.fromarray(np.clip(color,0,255).astype('uint8'),'RGB')
# Wrapped, scale-limited grit. Tiny angular rocks; no large raised obstacle or built feature.
layer=Image.new('RGBA',(n,n));d=ImageDraw.Draw(layer)
for _ in range(4800):
    cx=int(rng.integers(0,n));cy=int(rng.integers(0,n));r=float(rng.uniform(1.2,4.2));s=float(rng.uniform(.55,1.0))
    if rng.random()<.045:r*=1.9
    ang=np.sort(rng.uniform(0,2*np.pi,6));rad=rng.uniform(.72,1.1,6)
    col=tuple(int(v) for v in rng.choice([[151,119,78],[176,143,95],[218,185,133],[132,109,79]]))
    for dx in (-n,0,n):
      for dy in (-n,0,n):
        xx=cx+dx;yy=cy+dy
        if not(-10<xx<n+10 and -10<yy<n+10):continue
        pts=[(xx+np.cos(a)*r*b,yy+np.sin(a)*r*s*b) for a,b in zip(ang,rad)]
        d.polygon([(px+1.1,py+1.2) for px,py in pts],fill=(91,68,40,55))
        d.polygon(pts,fill=(*col,190));d.line([pts[3],pts[4],pts[5]],fill=(241,212,163,100),width=1)
im=Image.alpha_composite(im.convert('RGBA'),layer).convert('RGB')
im.save(out/'btt_world_flatland.webp',quality=94,method=4)
# A few sparse flat scrub clusters, placed by deterministic world anchors, not painted onto tiles.
for idx in range(4):
    w=160;im=Image.new('RGBA',(w,w));shadow=Image.new('RGBA',(w,w));sd=ImageDraw.Draw(shadow);d=ImageDraw.Draw(im)
    for j in range(5+idx*2):
        a=float(rng.uniform(0,2*np.pi));r=float(rng.uniform(0,49));cx=80+np.cos(a)*r;cy=88+np.sin(a)*r*.60
        sd.ellipse((cx-7,cy-2,cx+9,cy+4),fill=(76,58,31,60))
        for k in range(7+idx):
            dx=float(rng.uniform(-13,13));dy=float(rng.uniform(5,23));tip=(cx+dx,cy-dy)
            col=tuple(int(v) for v in rng.choice([[105,105,58],[123,120,71],[158,145,84],[185,155,93]]))
            d.line([(cx,cy),(cx+dx*.4,cy-dy*.55),tip],fill=(*col,230),width=2)
            if k%3==0:d.line([tip,(tip[0]+3,tip[1]-2)],fill=(203,178,116,220),width=1)
    im=Image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(1.4)),im)
    im.save(out/f'btt_world_scrub_{idx}.webp',lossless=True,method=4)
