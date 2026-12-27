"""Original periodic dry grassland/steppe, physically aligned to the world plane.
Run: python docs/art/render-world-terrain.py app/src/main/res/drawable-nodpi
"""
from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image,ImageDraw,ImageFilter
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
n=2048;rng=np.random.default_rng(11702)
def band(s):
    a=gaussian_filter(rng.normal(size=(n,n)).astype(np.float32),s,mode='wrap');return a/(a.std()+1e-6)
large=band(90);med=band(27);small=band(7);fine=band(1.1)
# Irregular clay patches and dry vegetation; independent octaves avoid copy-like repeating motifs.
grass=np.clip((large*.68+med*.63+small*.22+.1)*.82,0,1)
rock=np.clip((med*.7+small*.4-1.0)*.65,0,1)
soil=np.array([177,151,105],np.float32)
plant=np.array([117,128,81],np.float32)
base=soil+(plant-soil)[None,None,:]*grass[:,:,None]*.72
value=large*4.7+med*5.6+small*4.3+fine*2.9
# Fine directional mineral striations, weak enough to avoid a tile grid.
y,x=np.mgrid[:n,:n].astype(np.float32)
value+=np.sin(2*np.pi*(32*x/n+91*y/n)+large*.8+med*.5)*1.35*(1-grass)
color=base+value[:,:,None]*np.array([1,.96,.83])+rock[:,:,None]*np.array([11,7,1])
im=Image.fromarray(np.clip(color,0,255).astype('uint8'),'RGB').convert('RGBA')
art=Image.new('RGBA',(n,n));d=ImageDraw.Draw(art)
# Real-scale grit and dry blades. Periodic wrapping preserves terrain seams.
for _ in range(6400):
    cx=int(rng.integers(0,n));cy=int(rng.integers(0,n))
    green=grass[cy,cx]>.39 and rng.random()<.68
    rad=float(rng.uniform(1.1,4.6));a=float(rng.uniform(0,2*np.pi))
    for dx in (-n,0,n):
        for dy in (-n,0,n):
            xx=cx+dx;yy=cy+dy
            if not(-12<xx<n+12 and -12<yy<n+12):continue
            if green:
                for k in range(3):
                    h=rad*(1.1+k*.35);tip=(xx+np.cos(a+k*.86)*h,yy+np.sin(a+k*.86)*h)
                    d.line([(xx,yy),tip],fill=(88,102,57,115),width=1)
                    d.point(tip,fill=(193,180,116,145))
            else:
                pts=[(xx+np.cos(a+j*np.pi/3)*rad*(1 if j%2==0 else .73),yy+np.sin(a+j*np.pi/3)*rad*.78) for j in range(6)]
                d.polygon([(px+.8,py+1.2) for px,py in pts],fill=(65,51,33,50))
                d.polygon(pts,fill=(156,128,89,175))
                d.line(pts[1:4],fill=(214,187,137,155),width=1)
im=Image.alpha_composite(im,art).convert('RGB')
im.save(out/'btt_world_flatland.webp',quality=93,method=5)
print('periodic 2048×2048 original dry-steppe texture')
