from PIL import Image
from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import gaussian_filter
p=Path(sys.argv[1]);p.mkdir(parents=True,exist_ok=True)
# Original, flat, seamless sand texture; wind ripple relief is color only, not a raised mesh.
rng=np.random.default_rng(151219);n=1536
noise=rng.normal(size=(n,n)).astype(np.float32)
def band(sig):
 a=gaussian_filter(noise,sig,mode='wrap');return a/(a.std()+1e-8)
low=band(74);mid=band(16);fine=band(2.2)
y,x=np.mgrid[0:n,0:n].astype(np.float32)
ripple=np.sin(2*np.pi*(14*x/n+47*y/n)+.75*low+.20*mid)*.85
v=low*3.7+mid*2.1+fine*1.1+noise*.8+ripple
base=np.array([191,162,113],dtype=np.float32);rgb=np.clip(base[None,None,:]+v[:,:,None]*np.array([1,.95,.77]),0,255).astype('uint8')
Image.fromarray(rgb).save(p/'btt_world_flatland.webp',quality=94,method=6)
